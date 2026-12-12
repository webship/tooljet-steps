#!/usr/bin/env python3
"""The accounts, the test app and the counts of a test site, through the site's own API.

Usage:
  tooljet-site.py setup <site address> < password      the first account of a new site (its super admin) and its
                                                       workspace "Webship"
  tooljet-site.py accounts <site address> < password   make (or put back) the accounts below in the workspace, each in
                                                       its role, and the test app "Webship Orders" (imported from
                                                       webship-orders.json beside this script, released at its address)
  tooljet-site.py cancel <site address> < password     archive the accounts in the workspace again (the site has no
                                                       way to delete an account)
  tooljet-site.py counts <site address> < password     what the site holds, one line each (a run of the suite must
                                                       leave it as it found it)
  tooljet-site.py tidy <site address> < password       remove what a stopped run may leave: the apps named
                                                       "Webship test ..."

The password, read on standard input, is the one of every account here. It is never put on a command line or in a file.

The site keeps its session in a cookie (tj_auth_token): POST /api/authenticate signs in, and every later request carries
the cookie and the Tj-Workspace-Id header, the way the site's own client does. An invited account is activated with the
token of its invitation, which the site mails; the script reads it from the local mail catcher (MAILPIT_URL, by default
the project's own: http://localhost:8025 in the web container, https://<host>:8026 from the machine).

The accounts (each signs in with its email address):
  administrator@example.com  the first account (the instance's super admin), Admin of the workspace
  builder@example.com        Builder of the workspace (builds and releases its apps)
  enduser@example.com        End-user of the workspace (uses its released apps)

No address but the site's and its mail catcher's, no account anywhere else. Only the Python standard library.
"""
import http.cookiejar
import json
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

WORKSPACE = 'Webship'
APP = 'Webship Orders'
APP_SLUG = 'webship-orders'
APP_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'webship-orders.json')
ADMIN = {'email': 'administrator@example.com', 'name': 'Administrator'}
MEMBERS = [
    {'email': 'builder@example.com', 'name': 'Builder', 'role': 'builder'},
    {'email': 'enduser@example.com', 'name': 'End user', 'role': 'end-user'},
]
TEST_PREFIX = 'Webship test'


def context_for(base):
    context = ssl.create_default_context()
    host = urllib.parse.urlparse(base).hostname or ''
    if host.endswith('.ddev.site') or host in ('localhost', '127.0.0.1'):
        # The local container tool's own certificate authority: the machine may not trust it.
        context = ssl._create_unverified_context()
    return context


class Site:
    def __init__(self, base):
        self.base = base.rstrip('/')
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar),
                                                  urllib.request.HTTPSHandler(context=context_for(self.base)))
        self.workspace_id = ''

    def api(self, method, path, body=None, ok=(200, 201), workspace_id=None):
        headers = {'Accept': 'application/json', 'Origin': self.base}
        if workspace_id or self.workspace_id:
            headers['Tj-Workspace-Id'] = workspace_id or self.workspace_id
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers['Content-Type'] = 'application/json'
        request = urllib.request.Request(self.base + '/api' + path, data=data, method=method, headers=headers)
        # The site may still be starting: a server error or a refused connection is tried again, for a minute.
        for attempt in range(30):
            try:
                with self.opener.open(request) as response:
                    text = response.read()
                    status = response.status
                break
            except urllib.error.HTTPError as error:
                text, status = error.read(), error.code
                if status < 500 or attempt == 29:
                    break
            except urllib.error.URLError:
                if attempt == 29:
                    raise
            time.sleep(2)
        if status not in ok:
            raise SystemExit(f'{method} /api{path} answered {status}: {text[:300]!r}')
        try:
            return json.loads(text) if text else None
        except ValueError:
            return None

    def login(self, email, password):
        out = self.api('POST', '/authenticate', {'email': email, 'password': password})
        self.workspace_id = (out or {}).get('current_organization_id', '')
        return out

    def workspaces(self):
        out = self.api('GET', '/organizations') or {}
        return out.get('organizations', out if isinstance(out, list) else [])


def read_password():
    password = sys.stdin.readline().rstrip('\n')
    if not password:
        raise SystemExit('The password is read on standard input.')
    return password


def workspace_of(site, name):
    for ws in site.workspaces():
        if ws.get('name') == name:
            return ws
    return None


def use_workspace(site, name=WORKSPACE):
    ws = workspace_of(site, name)
    if not ws:
        raise SystemExit(f'The site has no workspace "{name}": run setup first.')
    if ws['id'] != site.workspace_id:
        site.api('GET', '/switch/' + ws['id'])
        site.workspace_id = ws['id']
    return ws


def setup(site, password):
    try:
        site.login(ADMIN['email'], password)
        print('The first account is there already:', ADMIN['email'])
        return
    except SystemExit:
        pass
    site.api('POST', '/onboarding/setup-super-admin', {
        'companyName': WORKSPACE, 'name': ADMIN['name'], 'workspaceName': WORKSPACE,
        'email': ADMIN['email'], 'password': password,
    })
    print(f'The first account is {ADMIN["email"]}, Admin of the workspace {WORKSPACE}.')


def users(site):
    """The users of the open workspace: email -> {id, status, role}."""
    out = site.api('GET', '/organization-users?page=1') or {}
    found = {}
    for user in out.get('users', []):
        role = ((user.get('role_group') or [{}])[0] or {}).get('name', '')
        found[user['email']] = {'id': user.get('id'), 'status': user.get('status'), 'role': role}
    return found


def mail_base():
    if os.environ.get('MAILPIT_URL'):
        return os.environ['MAILPIT_URL'].rstrip('/')
    return 'http://localhost:8025'


def invitation_token(email):
    """The token of the newest invitation mailed to an address, from the local mail catcher."""
    base = mail_base()
    opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=context_for(base)))
    for attempt in range(30):
        query = urllib.parse.quote(f'to:{email}')
        listed = json.loads(opener.open(f'{base}/api/v1/search?query={query}&limit=5').read())
        for message in listed.get('messages', []):
            body = json.loads(opener.open(f'{base}/api/v1/message/{message["ID"]}').read())
            text = (body.get('Text') or '') + (body.get('HTML') or '')
            # A new account's link names two tokens (/invitations/<account>/workspaces/<workspace>); an existing
            # account's names one (/organization-invitations/<workspace>). Both activate with the workspace's.
            m = re.search(r'/invitations/[A-Za-z0-9-]+/workspaces/([A-Za-z0-9-]+)', text) or re.search(r'/organization-invitations/([A-Za-z0-9-]+)', text)
            if m:
                return m.group(1)
        time.sleep(2)
    raise SystemExit(f'No invitation for {email} reached the mail catcher at {base}.')


def accounts(site, password):
    site.login(ADMIN['email'], password)
    use_workspace(site)
    current = users(site)
    for member in MEMBERS:
        existing = current.get(member['email'])
        if existing and existing['status'] == 'archived':
            # Brought back, an account is invited again: it accepts the new invitation below.
            site.api('POST', f'/organization-users/{existing["id"]}/unarchive', {})
            existing = users(site).get(member['email'])
            print(f'{member["email"]}: back in {WORKSPACE}')
        if existing is None:
            site.api('POST', '/organization-users', {
                'email': member['email'], 'firstName': member['name'], 'lastName': '', 'groups': [],
                'role': member['role'], 'userMetadata': {},
            })
        if existing is None or existing['status'] == 'invited':
            token = invitation_token(member['email'])
            other = Site(site.base)
            try:
                # A new account sets its password with the invitation.
                other.api('POST', '/onboarding/activate-account-with-token',
                          {'email': member['email'], 'password': password, 'organizationToken': token})
            except SystemExit:
                # An account that has its password already signs in, and accepts the invitation.
                other.login(member['email'], password)
            other.api('POST', '/onboarding/accept-invite', {'token': token})
            print(f'{member["email"]}: {member["role"]} of {WORKSPACE}' + (' (new account)' if existing is None else ''))
        else:
            print(f'{member["email"]}: {existing["role"] or member["role"]} of {WORKSPACE}')
    app = find_app(site, APP)
    if not app:
        exported = json.load(open(APP_FILE))
        exported['organization_id'] = site.workspace_id
        for item in exported.get('app', []):
            item['appName'] = APP
        site.api('POST', '/v2/resources/import', exported)
        app = find_app(site, APP)
    detail = site.api('GET', f'/apps/{app["id"]}')
    if detail.get('slug') != APP_SLUG:
        site.api('PUT', f'/apps/{app["id"]}', {'app': {'slug': APP_SLUG}})
    version = (detail.get('editing_version') or {}).get('id')
    site.api('PUT', f'/apps/{app["id"]}/release', {'versionToBeReleased': version})
    print(f'{APP} is in {WORKSPACE}, released at /applications/{APP_SLUG}.')


def apps(site):
    out = site.api('GET', '/apps?page=1&folder=&searchKey=&type=front-end') or {}
    return out.get('apps', [])


def find_app(site, name):
    for app in apps(site):
        if app.get('name') == name:
            return app
    return None


def cancel(site, password):
    site.login(ADMIN['email'], password)
    use_workspace(site)
    current = users(site)
    for member in MEMBERS:
        existing = current.get(member['email'])
        if existing and existing['status'] != 'archived':
            site.api('POST', f'/organization-users/{existing["id"]}/archive', {})
            print(f'{member["email"]} is archived in {WORKSPACE}.')


def switch(site, ws_id):
    """Bind the session to another workspace (the site's API answers a session for its own workspace only)."""
    if ws_id != site.workspace_id:
        site.api('GET', '/switch/' + ws_id)
        site.workspace_id = ws_id


def counts(site, password):
    site.login(ADMIN['email'], password)
    spaces = site.workspaces()
    print('workspaces:', ', '.join(sorted(w['name'] for w in spaces)))
    for ws in sorted(spaces, key=lambda w: w['name']):
        switch(site, ws['id'])
        print(f'apps of {ws["name"]}:', ', '.join(sorted(a['name'] for a in apps(site))) or '-')
    switch(site, use_workspace(site)['id'])
    people = users(site)
    print(f'users of {WORKSPACE}:', ', '.join(sorted(f'{m} ({u["role"]}, {u["status"]})' for m, u in people.items())))


def tidy(site, password):
    """The apps named "Webship test ..." in every workspace of the administrator. A workspace is never removed: the
    site does not let a workspace's Admin archive one (a suite never creates one)."""
    site.login(ADMIN['email'], password)
    for ws in site.workspaces():
        switch(site, ws['id'])
        for app in apps(site):
            if app['name'].startswith(TEST_PREFIX):
                site.api('DELETE', f'/apps/{app["id"]}')
                print('Removed the app', app['name'])


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ('setup', 'accounts', 'cancel', 'counts', 'tidy'):
        raise SystemExit(__doc__)
    action, base = sys.argv[1], sys.argv[2]
    password = read_password()
    globals()[action](Site(base), password)


if __name__ == '__main__':
    main()
