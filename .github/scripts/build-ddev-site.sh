#!/usr/bin/env bash
# Builds the site the suite runs against, in a DDEV project: the app builder's Community Edition from its official
# image (its server and editor, with the cache it bundles) as a service of the project, the project's PostgreSQL for
# its data, and the REST layer its built-in database needs, behind the project's web server:
#
#   - https://<project>.ddev.site/                          the site: sign in, the workspace, its apps, the editor
#   - https://<project>.ddev.site/applications/webship-orders   the test app "Webship Orders", released
#
# The site keeps its data in the project's database (removed with the project). Its mail goes to the project's local
# mail catcher. The service is capped at SITE_MEMORY; it uses about 1 GB.
#
# Settings (environment variables, all optional):
#   PROJECT_NAME      the DDEV project name                                          (default tooljetsteps)
#   SITE_DIR          the project folder                                             (default a new temporary folder)
#   TOOLJET_VERSION   the release of the official image, a tag such as v4.0.13-lts   (default v4.0.13-lts)
#   ACCOUNT_PASSWORD  the password of the accounts below                            (default dD.123123ddd)
#   SITE_MEMORY       the memory cap of the site's container                        (default 3g)
#   ACCOUNTS_ONLY     1: build nothing, put the accounts and the test app of the site in SITE_DIR back
#   COUNTS_ONLY       1: build nothing, print what the site of SITE_DIR holds (workspaces, apps, users)
#   TIDY_ONLY         1: build nothing, remove what a stopped run of the suite may leave (apps and workspaces named
#                     "Webship test ...")
#   START_LOCK        a lock file to hold (flock) around the start of the project, on a machine where other builds
#                     start projects too                                             (default none)
#
# The accounts are configuration: this script makes them, through the site's own setup and invitation API, and
# cucumber.js names them; the features never create or delete one. Each signs in with its email address.
#   administrator@example.com  the first account (the instance's super admin), Admin of the workspace "Webship"
#   builder@example.com        Builder of "Webship" (builds and releases its apps)
#   enduser@example.com        End-user of "Webship" (uses its released apps)
#
# No hosted service, no account anywhere, nothing that is not open source: the Community Edition only, no licence key,
# the check for updates and the telemetry off.
set -euo pipefail

PROJECT_NAME="${PROJECT_NAME:-tooljetsteps}"
TOOLJET_VERSION="${TOOLJET_VERSION:-v4.0.13-lts}"
ACCOUNT_PASSWORD="${ACCOUNT_PASSWORD:-dD.123123ddd}"
SITE_MEMORY="${SITE_MEMORY:-3g}"
SITE_DIR="${SITE_DIR:-$(mktemp -d)}"
PACK_SITE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../site" && pwd)"
HOST="${PROJECT_NAME}.ddev.site"
APP_URL="https://${HOST}"

case "$TOOLJET_VERSION" in v[0-9]*.[0-9]*.[0-9]*) ;; *) echo "TOOLJET_VERSION is an image tag such as v4.0.13-lts, not ${TOOLJET_VERSION}." >&2; exit 1 ;; esac

# The site's own API, through the project's address; the password on standard input. The invitations of the accounts
# are read from the project's mail catcher.
site_api() {
  printf '%s\n' "$ACCOUNT_PASSWORD" | MAILPIT_URL="https://${HOST}:8026" python3 "${PACK_SITE}/tooljet-site.py" "$1" "$APP_URL"
}

# Wait until the site answers its health check (its migrations done, its server up), from inside the web container.
wait_for_site() {
  local attempt
  for attempt in $(seq 1 200); do
    if ddev exec "curl -fsS -o /dev/null http://tooljet:80/api/health" < /dev/null > /dev/null 2>&1; then
      return 0
    fi
    sleep 3
  done
  echo "The site did not come up; the end of its log:" >&2
  ddev logs -s tooljet --tail 80 < /dev/null >&2 || true
  return 1
}

mkdir -p "$SITE_DIR"
cd "$SITE_DIR"

if [ "${COUNTS_ONLY:-}" = "1" ]; then
  site_api counts
  exit 0
fi

if [ "${TIDY_ONLY:-}" = "1" ]; then
  site_api tidy
  exit 0
fi

if [ "${ACCOUNTS_ONLY:-}" = "1" ]; then
  site_api accounts
  exit 0
fi

# A project of this name from an earlier build goes first, with its containers and volumes.
if ddev describe "$PROJECT_NAME" > /dev/null 2>&1; then
  ddev delete -Oy "$PROJECT_NAME" < /dev/null
fi
rm -rf .ddev public

# A generic project whose web server sends every request to the site's container, with PostgreSQL 16 as its database
# (the site makes its two databases there on its first start), Node.js 24 for a test suite run in the web container.
mkdir -p public
ddev config --project-type=generic --webserver-type=nginx-fpm --docroot=public --project-name="$PROJECT_NAME" \
  --database=postgres:16 --nodejs-version=24 < /dev/null

# The keys of the site: made once per build, kept in the project (never in the repository), readable by the owner only.
umask 077
cat > .ddev/tooljet.env <<ENVEOF
LOCKBOX_MASTER_KEY=$(openssl rand -hex 32)
SECRET_KEY_BASE=$(openssl rand -hex 64)
PGRST_JWT_SECRET=$(openssl rand -hex 32)
ENVEOF
umask 022

cat > .ddev/docker-compose.tooljet.yaml <<YAMLEOF
## The app builder of this project (its Community Edition, ${TOOLJET_VERSION}), as a service, with the REST layer of
## its built-in database. The project's web server sends every request to it (.ddev/nginx_full/nginx-site.conf). It
## keeps its data in the project's PostgreSQL (the databases tooljet and tooljet_db) and sends its mail to the project's
## mail catcher. Written by the build script; build again rather than editing by hand.
services:
  tooljet:
    container_name: ddev-\${DDEV_SITENAME}-tooljet
    image: tooljet/tooljet-ce:${TOOLJET_VERSION}
    restart: "no"
    mem_limit: ${SITE_MEMORY}
    command: npm run start:prod
    labels:
      com.ddev.site-name: \${DDEV_SITENAME}
      com.ddev.approot: \${DDEV_APPROOT}
    env_file:
      - tooljet.env
    environment:
      - NODE_OPTIONS=--max-old-space-size=2048
      - SERVE_CLIENT=true
      - PORT=80
      - TOOLJET_HOST=${APP_URL}
      - PG_HOST=db
      - PG_PORT=5432
      - PG_USER=db
      - PG_PASS=db
      - PG_DB=tooljet
      - TOOLJET_DB=tooljet_db
      - TOOLJET_DB_HOST=db
      - TOOLJET_DB_USER=db
      - TOOLJET_DB_PASS=db
      - PGRST_HOST=postgrest
      - PGRST_SERVER_PORT=80
      - PGRST_DB_PRE_CONFIG=postgrest.pre_config
      - CHECK_FOR_UPDATES=false
      - DISABLE_TOOLJET_TELEMETRY=true
      - DEFAULT_FROM_EMAIL=tooljet@example.com
      - SMTP_DOMAIN=web
      - SMTP_PORT=1025
    depends_on:
      - db
    expose:
      - "80"
  postgrest:
    container_name: ddev-\${DDEV_SITENAME}-postgrest
    image: postgrest/postgrest:v12.0.2
    restart: "no"
    mem_limit: 256m
    labels:
      com.ddev.site-name: \${DDEV_SITENAME}
      com.ddev.approot: \${DDEV_APPROOT}
    env_file:
      - tooljet.env
    environment:
      - PGRST_DB_URI=postgres://db:db@db:5432/tooljet_db
      - PGRST_SERVER_PORT=80
      - PGRST_DB_PRE_CONFIG=postgrest.pre_config
    depends_on:
      - db
    expose:
      - "80"
YAMLEOF

mkdir -p .ddev/nginx_full
cat > .ddev/nginx_full/nginx-site.conf <<'NGINXEOF'
# The whole site is the app builder's container (the tooljet service); the web server only passes requests on, with
# the upgrade its live connections (websockets) need. Written by the build script of the step pack.
map $http_upgrade $connection_upgrade {
    default upgrade;
    '' close;
}
server {
    listen 80 default_server;
    listen 443 ssl default_server;
    ssl_certificate /etc/ssl/certs/master.crt;
    ssl_certificate_key /etc/ssl/certs/master.key;
    client_max_body_size 150m;
    location / {
        proxy_pass http://tooljet:80;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 300s;
        proxy_buffering off;
    }
}
NGINXEOF

if [ -n "${START_LOCK:-}" ]; then
  flock -x "$START_LOCK" ddev start -y < /dev/null
else
  ddev start -y < /dev/null
fi
echo "Waiting for the site (${TOOLJET_VERSION}): it makes its databases and runs its migrations on the first start."
wait_for_site

echo "Making the first account, the accounts and the test app through the site's own API."
site_api setup
site_api accounts

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=$APP_URL" >> "$GITHUB_ENV"
fi
echo "Built the app builder ${TOOLJET_VERSION} at ${APP_URL}, its mail at https://${HOST}:8026"
