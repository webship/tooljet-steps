<p align="center"><img src="https://raw.githubusercontent.com/webship/tooljet-steps/2.0.x/assets/logo.svg" alt="ToolJet logo" width="120"></p>

# tooljet-steps

[![Test](https://github.com/webship/tooljet-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/tooljet-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/tooljet-steps) · [GitHub](https://github.com/webship/tooljet-steps) · [Issues](https://github.com/webship/tooljet-steps/issues) · [Changelog](https://github.com/webship/tooljet-steps/blob/2.0.x/CHANGELOG.md) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing ToolJet, the open-source low-code builder of internal apps (its Community
Edition, AGPL-3.0), with [webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built
on Playwright and Cucumber-js. The pack covers what people do on the site and in the apps they build there:

- **signing in and out**: an account of the users registry by its handle, the sign-in form and its refusal, who the
  session is, signing out, the account menu, the workspace settings an account may or may not open, and the sign-in a
  released app asks of a visitor;
- **the workspace, its apps and its users**: the dashboard and what a role may do there (create, edit, launch),
  creating, renaming and deleting an app, the search, the workspaces of the account and the refusal of a taken name,
  the users of the workspace with their roles and statuses, their search, and an invitation's refusals;
- **the app builder**: adding a component from the components panel (dragged onto the canvas, as a person does),
  naming and selecting components, setting a property to text or a `{{ binding }}`, an event that shows a message,
  deleting a component, adding a page, saving the version, releasing it, and opening the released app;
- **a released app**: its fields, buttons and selects by what a person sees, the messages it shows, its texts with
  their bindings evaluated, its table (search, rows, selection, sort), its dialogs and its pages, and the editor an
  End-user may not open.

The site is a single-page application. Its editor saves every change by itself, and a released app draws its
components after the page has loaded and evaluates their bindings in the browser, so a text shows its value a moment
later and a message shows for a few seconds only (the pack notes each one as it shows). Every step waits for the
page's load, for the requests to come back, for the editor's save and for the value it looks for. No step waits on the
clock.

What a scenario makes is removed at its end, even when it fails, through the site's own API by the manager account:
the apps it created (name them "Webship test ...").

No step phrase names the platform: a scenario reads `When I add the "Input" component to the page` and
`Then the app should show the message "Hello Webship"`.

The pack tests the open-source Community Edition only: no paid edition, licence key or trial, no cloud service, no
account of the vendor. The check for updates and the telemetry are off.

CI builds a real site with [DDEV](https://ddev.com) on the runner (the official image `tooljet/tooljet-ce`
v4.0.13-lts, the accounts and the test app of the suite), runs the whole suite against it twice on every push and pull
request, checks after each run that the site holds what it held before, then runs the assertions that must fail. See
[The test site](#the-test-site) and [`.github/workflows/test.yml`](.github/workflows/test.yml).

## Logging in first

Most scenarios start by logging in, so these are the steps to know first:

| Step | What it does |
| --- | --- |
| `Given I am a logged in user with the "builder" user` | Logs in as an account of the users registry, by its handle. The first time in a run through the form, then its session is put back |
| `When I log in with the "builder" user` | Fills and sends the sign-in form, and asserts nothing: for scenarios about the sign-in itself |
| `When I log in as "nobody@example.com" with the password "wrong"` | The sign-in form with an email address and a password as typed |
| `Given I am not logged in` | The browser forgets its session: a visitor |
| `Then I should be logged in as "builder"` / `Then I should not be logged in` | The site's own API knows the session as that account, or none |
| `When I sign out` | The account menu and its "Logout" |
| `Then the login should be refused with "Invalid credentials"` | The form refused what it was sent |
| `Then I should see the sign-in form` / `should not see` | The sign-in form |

```gherkin
Scenario: A builder signs in and out
  Given I am not logged in
  When I log in with the "builder" user
  Then I should be logged in as "builder"
  When I sign out
  Then I should not be logged in
```

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, python3, and Node.js 24 or later with npm. The site runs
in a container of the project (its server and editor, with the cache it bundles), capped at 3 GB; it uses about
0.7 GB. Its data is in the project's PostgreSQL. Its image is about 6 GB on disk.

**1. The site.** Either way makes the same site: the Community Edition v4.0.13-lts, the accounts
`administrator@example.com`, `builder@example.com` and `enduser@example.com` in the workspace "Webship", each in its
role, and the test app "Webship Orders", released at `/applications/webship-orders` (see
[The test site](#the-test-site)).

The pack's own build script (the one CI runs) makes it in a DDEV project; its accounts have the password `dD.123123ddd`:

```bash
git clone https://github.com/webship/tooljet-steps.git
SITE_DIR="$PWD/tooljet-site" tooljet-steps/.github/scripts/build-ddev-site.sh
```

The site answers at `https://tooljetsteps.ddev.site`.

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its plugin for
this platform builds the same site in a sites folder and wires this pack into the testing setup of the site. Its
accounts are the same three, with the workspace's shared password. A new workspace has the `dev/` sites folder:

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-tooljet --with-needs
bash core/scripts/plugins.sh --activate tooljet --with-needs
bash core/scripts/plugins.sh --install tooljet
bash dev/cmd-tooljet-project.sh tooljetsite --install --add-users
bash dev/cmd-tools-testing.sh tooljetsite --run
```

That site answers at `https://tooljetsite.ddev.site`.

**2. A test project.**

```bash
mkdir site-tests && cd site-tests
npm init -y
npm install --save-dev webship-js @webship-js/tooljet-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters:

```javascript
requireModule: ['tsx/cjs'],
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/tooljet-steps/tests/step-definitions/**/*.js',
],
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
worldParameters: {
  // Browser messages that are not the app's fault (see "What the site does that a suite meets").
  javascript: { mode: 'warn', levels: ['error'], ignore: 'Failed to load resource: the server responded with a status of (401|403|404|451)' },
  launchUrl: process.env.LAUNCH_URL || 'https://tooljetsteps.ddev.site',
  // The account that removes what a scenario made, through the site's API: an Admin of the workspace.
  manager: 'administrator',
  // The workspace of the test app.
  workspace: 'Webship',
  users: {
    administrator: { email: 'administrator@example.com', password: process.env.CMS_ADMINISTRATOR_PASSWORD || 'dD.123123ddd' },
    builder: { email: 'builder@example.com', password: process.env.CMS_BUILDER_PASSWORD || 'dD.123123ddd' },
    enduser: { email: 'enduser@example.com', password: process.env.CMS_ENDUSER_PASSWORD || 'dD.123123ddd' },
  },
  // … webship-js's own parameters (minWaitTime, screenshot …)
},
```

This repository's own [`cucumber.js`](cucumber.js) is a whole example.

**4. A feature.** Copy one of the pack's features (they ship in
`node_modules/@webship-js/tooljet-steps/tests/features/`) into `tests/features/`, or write one:

```gherkin
Feature: The orders app
  Scenario: A user greets a customer
    Given I am a logged in user with the "enduser" user
    And I am using the app "Webship Orders"
    When I fill in the app field "Customer name" with "Webship"
    And I press the app button "Say hello"
    Then the app should show the message "Hello Webship"
```

**5. Run.** Set `LAUNCH_URL` to the site's address (the default is the build script's), and run:

```bash
LAUNCH_URL=https://tooljetsteps.ddev.site npx cucumber-js
LAUNCH_URL=https://tooljetsite.ddev.site npx cucumber-js       # the Workspace's site
npx cucumber-js tests/features/app.feature                     # one feature
CUCUMBER_TAGS=@editor npx cucumber-js                          # one tag
```

## Install

```bash
npm install --save-dev webship-js @webship-js/tooljet-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-tooljet`](https://github.com/webship/workspace-tooljet) plugin builds a site and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-tooljet#install).

## Steps

Each step's JSDoc in [`tests/step-definitions/`](tests/step-definitions) gives five ways to write it and what it says
when it fails.

### Signing in, the account menu and the settings

| Step | What it does |
| --- | --- |
| `Then the account menu should offer "Workspace settings"` / `should not offer` | The account menu at the foot of the side bar |
| `When I open the workspace settings` / `Then the workspace settings should be open` / `should be refused` | Only an Admin may open them; the others are sent back to the dashboard |
| `When I open the app at "webship-orders"` / `Then the app "Webship Orders" should ask to sign in` | A released app opened by its address; a visitor is asked to sign in |

### The workspace, its apps and its users

| Step | What it does |
| --- | --- |
| `When I go to the dashboard` | The apps of the workspace of the test app |
| `Then the dashboard should list the app "Webship Orders"` / `should not list` | An app's card |
| `Then I should be able to create apps` / `should not be able to` | "Create an app" |
| `Then I should be able to edit the app "…"` / `should not be able to` | "Edit" on the app's card, or only "Launch" |
| `When I create the app "Webship test app"` | "Create an app", its name, and the editor; removed at the end |
| `When I rename the app "…" to "…"` / `When I delete the app "…"` | The card's menu |
| `When I search the apps for "Orders"` / `Then the search should show the app "Webship Orders"` | The search box of the dashboard |
| `When I launch the app "…"` / `When I edit the app "…"` | The card's "Launch" (followed in this tab) and "Edit" |
| `Then the workspaces should include "Webship"` / `should not include` | The workspace switcher |
| `When I try to create the workspace "Webship"` / `Then the workspace should be refused with "Workspace name already exists"` | The "Create workspace" dialog's refusal; a suite never creates a workspace |
| `When I open the users of the workspace` | Workspace settings, Users |
| `Then the user "builder" should have the role "Builder"` / `Then the user "builder" should be "Active"` | A user's role and status |
| `When I search the users for "builder"` / `Then the users should include "builder@example.com"` | The search of the users |
| `When I invite "not-an-email" to the workspace` / `Then the invitation should be refused with "Email is not valid"` | "Add users" and its refusals |

### The app builder

| Step | What it does |
| --- | --- |
| `When I add the "Input" component to the page` | The components panel, the component dragged onto the canvas |
| `When I name the component "NameInput"` / `When I select the component "NameInput"` | The selected component's name; a component of the page |
| `When I set the "Label" property to "Say hello"` | A property by the label the inspector shows: text or `{{ binding }}` |
| `Then the "Label" property should be "Say hello"` | A property of the selected component |
| `When I make the "On click" event show the success message "Hello {{components.NameInput.value}}"` | A new event handler that shows a message; `info`, `success`, `warning`, `error` or none |
| `Then the page should have the component "NameInput"` / `Then the canvas should show "Say hello"` | The canvas |
| `When I delete the component "NameInput"` | The component's delete button, then "Delete" |
| `When I add the page "Help" to the app` / `Then the app should have the page "Help"` | The pages panel |
| `When I save the version "v1"` / `When I release the version "v1"` / `Then the version "v1" should be released` | The version menu: a saved version is locked, and may be released |
| `When I open the released app` | The released app of the app in the editor, in this tab |

### A released app

| Step | What it does |
| --- | --- |
| `Given I am using the app "Webship Orders"` | The app at its own address |
| `When I fill in the app field "Customer name" with "…"` / `Then the app field "…" should contain "…"` | A field by its label |
| `When I press the app button "Say hello"` | A button by its text (an open dialog's buttons first) |
| `Then the app should show the message "Hello Webship"` / `should not show` | A message (toast) shown since the page loaded |
| `Then the app should show the text "Selected: Gamma Tools"` / `should not show` | A text of the page, bindings evaluated |
| `When I choose "Shipped" in the app select "Status"` / `Then the app select "Status" should show "Shipped"` | A select by its label |
| `When I search the app table for "Beta"` / `Then the app table should show 1 row` | The table's search and rows |
| `Then the app table should show a row with "Beta Foods"` / `should not show` | A row by a cell's text |
| `When I select the app table row with "Gamma Tools"` / `Then the selected app table row should have "…"` | Row selection |
| `When I sort the app table by "Total"` / `Then the app table column "Total" should read "$45.00, $80.00, …"` | Sorting by a header |
| `Then the app should show the dialog "Order details"` / `should not show` | A dialog by its title or a text it holds |
| `When I go to the app page "About"` / `Then the app page "About" should be open` | The app's navigation |
| `When I open the editor of this app` / `Then the site should restrict the app` | The editor by its address, and the site's "Restricted access" |

## Rules of a suite

- **Accounts are configuration.** The build makes them; a scenario never creates or deletes one. The invitation is
  tested through its refusals only.
- **What a scenario makes, it removes**, at its end and even when it fails: name its apps "Webship test ...".
- **A suite never creates a workspace**: the site does not let a workspace's Admin remove one again (archiving is for
  the paid editions' super admin). The "Create workspace" dialog is tested through its refusal only.
- **The manager is an Admin of the workspace**: the clean-up uses the site's API with its account, never a step.
- **The test app is read, never changed**: a scenario that builds creates an app of its own.

## What the site does that a suite meets

- A session is bound to one workspace at a time: the site's API answers 401 to a request for another one until the
  session switches to it. The pack asks the API with the workspace the session is bound to.
- The Community Edition asks the site for features of the paid editions on every page, and the browser logs the
  refusals as failed loads (404 of `/api/git-sync/...`, 451 of `/api/workspace-branches`, 403 of `/api/session` for a
  visitor); a refused sign-in is a failed load too (401 of `/api/authenticate`). `cucumber.js` leaves these out.
- A new app's version is a draft; "Save version" locks it, and only a saved version can be released. After that the
  editor takes no change until a draft version is made from it.
- "Launch" opens the released app in a new tab; the step follows it in this tab and closes the other.
- The components of a released app are drawn in shadow roots: the page's own text (`document.body.innerText`) is
  empty, and the pack reads what a person sees by role, label and text.
- A refused invitation of a taken address shows a dialog ("Duplicate email found. Please provide a unique email
  address."); an address that is not one is refused under the field ("Email is not valid") before anything is sent.
- An End-user who opens an app's editor by its address is sent to "Restricted access" ("You don’t have access to this
  app"); one who opens the workspace settings is sent back to the dashboard.

## Users and roles

The accounts this suite signs in as, each with a real role of ToolJet (the build makes them with its own tools).

| User | Role in ToolJet | What they can do |
| --- | --- | --- |
| `administrator` | Admin | Workspace, users, everything |
| `builder` | Builder | Builds and releases apps |
| `enduser` | End-user | Uses released apps |

Roles as ToolJet documents them: https://docs.tooljet.com/docs/user-management/role-based-access/user-roles

## Test users

| Handle | Role | Used for |
| --- | --- | --- |
| `administrator` | the site's first account; Admin of "Webship" | the account menu, the workspace settings and users, and the clean-up through the site's API |
| `builder` | Builder of "Webship" (builds and releases its apps) | the dashboard, the editor, creating and deleting apps |
| `enduser` | End-user of "Webship" (uses its released apps) | the released app, and what an End-user may not do |

## The test site

[`.github/scripts/build-ddev-site.sh`](.github/scripts/build-ddev-site.sh) makes it in a DDEV project (`generic`, with
PostgreSQL 16 as its database):

1. the official image `tooljet/tooljet-ce` v4.0.13-lts as a service of the project, capped at 3 GB, with the REST
   layer of its built-in database (`postgrest/postgrest` v12.0.2) beside it, its data in the project's PostgreSQL,
   the check for updates and the telemetry off, and its mail sent to the project's mail catcher;
2. the project's web server passes every request on to it (`.ddev/nginx_full/nginx-site.conf`), with the upgrade its
   live connections need;
3. through the site's own setup and invitation API, by the site script ([`site/tooljet-site.py`](site/tooljet-site.py)):
   the first account (the administrator) and the workspace "Webship", the accounts `builder` and `enduser` invited in
   their roles and activated with the invitation the site mails (read from the mail catcher), and the test app
   imported from [`site/webship-orders.json`](site/webship-orders.json), given the address `webship-orders` and
   released.

The test app "Webship Orders" is the pack's own, built in the editor of this release: a page "Home" with a field
"Customer name", a button "Say hello" (a message), two texts bound to the field and to the table's selected row, a
select "Status", a button "Order details" (a dialog about the selected order) and a table of five orders, and a page
"About".

The site script reads the password on stdin, never on a command line. `COUNTS_ONLY=1` prints what the site holds
(workspaces, apps, the users of "Webship"); `ACCOUNTS_ONLY=1` puts the accounts and the test app back; `TIDY_ONLY=1`
removes what a stopped run may leave.

## Learned from the platform's own tests

The platform's own Cypress suite (`cypress-tests` of ToolJet/ToolJet, AGPL-3.0) gave these flows and their waits:
dragging a component card onto the canvas, the editor's save after each change, the code fields of the inspector, the
event handlers and their "Show Alert" action, the version menu (save, release), the app cards' "Edit" and "Launch" and
their menus, the sign-in, the first-user setup, the invitation and its activation, and the roles of a workspace. The
pack's code is its own.

## The assertions that must fail

[`tests/must-fail/assertions.feature`](tests/must-fail/assertions.feature) asserts what the site is not (a role the
user does not have, an app the dashboard does not list, a field the app does not have, a message it did not show, a
sort order it does not have …). `npm run test:must-fail` runs them and checks that each one fails with its message and
a hint, so a step that would pass anywhere is caught.

## Logo

The logo is ToolJet's own mark as its repository ships it (`docs/static/img/tooljet-favicon.svg` of the v4.0.13-lts
release), unmodified; Simple Icons 16.37.0 has no ToolJet icon. ToolJet and its logo are trademarks of their owner; the
logo is shown only to name the software the pack tests, and is not covered by the pack's licence.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT, see [LICENSE](LICENSE).
