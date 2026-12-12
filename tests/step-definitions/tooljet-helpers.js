'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions, only two hooks. Before a scenario it sets up what the steps note;
// after it, it removes what the scenario made on the site: the apps it created. It holds what the steps share, and what
// a project can require for steps of its own: the settings (worldParameters), the users registry, logging in with a
// session kept per account, the waits on the site's own signals, its API (for the clean-up and for reading only), and
// the masking of every secret.
//
// The site is a single-page application. It talks to its API (/api/...) with fetch requests and keeps the session in a
// cookie (tj_auth_token) that is bound to one workspace at a time: every request carries that workspace in the
// Tj-Workspace-Id header. The editor saves each change of a page by itself (a POST, PUT or DELETE of the version's
// components or pages), and releases a version with a PUT of /api/apps/<id>/release. A released app draws its
// components after the page has loaded and evaluates their bindings ({{ ... }}) in the browser, so a text shows its
// value a moment later, and a message shows for a few seconds only. A step waits for the page's load, for the requests
// to come back (webship-js's settle), and for those signals, never on the clock.

const { Before, After } = require('@cucumber/cucumber');
const webship = require('webship-js/tests/step-definitions/webship');

// The scenario that runs now: a failure's whole text is masked.
let current = null;

// The budgets of the waits (milliseconds): each is a ceiling, not a pause.
// The step timeout is webship-js's (45 s): a step's waits stay well within it.
const WAIT = { element: 10000, request: 20000, page: 30000 };

// The sessions of the accounts, by handle, for the run: an account goes through the login form once, and its
// session's cookies are put back after that.
const sessions = new Map();

// The site's API, signed in as the manager, through a request client of its own (its cookies are its own: the
// browser's session is never touched by the clean-up), and the workspace its session is bound to.
let apiClient = null;
let apiWorkspace = '';

/** webship-js's failure, its whole message masked. */
function failure(page, message, options) {
  const e = webship.failure(page, message, options);
  if (current && e && e.message) e.message = hide(current, e.message);
  if (current && e && e.stack) e.stack = hide(current, e.stack);
  return e;
}

/** webship-js's friendly error (a mistake in the feature or the configuration), its whole message masked. */
function friendly(options) {
  const e = webship.friendly(options);
  if (current && e && e.message) e.message = hide(current, e.message);
  if (current && e && e.stack) e.stack = hide(current, e.stack);
  return e;
}

/** Every secret taken out of a text: the passwords of the registry and of the steps. */
function hide(world, text) {
  let out = String(text === undefined || text === null ? '' : text);
  for (const s of (world && world.tjSecrets) || []) if (s && s.length >= 6) out = out.split(s).join('…');
  return out;
}

/** The site's address, the launch URL of cucumber.js, without a trailing slash. */
function base(world) {
  const address = (world.parameters && world.parameters.launchUrl) || '';
  if (!address) throw friendly({ message: 'No launch URL is set, so the site has no address.', hint: 'Set worldParameters.launchUrl in cucumber.js, or LAUNCH_URL in the environment.' });
  return String(address).replace(/\/+$/, '');
}

/** An address of the site: a path (with a leading slash) on the launch URL. */
function url(world, path) {
  return `${base(world)}${path && path.startsWith('/') ? path : `/${path || ''}`}`;
}

/**
 * The settings of the pack in worldParameters: `manager`, the handle of the users registry whose account removes what
 * a scenario made ("administrator" by default; an Admin of the workspace the suite works in), and `workspace`, the
 * workspace of the test app ("Webship").
 */
function settings(world) {
  const p = world.parameters || {};
  return { manager: p.manager || 'administrator', workspace: p.workspace || 'Webship' };
}

/**
 * An account of the users registry (worldParameters.users) by its handle; its password is noted as a secret. An
 * account has `email` (it signs in with it) and `password`.
 */
function resolveUser(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const user = users[handle];
  if (!user) {
    throw friendly({ message: `The users registry has no account "${handle}".`, hint: `Add it to worldParameters.users in cucumber.js; it has ${Object.keys(users).map((u) => `"${u}"`).join(', ') || 'none'}.` });
  }
  if (!user.email || !user.password) throw friendly({ message: `The account "${handle}" of the users registry has no email or password.`, hint: 'Give it both in worldParameters.users.' });
  if (!world.tjSecrets.includes(user.password)) world.tjSecrets.push(user.password);
  return user;
}

/** Wait until fn() gives a truthy value (polled every 100 ms within the budget); returns the last value. */
async function until(fn, budget = WAIT.element) {
  const end = Date.now() + budget;
  let value;
  for (;;) {
    try { value = await fn(); } catch (e) { value = undefined; }
    if (value || Date.now() > end) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** A text with its white space folded. */
function fold(s) {
  return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim();
}

/** Whether a text holds another, letter case and white space ignored. */
function holds(haystack, needle) {
  return fold(haystack).toLowerCase().includes(fold(needle).toLowerCase());
}

/** Whether two texts are the same, letter case and white space ignored. */
function same(a, b) {
  return fold(a).toLowerCase() === fold(b).toLowerCase();
}

/** A regular expression that matches a text exactly, white space folded (for Playwright's hasText and name). */
function exactly(text) {
  return new RegExp(`^\\s*${fold(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}\\s*$`, 'i');
}

/** The site's name of a thing in its data-cy hooks: lower case, spaces as hyphens ("Webship Orders" -> webship-orders). */
function hook(name) {
  return String(name).toLowerCase().replace(/\s+/g, '-');
}

/**
 * The text a page shows. The site draws much of it in shadow roots and fixed boxes, where the body's innerText is
 * empty: the text of every element and shadow root is read instead, scripts and styles left out.
 */
async function pageText(page) {
  return page.evaluate(() => {
    const out = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) out.push(child.nodeValue);
        else if (child.nodeType === 1 && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(child.tagName)) {
          if (child.shadowRoot) walk(child.shadowRoot);
          walk(child);
        }
      }
    };
    walk(document.body);
    return out.join(' ');
  }).catch(() => '');
}

/** The text of an element, or '' at once when the page has none (a locator's innerText would wait for it). */
async function textOf(locator) {
  if (!(await locator.count().catch(() => 0))) return '';
  return locator.innerText({ timeout: 1000 }).catch(() => '');
}

/** Wait until the page has loaded and its requests have come back (webship-js's settle). */
async function settle(page, budget = WAIT.page) {
  await page.waitForLoadState('load', { timeout: budget }).catch(() => {});
  await webship.smartSettle(page, Math.min(budget, 5000)).catch(() => {});
}

/** Open an address of the site and wait until its page has settled; returns the response. */
async function go(page, address) {
  let response = null;
  for (let i = 0; ; i += 1) {
    try {
      response = await page.goto(address, { waitUntil: 'domcontentloaded', timeout: WAIT.page });
      break;
    } catch (e) {
      // A redirect of the site's own (after a login or a logout) cuts the first navigation short.
      if (i >= 2 || !/ERR_ABORTED|interrupted|ERR_NETWORK_CHANGED/i.test(e.message)) throw e;
    }
  }
  await settle(page);
  return response;
}

/**
 * Click something and wait for the response of the request it sends (a request whose method and address match), then
 * for the page to settle. Returns the response, or null when no such request went out within the budget.
 */
async function clickAndAwait(page, locator, match, budget = WAIT.request, options = {}) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => match(r.request().method(), r.url()), { timeout: budget }).catch(() => null),
    locator.click(options),
  ]);
  await settle(page);
  return response;
}

/** The hostname of the site, for its cookies. */
function host(world) {
  return new URL(base(world)).hostname;
}

/** The cookies of the site in the browser. */
async function siteCookies(world) {
  const h = host(world);
  return (await world.page.context().cookies()).filter((c) => h.endsWith(c.domain.replace(/^\./, '')));
}

/** Forget the browser's session on the site: a visitor. */
async function dropSession(world) {
  const context = world.page.context();
  await context.clearCookies({ domain: host(world) }).catch(async () => {
    const keep = (await context.cookies()).filter((c) => !host(world).endsWith(c.domain.replace(/^\./, '')));
    await context.clearCookies();
    if (keep.length) await context.addCookies(keep);
  });
  world.tjSignedIn = '';
}

/** What the site knows of the browser's session (asked from its API, with the browser's cookies), or null. */
async function session(world) {
  const r = await world.page.context().request.get(url(world, '/api/session'), { failOnStatusCode: false, headers: { Accept: 'application/json' } }).catch(() => null);
  if (!r || r.status() !== 200) return null;
  return (await r.json().catch(() => null)) || null;
}

/** The account the site knows this browser's session as (its email address), or ''. */
async function currentUser(world) {
  const me = await session(world);
  return (me && me.email) || '';
}

/** The sign-in form on the page: its fields and its button. */
function loginForm(page) {
  return {
    email: page.getByRole('textbox', { name: 'Email *' }),
    password: page.getByRole('textbox', { name: 'Password *' }),
    button: page.getByRole('button', { name: 'Sign in', exact: true }),
  };
}

/** The refusal the sign-in form shows (a message under it, and the same in a toast), or ''. */
async function formError(page) {
  const body = await page.evaluate(() => document.body.innerText || document.body.textContent || '').catch(() => '');
  const text = fold(`${await pageText(page)} ${body} ${(await notes(page)).join(' ')}`);
  const m = text.match(/(Invalid credentials|[^.\n]*(?:incorrect|invalid|locked|suspended|disabled|not allowed|too many)[^.\n]*)/i);
  return m ? m[1].trim() : '';
}

/** Fill in the sign-in form with an email address and a password, and send it. It asserts nothing. */
async function submitLogin(page, world, email, password) {
  await go(page, url(world, '/login'));
  const form = loginForm(page);
  if (!(await until(() => form.email.isVisible(), WAIT.page))) {
    if (await currentUser(world)) throw failure(page, 'The site shows no sign-in form: the browser is signed in already.', { hint: 'Sign out first ("Given I am not logged in").' });
    throw failure(page, 'The site shows no sign-in form.', { hint: 'Open /login in a browser; its scripts may have failed to load.' });
  }
  await form.email.fill(email);
  await form.password.fill(password);
  await until(() => form.button.isEnabled(), WAIT.element);
  const response = await clickAndAwait(page, form.button, (m, u) => m === 'POST' && /\/api\/authenticate/.test(u));
  if (response && response.status() < 300) {
    await until(() => !/\/login/.test(new URL(page.url()).pathname), WAIT.page);
  } else {
    await until(async () => Boolean(await formError(page)), WAIT.element);
  }
  await settle(page);
}

/**
 * Log in with an account of the users registry: the first time in a run through the sign-in form, after that by
 * putting its session back. Either way the site must then know the session as that account's.
 */
async function signInAs(world, handle) {
  const page = world.page;
  const user = resolveUser(world, handle);
  const check = async () => same(await currentUser(world), user.email);
  if (world.tjSignedIn === handle && (await check())) return;
  await dropSession(world);
  const kept = sessions.get(handle);
  if (kept) {
    await page.context().addCookies(kept);
    if (await check()) {
      world.tjSignedIn = handle;
      return;
    }
    sessions.delete(handle);
    await dropSession(world);
  }
  await submitLogin(page, world, user.email, user.password);
  if (!(await until(check, WAIT.element))) {
    const said = await formError(page);
    throw failure(page, `The "${handle}" user could not log in${said ? `: ${said}` : '.'}`, { hint: `Check its email and password in worldParameters.users; the build of the site makes the account "${user.email}".` });
  }
  sessions.set(handle, await siteCookies(world));
  world.tjSignedIn = handle;
}

/** The workspaces the browser's account has, from the site's API: [{ id, name, slug }]. */
async function myWorkspaces(world) {
  const me = await session(world);
  if (!me) return [];
  const r = await world.page.context().request.get(url(world, '/api/organizations'), { failOnStatusCode: false, headers: { 'Tj-Workspace-Id': me.current_organization_id || '' } });
  const out = ((await r.json().catch(() => ({}))) || {}).organizations || [];
  return out.filter((w) => w.status !== 'archived').map((w) => ({ id: w.id, name: w.name, slug: w.slug }));
}

/** The workspace of the test app (worldParameters.workspace) as the browser's account has it, or a failure. */
async function theWorkspace(world) {
  const name = settings(world).workspace;
  const spaces = await myWorkspaces(world);
  const ws = spaces.find((w) => same(w.name, name));
  if (!ws) {
    throw failure(world.page, `The account has no workspace "${name}"; it has ${spaces.map((w) => `"${w.name}"`).join(', ') || 'none (is it signed in?)'}.`, { hint: 'The build of the site makes the workspace "Webship" with each account of the registry in it; log in first.' });
  }
  return ws;
}

/** Open the dashboard (the apps) of the workspace of the test app, and wait until it has drawn. */
async function goHome(page, world) {
  if (!(await currentUser(world))) throw failure(page, 'The site asks to sign in instead of showing the dashboard.', { hint: 'Log in first ("Given I am a logged in user with the "builder" user").' });
  const ws = await theWorkspace(world);
  await go(page, url(world, `/${ws.slug}`));
  const ready = await until(async () => {
    if (/\/login/.test(page.url())) return 'login';
    if (await page.locator('[data-cy=home-page-search-bar], [data-cy=home-page-content]').first().isVisible().catch(() => false)) return 'home';
    if (await page.getByText("You don't have any apps yet").isVisible().catch(() => false)) return 'home';
    return '';
  }, WAIT.page);
  if (ready === 'login') throw failure(page, 'The site asks to sign in instead of showing the dashboard.', { hint: 'Log in first ("Given I am a logged in user with the "builder" user").' });
  if (!ready) throw failure(page, 'The dashboard did not show its apps.', { hint: `Open /${ws.slug} in a browser.` });
  await settle(page);
  return ws;
}

/** The card of an app on the dashboard, by the app's name. */
function appCard(page, name) {
  return page.locator(`[data-cy="${hook(name)}-card"]`).first();
}

/** The names of the apps the dashboard shows. */
async function appNames(page) {
  return page.locator('[data-cy$="-card"] h3, [data-cy$="-card"] [data-cy$="-title"]').evaluateAll((els) => [...new Set(els.filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).filter(Boolean))]).catch(() => []);
}

/** Wait until the editor of an app has drawn its canvas; 'editor', or 'denied' when the site refuses it. */
async function editorReady(page) {
  const ready = await until(async () => {
    if (await restricted(page)) return 'denied';
    if (await page.locator('#real-canvas').isVisible().catch(() => false)
      && await page.locator('[data-cy=version-switcher-button]').isVisible().catch(() => false)) return 'editor';
    return '';
  }, WAIT.page);
  if (!ready) throw failure(page, 'The editor did not draw its canvas.', { hint: 'Open the app in the editor in a browser; its scripts may have failed to load.' });
  await settle(page);
  return ready;
}

/** Wait until a released app has drawn its page: 'app', 'login' (it asks to sign in), or 'denied'. */
async function appReady(page) {
  const ready = await until(async () => {
    if (await restricted(page)) return 'denied';
    if (/\/applications\/[^/]+\/login/.test(page.url()) || await page.getByText(/^Sign in to application/).isVisible().catch(() => false)) return 'login';
    if (await page.locator('#real-canvas [data-cy^="draggable-widget-"]').first().isVisible().catch(() => false)) return 'app';
    return '';
  }, WAIT.page);
  if (!ready) throw failure(page, 'The app did not draw its page.', { hint: 'Open the app in a browser; its scripts may have failed to load.' });
  await settle(page);
  return ready;
}

/** The site's "restricted access" answer on the page (an app the account may not open), or ''. */
async function restricted(page) {
  if (/\/error\/restricted/.test(page.url())) return 'Restricted access';
  const t = fold(await pageText(page));
  const m = t.match(/(Restricted access|You don.t have access to this app)/i);
  return m ? m[1] : '';
}

/**
 * The site's API, as the manager (worldParameters.manager), through a request client of its own (its cookies never mix
 * with the browser's), bound to the workspace of the test app. For the clean-up and for reading what the pages do not
 * show; no step makes anything through it.
 */
async function api(world, method, path, body, retried = false) {
  if (!apiClient) {
    const { request } = require('playwright');
    const manager = resolveUser(world, settings(world).manager);
    const client = await request.newContext({ baseURL: base(world), ignoreHTTPSErrors: true, extraHTTPHeaders: { Origin: base(world) } });
    const r = await client.post('/api/authenticate', { data: { email: manager.email, password: manager.password }, failOnStatusCode: false });
    if (r.status() >= 300) {
      await client.dispose();
      throw failure(world.page, `The manager could not sign in to the site's API (${r.status()}).`, { hint: 'Check the email and password of the manager in worldParameters.users.' });
    }
    let bound = ((await r.json().catch(() => ({}))) || {}).current_organization_id || '';
    const list = await client.get('/api/organizations', { headers: { 'Tj-Workspace-Id': bound }, failOnStatusCode: false });
    const ws = (((await list.json().catch(() => ({}))) || {}).organizations || []).find((w) => same(w.name, settings(world).workspace));
    if (ws && ws.id !== bound) {
      await client.get(`/api/switch/${ws.id}`, { headers: { 'Tj-Workspace-Id': bound }, failOnStatusCode: false });
      bound = ws.id;
    }
    apiClient = client;
    apiWorkspace = bound;
  }
  const r = await apiClient.fetch(`/api${path}`, { method, data: body, headers: { Accept: 'application/json', 'Tj-Workspace-Id': apiWorkspace }, failOnStatusCode: false });
  // The session of the client ends when the site restarts: sign in again, once.
  if (r.status() === 401 && !retried) {
    await apiClient.dispose().catch(() => {});
    apiClient = null;
    return api(world, method, path, body, true);
  }
  const out = await r.json().catch(() => ({}));
  if (r.status() >= 400) throw failure(world.page, `The site's API refused ${method} ${path} (${r.status()}): ${(out && out.message) || ''}`, { hint: 'Read the site\'s log.' });
  return out;
}

/** The apps of the workspace of the test app, as the manager sees them: [{ id, name, slug }]. */
async function managerApps(world, search = '') {
  const out = await api(world, 'GET', `/apps?page=1&folder=&searchKey=${encodeURIComponent(search)}&type=front-end`);
  return ((out && out.apps) || []).map((a) => ({ id: a.id, name: a.name, slug: a.slug }));
}

/** An app of the workspace of the test app by its name, as the manager sees it, or a failure. */
async function findApp(world, name) {
  const app = (await managerApps(world, name)).find((a) => same(a.name, name));
  if (!app) {
    const names = (await managerApps(world)).map((a) => `"${a.name}"`).join(', ') || 'none';
    throw failure(world.page, `The workspace "${settings(world).workspace}" has no app "${name}"; it has ${names}.`, { hint: 'The build of the site imports the test app "Webship Orders"; a scenario that builds creates an app of its own first.' });
  }
  return app;
}

/** The messages (toasts) the page showed since it loaded, noted as each one showed: [text]. */
async function notes(page) {
  return page.evaluate(() => (window.tjNotes || []).slice()).catch(() => []);
}

Before(async function () {
  current = this;
  this.tjSecrets = [];
  this.tjSignedIn = '';
  // What the scenario made, removed after it: the apps it created (by name).
  this.tjApps = new Set();
  // The messages (toasts) the site and a released app show stay a few seconds only: each page notes every one.
  if (this.page && !this.page.tjNotesNoted) {
    this.page.tjNotesNoted = true;
    await this.page.addInitScript(() => {
      window.tjNotes = [];
      const seen = new WeakSet();
      const scan = () => {
        for (const n of document.querySelectorAll('.standard-toast__message, [role="status"][aria-live]')) {
          if (seen.has(n)) continue;
          const t = (n.textContent || '').replace(/\s+/g, ' ').trim();
          if (!t) continue;
          seen.add(n);
          window.tjNotes.push(t);
        }
      };
      new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true });
    }).catch(() => {});
  }
});

After(async function () {
  if (!this.page || !this.tjApps.size) return;
  const names = [...this.tjApps];
  for (const app of await managerApps(this).catch(() => [])) {
    if (names.some((n) => same(n, app.name))) await api(this, 'DELETE', `/apps/${app.id}`).catch(() => {});
  }
});

module.exports = {
  WAIT, failure, friendly, hide, base, url, settings, resolveUser, until, fold, holds, same, exactly, hook, pageText, textOf,
  settle, go, clickAndAwait, siteCookies, dropSession, session, currentUser, loginForm, formError, submitLogin,
  signInAs, myWorkspaces, theWorkspace, goHome, appCard, appNames, editorReady, appReady, restricted, api, managerApps,
  findApp, notes,
};
