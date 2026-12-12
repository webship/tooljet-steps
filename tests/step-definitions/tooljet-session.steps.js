'use strict';

// Session step definitions: logging in with the users registry, the sign-in form and its refusal, signing out, who the
// session is, the account menu, and the workspace settings an account may or may not open.
//
// The other step files: tooljet-home.steps.js (the dashboard, its apps, the workspaces and the users),
// tooljet-editor.steps.js (the app builder: components, their properties and events, pages, versions, releasing) and
// tooljet-app.steps.js (a released app).

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./tooljet-helpers');

/**
 * Log in with an account of the users registry in cucumber.js (`worldParameters.users`), by its handle, and make sure
 * the session is that account's. The first time in a run the account goes through the sign-in form; after that its
 * session is put back.
 *
 * Example #1: Given I am a logged in user with the "administrator" user
 * Example #2: Given I am a logged in user with the "builder" user
 * Example #3: Given we are a logged in user with the "enduser" user
 * Example #4: And I am a logged in user with the "builder" user
 * Example #5: When I am a logged in user with the "administrator" user
 *
 * Fails with: The "builder" user could not log in: Invalid credentials
 * Hint: Check its email and password in worldParameters.users; the build of the site makes the account "builder@example.com".
 */
Given(/^(I am|we are) a logged in user with the "([^"]*)" user$/, async function (pronounCase, handle) {
  await h.signInAs(this, handle);
});

/**
 * Log in through the sign-in form with the email address and the password of an account of the users registry, and
 * assert nothing: the step to use when the scenario is about the sign-in itself.
 *
 * Example #1: When I log in with the "builder" user
 * Example #2: When I log in with the "enduser" user
 * Example #3: When we log in with the "administrator" user
 * Example #4: And I log in with the "builder" user
 * Example #5: When log in with the "enduser" user
 *
 */
When(/^(I |we )*log in with the "([^"]*)" user$/, async function (pronounCase, handle) {
  const user = h.resolveUser(this, handle);
  await h.dropSession(this);
  await h.submitLogin(this.page, this, user.email, user.password);
});

/**
 * Fill in the sign-in form with an email address and a password as typed in the step, and send it. It asserts nothing.
 *
 * Example #1: When I log in as "nobody@example.com" with the password "not-the-right-one"
 * Example #2: When I log in as "nobody@example.org" with the password "whatever1"
 * Example #3: When we log in as "someone@example.com" with the password "wrong-password"
 * Example #4: And I log in as "builder@example.com" with the password "x1234567"
 * Example #5: When log in as "nobody@example.com" with the password "nope12345"
 *
 */
When(/^(I |we )*log in as "([^"]*)" with the password "([^"]*)"$/, async function (pronounCase, email, password) {
  if (!this.tjSecrets.includes(password)) this.tjSecrets.push(password);
  await h.dropSession(this);
  await h.submitLogin(this.page, this, email, password);
});

/**
 * Forget the browser's session on the site: a visitor.
 *
 * Example #1: Given I am not logged in
 * Example #2: Given we are not logged in
 * Example #3: And I am not logged in
 * Example #4: When I am not logged in
 * Example #5: Given I am not logged in
 *
 */
Given(/^(I am|we are) not logged in$/, async function (pronounCase) {
  await h.dropSession(this);
});

/**
 * The sign-in form refused what it was sent, and says so with this message.
 *
 * Example #1: Then the login should be refused with "Invalid credentials"
 * Example #2: Then the login should be refused with "invalid credentials"
 * Example #3: And the login should be refused with "Invalid credentials"
 * Example #4: Then the login should be refused with "Invalid"
 * Example #5: And the login should be refused with "credentials"
 *
 * Fails with: The login was not refused with "Your account is locked"; the form says "Invalid credentials".
 * Hint: The message is the form's own; open /login and send a wrong password to read it.
 */
Then(/^the login should be refused with "([^"]*)"$/, async function (expected) {
  const said = await h.until(() => h.formError(this.page), h.WAIT.element);
  if (!h.holds(said, expected)) {
    throw h.failure(this.page, `The login was not refused with "${expected}"; ${said ? `the form says "${said}"` : 'the form shows no refusal'}.`, { hint: 'The message is the form\'s own; open /login and send a wrong password to read it.' });
  }
});

/**
 * The page shows the sign-in form (the site's, or the one a released app shows to a visitor).
 *
 * Example #1: Then I should see the sign-in form
 * Example #2: Then we should see the sign-in form
 * Example #3: And I should see the sign-in form
 * Example #4: Then I should not see the sign-in form
 * Example #5: And we should not see the sign-in form
 *
 * Fails with: The page shows no sign-in form
 * Hint: Open /login in a browser, or sign out first ("Given I am not logged in").
 */
Then(/^(I |we )*should( not)? see the sign-in form$/, async function (pronounCase, not) {
  const form = h.loginForm(this.page);
  const shown = await h.until(async () => (await form.email.isVisible().catch(() => false)) === !not, not ? h.WAIT.element : h.WAIT.page);
  if (!shown) {
    throw h.failure(this.page, not ? 'The page shows the sign-in form.' : `The page shows no sign-in form (it is ${this.page.url()}).`, { hint: not ? 'Log in first ("Given I am a logged in user with the "builder" user").' : 'Open /login in a browser, or sign out first ("Given I am not logged in").' });
  }
});

/**
 * The site knows the browser's session as this account of the users registry (asked from its API).
 *
 * Example #1: Then I should be logged in as "builder"
 * Example #2: Then we should be logged in as "administrator"
 * Example #3: And I should be logged in as "enduser"
 * Example #4: Then I should be logged in as "administrator"
 * Example #5: And we should be logged in as "builder"
 *
 * Fails with: The session is not the "enduser" user's
 * Hint: Log in with that account first.
 */
Then(/^(I |we )*should be logged in as "([^"]*)"$/, async function (pronounCase, handle) {
  const user = h.resolveUser(this, handle);
  const me = await h.until(async () => {
    const who = await h.currentUser(this);
    return h.same(who, user.email) ? who : '';
  }, h.WAIT.element);
  if (!me) {
    const who = await h.currentUser(this);
    throw h.failure(this.page, `The session is not the "${handle}" user's (${user.email}); the site knows it as ${who ? `"${who}"` : 'nobody'}.`, { hint: 'Log in with that account first.' });
  }
});

/**
 * The site knows the browser's session as nobody's: a visitor.
 *
 * Example #1: Then I should not be logged in
 * Example #2: Then we should not be logged in
 * Example #3: And I should not be logged in
 * Example #4: Then I should not be logged in
 * Example #5: And we should not be logged in
 *
 * Fails with: The session is still the account
 * Hint: Sign out first ("When I sign out").
 */
Then(/^(I |we )*should not be logged in$/, async function (pronounCase) {
  const gone = await h.until(async () => !(await h.currentUser(this)), h.WAIT.element);
  if (!gone) throw h.failure(this.page, `The session is still the account "${await h.currentUser(this)}".`, { hint: 'Sign out first ("When I sign out").' });
});

/**
 * Sign out through the account menu (the settings button at the foot of the side bar, then "Logout"), and wait for the
 * sign-in form.
 *
 * Example #1: When I sign out
 * Example #2: When we sign out
 * Example #3: And I sign out
 * Example #4: Then I sign out
 * Example #5: When sign out
 *
 * Fails with: The page has no account menu to sign out from
 * Hint: Open the dashboard first ("When I go to the dashboard").
 */
When(/^(I |we )*sign out$/, async function (pronounCase) {
  const page = this.page;
  const menu = page.locator('[data-cy=settings-icon]').first();
  if (!(await h.until(() => menu.isVisible(), h.WAIT.element))) {
    await h.goHome(page, this).catch(() => {});
  }
  if (!(await h.until(() => menu.isVisible(), h.WAIT.element))) throw h.failure(page, 'The page has no account menu to sign out from.', { hint: 'Open the dashboard first ("When I go to the dashboard").' });
  await menu.click();
  const logout = page.locator('[data-cy=logout-link]').first();
  if (!(await h.until(() => logout.isVisible(), h.WAIT.element))) throw h.failure(page, 'The account menu has no "Logout".', { hint: 'Open the account menu in a browser.' });
  await logout.click();
  await h.until(() => h.loginForm(page).email.isVisible(), h.WAIT.page);
  await h.settle(page);
  this.tjSignedIn = '';
});

/**
 * The account menu (the settings button at the foot of the side bar) offers this entry, or does not. An Admin is
 * offered "Workspace settings"; a Builder and an End-user are not.
 *
 * Example #1: Then the account menu should offer "Workspace settings"
 * Example #2: Then the account menu should not offer "Workspace settings"
 * Example #3: And the account menu should offer "Profile settings"
 * Example #4: Then the account menu should offer "Logout"
 * Example #5: And the account menu should not offer "Workspace settings"
 *
 * Fails with: The account menu does not offer "Workspace settings"; it offers
 * Hint: What the menu offers follows the role of the account in the workspace.
 */
Then(/^the account menu should( not)? offer "([^"]*)"$/, async function (not, entry) {
  const page = this.page;
  // The dashboard drawn afresh: a page drawn for another session keeps that session's menu.
  await h.goHome(page, this);
  const menu = page.locator('[data-cy=settings-icon]').first();
  await menu.click();
  const items = page.locator('[data-cy=workspace-settings], [data-cy=profile-settings], [data-cy=marketplace-option], [data-cy=logout-link]');
  await h.until(async () => (await items.count()) > 0, h.WAIT.element);
  const offered = (await items.evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()))).filter(Boolean);
  await page.keyboard.press('Escape').catch(() => {});
  await menu.click().catch(() => {});
  const has = offered.some((o) => h.same(o, entry));
  if (has === Boolean(not)) {
    throw h.failure(page, `The account menu ${not ? 'offers' : 'does not offer'} "${entry}"; it offers ${offered.map((o) => `"${o}"`).join(', ') || 'nothing'}.`, { hint: 'What the menu offers follows the role of the account in the workspace.' });
  }
});

/**
 * Open the settings of the workspace of the test app (its users) by their address, as a person who knows it would.
 *
 * Example #1: When I open the workspace settings
 * Example #2: When we open the workspace settings
 * Example #3: And I open the workspace settings
 * Example #4: Given I open the workspace settings
 * Example #5: When open the workspace settings
 *
 */
When(/^(I |we )*open the workspace settings$/, async function (pronounCase) {
  const ws = await h.theWorkspace(this);
  await h.go(this.page, h.url(this, `/${ws.slug}/workspace-settings/users`));
  await h.until(async () => /workspace-settings/.test(this.page.url())
    ? this.page.locator('[data-cy=users-list-item], [data-cy=title-users-page]').first().isVisible()
    : true, h.WAIT.page);
});

/**
 * The workspace settings are open (their side bar lists "Users"), or the site sent the account away from them (back to
 * the dashboard): only an Admin may open them.
 *
 * Example #1: Then the workspace settings should be open
 * Example #2: Then the workspace settings should be refused
 * Example #3: And the workspace settings should be open
 * Example #4: And the workspace settings should be refused
 * Example #5: Then the workspace settings should be open
 *
 * Fails with: The workspace settings are open, but they should be refused
 * Hint: Only an Admin of the workspace may open its settings; check the account's role.
 */
Then(/^the workspace settings should be (open|refused)$/, async function (state) {
  const page = this.page;
  const open = async () => /workspace-settings/.test(page.url()) && page.locator('[data-cy=users-list-item]').first().isVisible().catch(() => false);
  const ok = await h.until(async () => (state === 'open' ? open() : !(await open()) && !/workspace-settings/.test(page.url())), h.WAIT.page);
  if (!ok) {
    throw h.failure(page, state === 'open' ? `The workspace settings did not open (the page is ${page.url()}).` : 'The workspace settings are open, but they should be refused.', { hint: 'Only an Admin of the workspace may open its settings; check the account\'s role.' });
  }
});
