'use strict';

// Dashboard step definitions: the apps of the workspace and what a role may do with them (create, edit, launch, rename,
// delete, search), the workspaces of the account and the refusal of a taken name, and the users of the workspace with
// their roles and an invitation's refusals.
//
// A suite never creates a workspace: the site does not let a workspace's Admin remove one again. It never invites
// anybody either: the invitation is tested through its refusals only. An app a scenario creates is removed after it.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./tooljet-helpers');

/** Wait until an element has stopped moving (a panel that slides in): its box the same twice in a row. */
async function settleBox(page, locator) {
  let last = '';
  await h.until(async () => {
    const box = JSON.stringify(await locator.boundingBox().catch(() => null));
    const still = box === last && box !== 'null';
    last = box;
    return still;
  }, h.WAIT.element);
}

/** Hover an app's card so that its buttons show; the card, or a failure naming the apps the dashboard shows. */
async function hoverCard(page, name) {
  const card = h.appCard(page, name);
  if (!(await h.until(() => card.isVisible(), h.WAIT.element))) {
    const names = (await h.appNames(page)).map((n) => `"${n}"`).join(', ') || 'none';
    throw h.failure(page, `The dashboard shows no app "${name}"; it shows ${names}.`, { hint: 'The name is the one on the app\'s card.' });
  }
  await card.hover();
  return card;
}

/** Choose an entry of an app card's menu ("Rename app", "Delete app" ...). */
async function cardMenu(page, name, entry) {
  const card = await hoverCard(page, name);
  const button = card.locator('[data-cy=app-card-menu-icon]').first();
  if (!(await h.until(() => button.isVisible(), h.WAIT.element))) throw h.failure(page, `The card of "${name}" has no menu: the account may not change the app.`, { hint: 'A Builder or an Admin of the workspace may rename and delete apps.' });
  await button.click();
  const option = page.locator(`[data-cy="${h.hook(entry)}-card-option"]`).first();
  if (!(await h.until(() => option.isVisible(), h.WAIT.element))) throw h.failure(page, `The menu of "${name}" has no "${entry}".`, { hint: 'Open the card\'s menu in a browser to read its entries.' });
  await option.click();
}

/**
 * Open the dashboard: the apps of the workspace of the test app (worldParameters.workspace).
 *
 * Example #1: When I go to the dashboard
 * Example #2: When we go to the dashboard
 * Example #3: Given I go to the dashboard
 * Example #4: And I go to the dashboard
 * Example #5: When go to the dashboard
 *
 * Fails with: The site asks to sign in instead of showing the dashboard.
 * Hint: Log in first ("Given I am a logged in user with the "builder" user").
 */
When(/^(I |we )*go to the dashboard$/, async function (pronounCase) {
  await h.goHome(this.page, this);
});

/**
 * The dashboard lists this app, or does not.
 *
 * Example #1: Then the dashboard should list the app "Webship Orders"
 * Example #2: Then the dashboard should not list the app "Webship test app"
 * Example #3: And the dashboard should list the app "Webship test app"
 * Example #4: Then the dashboard should not list the app "Nothing like it"
 * Example #5: And the dashboard should list the app "Webship Orders"
 *
 * Fails with: The dashboard does not list the app "Customer portal"; it lists
 * Hint: The name is the one on the app's card; open the dashboard first ("When I go to the dashboard").
 */
Then(/^the dashboard should( not)? list the app "([^"]*)"$/, async function (not, name) {
  const page = this.page;
  const card = h.appCard(page, name);
  const ok = await h.until(async () => (await card.isVisible().catch(() => false)) === !not, h.WAIT.element);
  if (!ok) {
    const names = (await h.appNames(page)).map((n) => `"${n}"`).join(', ') || 'nothing';
    throw h.failure(page, `The dashboard ${not ? 'lists' : 'does not list'} the app "${name}"; it lists ${names}.`, { hint: 'The name is the one on the app\'s card; open the dashboard first ("When I go to the dashboard").' });
  }
});

/**
 * The dashboard offers "Create an app" to the account, or does not: a Builder and an Admin may create apps, an
 * End-user may not.
 *
 * Example #1: Then I should be able to create apps
 * Example #2: Then I should not be able to create apps
 * Example #3: And we should be able to create apps
 * Example #4: And I should not be able to create apps
 * Example #5: Then we should not be able to create apps
 *
 * Fails with: The dashboard does not offer "Create an app"
 * Hint: A Builder or an Admin of the workspace may create apps; an End-user may not.
 */
Then(/^(I |we )*should( not)? be able to create apps$/, async function (pronounCase, not) {
  const page = this.page;
  if (!(await page.locator('[data-cy=home-page-search-bar], [data-cy=home-page-content]').first().isVisible().catch(() => false))) await h.goHome(page, this);
  const button = page.getByRole('button', { name: 'Create an app', exact: true });
  const ok = await h.until(async () => (await button.isVisible().catch(() => false)) === !not, h.WAIT.element);
  if (!ok) throw h.failure(page, `The dashboard ${not ? 'offers' : 'does not offer'} "Create an app".`, { hint: 'A Builder or an Admin of the workspace may create apps; an End-user may not.' });
});

/**
 * An app's card offers "Edit" to the account, or only "Launch".
 *
 * Example #1: Then I should be able to edit the app "Webship Orders"
 * Example #2: Then I should not be able to edit the app "Webship Orders"
 * Example #3: And we should be able to edit the app "Webship test app"
 * Example #4: And I should not be able to edit the app "Webship Orders"
 * Example #5: Then we should be able to edit the app "Webship Orders"
 *
 * Fails with: The card of "Webship Orders" offers "Edit"
 * Hint: A Builder or an Admin of the workspace may edit apps; an End-user may only launch them.
 */
Then(/^(I |we )*should( not)? be able to edit the app "([^"]*)"$/, async function (pronounCase, not, name) {
  const page = this.page;
  if (!(await h.appCard(page, name).isVisible().catch(() => false))) await h.goHome(page, this);
  const card = await hoverCard(page, name);
  const launch = card.locator('[data-cy=launch-button]').first();
  await h.until(() => launch.isVisible(), h.WAIT.element);
  const edit = await card.locator('[data-cy=edit-button]').first().isVisible().catch(() => false);
  if (edit === Boolean(not)) throw h.failure(page, `The card of "${name}" ${edit ? 'offers' : 'does not offer'} "Edit".`, { hint: 'A Builder or an Admin of the workspace may edit apps; an End-user may only launch them.' });
});

/**
 * Create an app through "Create an app" on the dashboard, and wait for its editor. The app is removed at the end of
 * the scenario: name it "Webship test ...".
 *
 * Example #1: When I create the app "Webship test app"
 * Example #2: When we create the app "Webship test orders"
 * Example #3: And I create the app "Webship test form"
 * Example #4: Given I create the app "Webship test app"
 * Example #5: When create the app "Webship test page"
 *
 * Fails with: The site did not create the app "Webship test app" (409)
 * Hint: An app's name is unique in the workspace; a stopped run may have left one (TIDY_ONLY=1 of the build script removes it).
 */
When(/^(I |we )*create the app "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  await h.goHome(page, this);
  const create = page.getByRole('button', { name: 'Create an app', exact: true });
  if (!(await h.until(() => create.isVisible(), h.WAIT.element))) throw h.failure(page, 'The dashboard does not offer "Create an app".', { hint: 'A Builder or an Admin of the workspace may create apps; log in as one.' });
  await create.click();
  const field = page.getByRole('textbox', { name: 'Enter app name' });
  if (!(await h.until(() => field.isVisible(), h.WAIT.element))) throw h.failure(page, 'The "Create app" dialog did not open.', { hint: 'Press "Create an app" in a browser.' });
  await field.fill(name);
  this.tjApps.add(name);
  const made = await h.clickAndAwait(page, page.getByRole('button', { name: '+ Create app' }), (m, u) => m === 'POST' && /\/api\/apps$/.test(u));
  if (!made || made.status() >= 300) {
    throw h.failure(page, `The site did not create the app "${name}"${made ? ` (${made.status()})` : ''}.`, { hint: 'An app\'s name is unique in the workspace; a stopped run may have left one (TIDY_ONLY=1 of the build script removes it).' });
  }
  await h.until(() => /\/apps\//.test(page.url()), h.WAIT.page);
  await h.editorReady(page);
});

/**
 * Rename an app through its card's menu ("Rename app").
 *
 * Example #1: When I rename the app "Webship test app" to "Webship test renamed"
 * Example #2: When we rename the app "Webship test app" to "Webship test orders"
 * Example #3: And I rename the app "Webship test one" to "Webship test two"
 * Example #4: Then I rename the app "Webship test app" to "Webship test app 2"
 * Example #5: When rename the app "Webship test app" to "Webship test renamed"
 *
 * Fails with: The site did not rename the app
 * Hint: An app's name is unique in the workspace and at most 100 characters.
 */
When(/^(I |we )*rename the app "([^"]*)" to "([^"]*)"$/, async function (pronounCase, name, renamed) {
  const page = this.page;
  if (!(await h.appCard(page, name).isVisible().catch(() => false))) await h.goHome(page, this);
  await cardMenu(page, name, 'Rename app');
  const dialog = page.getByRole('dialog').filter({ hasText: 'Rename app' }).last();
  const field = dialog.getByRole('textbox').first();
  if (!(await h.until(() => field.isVisible(), h.WAIT.element))) throw h.failure(page, 'The "Rename app" dialog did not open.', { hint: 'Choose "Rename app" in the card\'s menu in a browser.' });
  await field.fill(renamed);
  this.tjApps.add(renamed);
  const done = await h.clickAndAwait(page, dialog.getByRole('button', { name: 'Rename app' }), (m, u) => m === 'PUT' && /\/api\/apps\/[^/]+$/.test(u));
  if (!done || done.status() >= 300) throw h.failure(page, `The site did not rename the app "${name}" to "${renamed}"${done ? ` (${done.status()})` : ''}.`, { hint: 'An app\'s name is unique in the workspace and at most 100 characters.' });
  await h.until(() => h.appCard(page, renamed).isVisible(), h.WAIT.element);
});

/**
 * Delete an app through its card's menu ("Delete app", then "Yes").
 *
 * Example #1: When I delete the app "Webship test app"
 * Example #2: When we delete the app "Webship test renamed"
 * Example #3: And I delete the app "Webship test orders"
 * Example #4: Then I delete the app "Webship test app"
 * Example #5: When delete the app "Webship test app"
 *
 * Fails with: The site did not delete the app
 * Hint: A Builder or an Admin of the workspace may delete apps.
 */
When(/^(I |we )*delete the app "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  if (!(await h.appCard(page, name).isVisible().catch(() => false))) await h.goHome(page, this);
  await cardMenu(page, name, 'Delete app');
  const yes = page.locator('[data-cy=yes-button]').last();
  if (!(await h.until(() => yes.isVisible(), h.WAIT.element))) throw h.failure(page, 'The site asked nothing before deleting the app.', { hint: 'Choose "Delete app" in the card\'s menu in a browser.' });
  const done = await h.clickAndAwait(page, yes, (m, u) => m === 'DELETE' && /\/api\/apps\//.test(u));
  if (!done || done.status() >= 300) throw h.failure(page, `The site did not delete the app "${name}"${done ? ` (${done.status()})` : ''}.`, { hint: 'A Builder or an Admin of the workspace may delete apps.' });
  await h.until(async () => !(await h.appCard(page, name).isVisible().catch(() => false)), h.WAIT.element);
});

/**
 * Type in the search box of the dashboard; the cards that match stay.
 *
 * Example #1: When I search the apps for "Orders"
 * Example #2: When we search the apps for "Webship"
 * Example #3: And I search the apps for "test"
 * Example #4: When I search the apps for "nothing like it"
 * Example #5: When search the apps for "Orders"
 *
 * Fails with: The dashboard has no search box
 * Hint: Open the dashboard first ("When I go to the dashboard").
 */
When(/^(I |we )*search the apps for "([^"]*)"$/, async function (pronounCase, text) {
  const page = this.page;
  const box = page.locator('[data-cy=home-page-search-bar]').first();
  if (!(await box.isVisible().catch(() => false))) await h.goHome(page, this);
  if (!(await h.until(() => box.isVisible(), h.WAIT.element))) throw h.failure(page, 'The dashboard has no search box.', { hint: 'Open the dashboard first ("When I go to the dashboard").' });
  await Promise.all([
    page.waitForResponse((r) => /\/api\/apps\?/.test(r.url()) && r.url().includes(`searchKey=${encodeURIComponent(text)}`), { timeout: h.WAIT.request }).catch(() => null),
    box.fill(text),
  ]);
  await h.settle(page);
});

/**
 * The search of the dashboard shows this app, or does not.
 *
 * Example #1: Then the search should show the app "Webship Orders"
 * Example #2: Then the search should not show the app "Webship Orders"
 * Example #3: And the search should show the app "Webship test app"
 * Example #4: And the search should not show the app "Webship test app"
 * Example #5: Then the search should show the app "Webship Orders"
 *
 * Fails with: The search does not show the app "Customer portal"; it shows
 * Hint: The search matches the names of the apps; search first ("When I search the apps for "Orders"").
 */
Then(/^the search should( not)? show the app "([^"]*)"$/, async function (not, name) {
  const page = this.page;
  const ok = await h.until(async () => (await h.appCard(page, name).isVisible().catch(() => false)) === !not, h.WAIT.element);
  if (!ok) {
    const names = (await h.appNames(page)).map((n) => `"${n}"`).join(', ') || 'nothing';
    throw h.failure(page, `The search ${not ? 'shows' : 'does not show'} the app "${name}"; it shows ${names}.`, { hint: 'The search matches the names of the apps; search first ("When I search the apps for "Orders"").' });
  }
});

/**
 * Open an app from its card: "Launch" (the released app; the site opens it in a new tab, which the step follows in
 * this one) or "Edit" (the editor).
 *
 * Example #1: When I launch the app "Webship Orders"
 * Example #2: When I edit the app "Webship test app"
 * Example #3: And we launch the app "Webship Orders"
 * Example #4: And I edit the app "Webship Orders"
 * Example #5: When launch the app "Webship Orders"
 *
 * Fails with: The card of "Webship Orders" has no "Edit"
 * Hint: A Builder or an Admin may edit an app; anybody in the workspace may launch it.
 */
When(/^(I |we )*(launch|edit) the app "([^"]*)"$/, async function (pronounCase, how, name) {
  const page = this.page;
  if (!(await h.appCard(page, name).isVisible().catch(() => false))) await h.goHome(page, this);
  const card = await hoverCard(page, name);
  const button = card.locator(`[data-cy=${how}-button]`).first();
  if (!(await h.until(() => button.isVisible(), h.WAIT.element))) throw h.failure(page, `The card of "${name}" has no "${how === 'edit' ? 'Edit' : 'Launch'}".`, { hint: 'A Builder or an Admin may edit an app; anybody in the workspace may launch it.' });
  if (how === 'launch') {
    const [opened] = await Promise.all([page.context().waitForEvent('page', { timeout: h.WAIT.element }).catch(() => null), button.click()]);
    if (opened) {
      await opened.waitForURL(/\/applications\//, { timeout: h.WAIT.page }).catch(() => {});
      const address = opened.url();
      await opened.close().catch(() => {});
      await h.go(page, address);
    }
    await h.appReady(page);
  } else {
    await button.click();
    await h.until(() => /\/apps\//.test(page.url()), h.WAIT.page);
    await h.editorReady(page);
  }
});

/**
 * The workspace switcher (at the foot of the side bar) lists this workspace of the account, or does not.
 *
 * Example #1: Then the workspaces should include "Webship"
 * Example #2: Then the workspaces should not include "Nothing like it"
 * Example #3: And the workspaces should include "Webship"
 * Example #4: And the workspaces should not include "Webship test space"
 * Example #5: Then the workspaces should include "Webship"
 *
 * Fails with: The workspaces do not include "Elsewhere"; they are
 * Hint: The switcher lists the workspaces the account is a member of.
 */
Then(/^the workspaces should( not)? include "([^"]*)"$/, async function (not, name) {
  const page = this.page;
  const switcher = page.locator('[data-cy=workspace-name]').first();
  if (!(await switcher.isVisible().catch(() => false))) await h.goHome(page, this);
  await switcher.click();
  const entries = page.locator('[data-cy$="-name-selector"]');
  await h.until(async () => (await entries.count()) > 0, h.WAIT.element);
  const listed = (await entries.allInnerTexts()).map(h.fold).filter(Boolean);
  await page.keyboard.press('Escape').catch(() => {});
  if (listed.some((n) => h.same(n, name)) === Boolean(not)) {
    throw h.failure(page, `The workspaces ${not ? 'include' : 'do not include'} "${name}"; they are ${listed.map((n) => `"${n}"`).join(', ') || 'none'}.`, { hint: 'The switcher lists the workspaces the account is a member of.' });
  }
});

/**
 * Fill in the "Create workspace" dialog of the workspace switcher with a name, and stop there: a suite never creates a
 * workspace (the site does not let its Admin remove one again). Use it for the dialog's refusals.
 *
 * Example #1: When I try to create the workspace "Webship"
 * Example #2: When we try to create the workspace "Webship"
 * Example #3: And I try to create the workspace "Webship"
 * Example #4: When I try to create the workspace "webship"
 * Example #5: When try to create the workspace "Webship"
 *
 * Fails with: The workspace switcher does not offer to create a workspace
 * Hint: Open the dashboard first; the switcher is at the foot of the side bar.
 */
When(/^(I |we )*try to create the workspace "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  const switcher = page.locator('[data-cy=workspace-name]').first();
  if (!(await switcher.isVisible().catch(() => false))) await h.goHome(page, this);
  await switcher.click();
  const add = page.locator('[data-cy=add-new-workspace-link]').first();
  if (!(await h.until(() => add.isVisible(), h.WAIT.element))) throw h.failure(page, 'The workspace switcher does not offer to create a workspace.', { hint: 'Open the dashboard first; the switcher is at the foot of the side bar.' });
  await add.click();
  const field = page.locator('[data-cy=workspace-name-input-field]').first();
  if (!(await h.until(() => field.isVisible(), h.WAIT.element))) throw h.failure(page, 'The "Create workspace" dialog did not open.', { hint: 'Press "+" beside "Workspaces" in the switcher in a browser.' });
  await Promise.all([
    page.waitForResponse((r) => /unique/.test(r.url()), { timeout: h.WAIT.element }).catch(() => null),
    field.fill(name),
  ]);
  await h.settle(page);
});

/**
 * The "Create workspace" dialog refuses what it was given with this message, and keeps its button off.
 *
 * Example #1: Then the workspace should be refused with "Workspace name already exists"
 * Example #2: Then the workspace should be refused with "Workspace slug already exists"
 * Example #3: And the workspace should be refused with "already exists"
 * Example #4: Then the workspace should be refused with "Workspace name already exists"
 * Example #5: And the workspace should be refused with "Workspace slug already exists"
 *
 * Fails with: The "Create workspace" dialog does not refuse with "Name too long"; it says
 * Hint: Fill in the dialog first ("When I try to create the workspace "Webship"").
 */
Then(/^the workspace should be refused with "([^"]*)"$/, async function (expected) {
  const page = this.page;
  const dialog = page.getByRole('dialog').filter({ hasText: 'Create workspace' }).last();
  const said = await h.until(async () => {
    const t = h.fold(await h.textOf(dialog));
    return h.holds(t, expected) ? t : '';
  }, h.WAIT.element);
  const button = page.locator('[data-cy=create-workspace-button]').first();
  const off = await button.isDisabled().catch(() => false);
  const text = h.fold(await h.textOf(dialog));
  await page.locator('[data-cy=cancel-button]').last().click().catch(() => {});
  if (!said || !off) {
    throw h.failure(page, said ? 'The "Create workspace" dialog shows the refusal, but its button is on.' : `The "Create workspace" dialog does not refuse with "${expected}"; it says "${text}".`, { hint: 'Fill in the dialog first ("When I try to create the workspace "Webship"").' });
  }
});

/**
 * Open the users of the workspace (Workspace settings, Users): only an Admin may.
 *
 * Example #1: When I open the users of the workspace
 * Example #2: When we open the users of the workspace
 * Example #3: And I open the users of the workspace
 * Example #4: Given I open the users of the workspace
 * Example #5: When open the users of the workspace
 *
 * Fails with: The users of the workspace did not show
 * Hint: Only an Admin of the workspace may open its users; log in as one.
 */
When(/^(I |we )*open the users of the workspace$/, async function (pronounCase) {
  const page = this.page;
  const ws = await h.theWorkspace(this);
  await h.go(page, h.url(this, `/${ws.slug}/workspace-settings/users`));
  const shown = await h.until(() => page.locator('[data-cy$="-user-row"]').first().isVisible(), h.WAIT.page);
  if (!shown) throw h.failure(page, `The users of the workspace did not show (the page is ${page.url()}).`, { hint: 'Only an Admin of the workspace may open its users; log in as one.' });
  await h.settle(page);
});

/** The rows of the users page: [{ name, email, role, status }]. */
async function userRows(page) {
  return page.locator('[data-cy$="-user-row"]').evaluateAll((rows) => rows.filter((r) => r.getClientRects().length).map((r) => {
    const pick = (suffix) => { const e = r.querySelector(`[data-cy$="${suffix}"]`); return e ? e.textContent.trim() : ''; };
    const chip = r.querySelector('[data-cy=group-chip]');
    return { name: pick('-user-name'), email: pick('-user-email'), role: chip ? chip.textContent.trim() : '', status: pick('-user-status') };
  }));
}

/**
 * A user of the workspace (an account of the users registry, by its handle) has this role on the users page: Admin,
 * Builder or End-user.
 *
 * Example #1: Then the user "builder" should have the role "Builder"
 * Example #2: Then the user "enduser" should have the role "End-user"
 * Example #3: And the user "administrator" should have the role "Admin"
 * Example #4: Then the user "builder" should have the role "Builder"
 * Example #5: And the user "enduser" should have the role "End-user"
 *
 * Fails with: The user "builder" has the role "Builder", not "Admin"
 * Hint: The roles are Admin, Builder and End-user; the build of the site gives each account its role.
 */
Then(/^the user "([^"]*)" should have the role "([^"]*)"$/, async function (handle, role) {
  const page = this.page;
  const user = h.resolveUser(this, handle);
  if (!(await page.locator('[data-cy$="-user-row"]').first().isVisible().catch(() => false))) throw h.failure(page, 'The page shows no users.', { hint: 'Open them first ("When I open the users of the workspace").' });
  const row = await h.until(async () => (await userRows(page)).find((r) => h.same(r.email, user.email)), h.WAIT.element);
  if (!row) throw h.failure(page, `The users of the workspace do not include "${handle}" (${user.email}).`, { hint: 'The build of the site invites the accounts of the registry into the workspace.' });
  if (!h.same(row.role, role)) throw h.failure(page, `The user "${handle}" has the role "${row.role}", not "${role}".`, { hint: 'The roles are Admin, Builder and End-user; the build of the site gives each account its role.' });
});

/**
 * A user of the workspace (by handle) has this status on the users page: Active, Invited or Archived.
 *
 * Example #1: Then the user "builder" should be "Active"
 * Example #2: Then the user "enduser" should be "Active"
 * Example #3: And the user "administrator" should be "Active"
 * Example #4: Then the user "builder" should be "Active"
 * Example #5: And the user "enduser" should be "Active"
 *
 * Fails with: The user "builder" is "Active", not "Archived"
 * Hint: The build of the site activates every account of the registry.
 */
Then(/^the user "([^"]*)" should be "([^"]*)"$/, async function (handle, status) {
  const page = this.page;
  const user = h.resolveUser(this, handle);
  const row = await h.until(async () => (await userRows(page)).find((r) => h.same(r.email, user.email)), h.WAIT.element);
  if (!row) throw h.failure(page, `The users of the workspace do not include "${handle}" (${user.email}).`, { hint: 'Open them first ("When I open the users of the workspace").' });
  if (!h.same(row.status, status)) throw h.failure(page, `The user "${handle}" is "${row.status}", not "${status}".`, { hint: 'The build of the site activates every account of the registry.' });
});

/**
 * Type in the search box of the users page; the rows that match stay.
 *
 * Example #1: When I search the users for "builder"
 * Example #2: When we search the users for "example.com"
 * Example #3: And I search the users for "End user"
 * Example #4: When I search the users for "nobody"
 * Example #5: When search the users for "administrator"
 *
 * Fails with: The users page has no search box
 * Hint: Open the users first ("When I open the users of the workspace").
 */
When(/^(I |we )*search the users for "([^"]*)"$/, async function (pronounCase, text) {
  const page = this.page;
  const box = page.locator('[data-cy=input-field-user-filter-search]').first();
  if (!(await h.until(() => box.isVisible(), h.WAIT.element))) throw h.failure(page, 'The users page has no search box.', { hint: 'Open the users first ("When I open the users of the workspace").' });
  await Promise.all([
    page.waitForResponse((r) => /\/api\/organization-users/.test(r.url()) && r.request().method() === 'GET', { timeout: h.WAIT.request }).catch(() => null),
    box.fill(text),
  ]);
  await h.settle(page);
});

/**
 * The users page lists this address, or does not (after a search, for one).
 *
 * Example #1: Then the users should include "builder@example.com"
 * Example #2: Then the users should not include "enduser@example.com"
 * Example #3: And the users should include "administrator@example.com"
 * Example #4: And the users should not include "nobody@example.com"
 * Example #5: Then the users should include "enduser@example.com"
 *
 * Fails with: The users do not include "nobody@example.com"; they are
 * Hint: The page lists the accounts of the workspace by their email addresses.
 */
Then(/^the users should( not)? include "([^"]*)"$/, async function (not, email) {
  const page = this.page;
  const ok = await h.until(async () => (await userRows(page)).some((r) => h.same(r.email, email)) === !not, h.WAIT.element);
  if (!ok) {
    const listed = (await userRows(page)).map((r) => `"${r.email}"`).join(', ') || 'none';
    throw h.failure(page, `The users ${not ? 'include' : 'do not include'} "${email}"; they are ${listed}.`, { hint: 'The page lists the accounts of the workspace by their email addresses.' });
  }
});

/**
 * Fill in "Add users" ("Invite with email") with a name and an address, and send it. A suite invites nobody for real:
 * use it for the refusals (an address that is not one, an address the workspace has already).
 *
 * Example #1: When I invite "not-an-email" to the workspace
 * Example #2: When I invite "builder@example.com" to the workspace
 * Example #3: And we invite "not-an-email" to the workspace
 * Example #4: When I invite "enduser@example.com" to the workspace
 * Example #5: When invite "nobody at example" to the workspace
 *
 * Fails with: The users page does not offer "Add users"
 * Hint: Only an Admin of the workspace may add users; open the users first ("When I open the users of the workspace").
 */
When(/^(I |we )*invite "([^"]*)" to the workspace$/, async function (pronounCase, email) {
  const page = this.page;
  const add = page.locator('[data-cy=button-invite-new-user]').first();
  if (!(await add.isVisible().catch(() => false))) {
    const ws = await h.theWorkspace(this);
    await h.go(page, h.url(this, `/${ws.slug}/workspace-settings/users`));
  }
  if (!(await h.until(() => add.isVisible(), h.WAIT.page))) throw h.failure(page, 'The users page does not offer "Add users".', { hint: 'Only an Admin of the workspace may add users; open the users first ("When I open the users of the workspace").' });
  // A panel of an earlier invitation is closed first: the panel slides, and a click while it moves is lost.
  const panel = page.locator('[data-cy=add-users-card-title]').first();
  await h.until(async () => !(await panel.isVisible().catch(() => false)), h.WAIT.element);
  await add.click();
  const name = page.locator('[data-cy=name-input]').first();
  const address = page.locator('[data-cy=email-address-input]').first();
  if (!(await h.until(async () => (await name.isVisible()) && (await address.isEditable()), h.WAIT.element))) throw h.failure(page, 'The "Add users" panel did not open.', { hint: 'Press "Add users" in a browser.' });
  await settleBox(page, panel);
  await name.fill('Webship test');
  await address.fill(email);
  await h.until(async () => (await address.inputValue()) === email && (await name.inputValue()) === 'Webship test', h.WAIT.element);
  await Promise.all([
    page.waitForResponse((r) => /\/api\/organization-users$/.test(r.url()) && r.request().method() === 'POST', { timeout: h.WAIT.element }).catch(() => null),
    page.locator('[data-cy=button-invite-users]').first().click(),
  ]);
  await h.settle(page);
});

/**
 * "Add users" refused the invitation with this message: under the address field, or in the site's dialog (a taken
 * address: "Duplicate email found ..."). The step closes what is open.
 *
 * Example #1: Then the invitation should be refused with "Email is not valid"
 * Example #2: Then the invitation should be refused with "Duplicate email found"
 * Example #3: And the invitation should be refused with "Please provide a unique email address"
 * Example #4: Then the invitation should be refused with "not valid"
 * Example #5: And the invitation should be refused with "Duplicate email"
 *
 * Fails with: The invitation was not refused with "Too many users"; the panel says
 * Hint: Invite first ("When I invite "not-an-email" to the workspace").
 */
Then(/^the invitation should be refused with "([^"]*)"$/, async function (expected) {
  const page = this.page;
  const said = await h.until(async () => {
    const field = h.fold(await h.textOf(page.locator('[data-cy=error-message-email]').first()));
    const modal = h.fold(await h.textOf(page.locator('[data-cy=modal-message]').last()));
    const both = `${field} ${modal}`.trim();
    return h.holds(both, expected) ? both : '';
  }, h.WAIT.element);
  const seen = h.fold(`${await h.textOf(page.locator('[data-cy=error-message-email]').first())} ${await h.textOf(page.locator('[data-cy=modal-message]').last())}`);
  await page.keyboard.press('Escape').catch(() => {});
  await page.locator('[data-cy=cancel-button]').last().click({ timeout: 2000 }).catch(() => {});
  if (!said) throw h.failure(page, `The invitation was not refused with "${expected}"; the panel says "${seen || 'nothing'}".`, { hint: 'Invite first ("When I invite "not-an-email" to the workspace").' });
});
