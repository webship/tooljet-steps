'use strict';

// Released app step definitions: using an app the way its people do. Its fields, buttons and selects by what a person
// sees (their labels), the messages it shows, its texts with their bindings evaluated, its table (search, rows,
// selection, sort), its dialogs, its pages, and what the site does when an account may not open the app's editor.
//
// A released app draws its components after the page has loaded and evaluates their bindings ({{ ... }}) in the
// browser, so a text shows its value a moment later: every step waits for the value it looks for. A message shows for
// a few seconds only; the pack notes each one as it shows (tooljet-helpers.js), and the message steps read those notes.

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./tooljet-helpers');

/** The page of a released app, or a failure when the browser is not in one. */
async function inApp(world) {
  const page = world.page;
  if (!/\/applications\//.test(page.url())) throw h.failure(page, `The browser is not in a released app (it is ${page.url()}).`, { hint: 'Open one first ("Given I am using the app "Webship Orders"").' });
  const state = await h.appReady(page);
  if (state === 'login') throw h.failure(page, 'The app asks to sign in.', { hint: 'Log in first ("Given I am a logged in user with the "enduser" user").' });
  if (state === 'denied') throw h.failure(page, 'The site restricts the app for this account.', { hint: 'The account must be a member of the app\'s workspace.' });
  return page;
}

/** A field of the app (a text field, a number field ...) by its label. */
function field(page, label) {
  return page.getByRole('textbox', { name: h.exactly(label) }).or(page.getByRole('spinbutton', { name: h.exactly(label) })).first();
}

/** The table of the app (the first one), its rows' cells as text: [[cell, ...], ...]. */
async function tableRows(page) {
  return page.getByRole('table').first().locator('tbody tr, [role=rowgroup]:nth-of-type(2) [role=row]').evaluateAll((rows) => rows
    .filter((r) => r.getClientRects().length)
    .map((r) => [...r.querySelectorAll('td, [role=cell]')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()))).catch(() => []);
}

/** The headers of the app's table. */
async function tableHeaders(page) {
  return (await page.getByRole('table').first().getByRole('columnheader').allInnerTexts().catch(() => [])).map(h.fold);
}

/**
 * Open a released app of the workspace of the test app by its name, at its own address, and wait until it has drawn.
 *
 * Example #1: Given I am using the app "Webship Orders"
 * Example #2: Given we are using the app "Webship Orders"
 * Example #3: And I am using the app "Webship test app"
 * Example #4: When I am using the app "Webship Orders"
 * Example #5: Given I am using the app "Webship Orders"
 *
 * Fails with: The workspace "Webship" has no app "Customer portal"; it has
 * Hint: The build of the site imports the test app "Webship Orders"; a scenario that builds creates an app of its own first.
 */
Given(/^(I am|we are) using the app "([^"]*)"$/, async function (pronounCase, name) {
  const app = await h.findApp(this, name);
  await h.go(this.page, h.url(this, `/applications/${app.slug || app.id}`));
  await inApp(this);
});

/**
 * Open a released app by its address (/applications/<address>), whoever the browser is, and wait for what the site
 * shows: the app, its sign-in form, or its refusal.
 *
 * Example #1: When I open the app at "webship-orders"
 * Example #2: When we open the app at "webship-orders"
 * Example #3: And I open the app at "webship-orders/about"
 * Example #4: Given I open the app at "webship-orders"
 * Example #5: When open the app at "webship-orders"
 *
 */
When(/^(I |we )*open the app at "([^"]*)"$/, async function (pronounCase, address) {
  await h.go(this.page, h.url(this, `/applications/${address.replace(/^\/+/, '')}`));
  await h.appReady(this.page);
});

/**
 * Type in a field of the app, by its label.
 *
 * Example #1: When I fill in the app field "Customer name" with "Webship"
 * Example #2: When we fill in the app field "Customer name" with "Ada"
 * Example #3: And I fill in the app field "Search" with "Beta"
 * Example #4: When I fill in the app field "Customer name" with ""
 * Example #5: When fill in the app field "Customer name" with "Webship"
 *
 * Fails with: The app has no field "Email"; it has
 * Hint: The label is the one the field shows above it.
 */
When(/^(I |we )*fill in the app field "([^"]*)" with "([^"]*)"$/, async function (pronounCase, label, value) {
  const page = await inApp(this);
  const input = field(page, label);
  if (!(await h.until(() => input.isVisible(), h.WAIT.element))) {
    const names = await page.getByRole('textbox').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || (e.labels && e.labels[0] ? e.labels[0].textContent : '') || e.placeholder).filter(Boolean)).catch(() => []);
    throw h.failure(page, `The app has no field "${label}"; it has ${names.map((n) => `"${h.fold(n)}"`).join(', ') || 'none'}.`, { hint: 'The label is the one the field shows above it.' });
  }
  await input.fill(value);
  await h.settle(page);
});

/**
 * A field of the app holds this value.
 *
 * Example #1: Then the app field "Customer name" should contain "Webship"
 * Example #2: Then the app field "Customer name" should contain ""
 * Example #3: And the app field "Customer name" should contain "Ada"
 * Example #4: Then the app field "Search" should contain "Beta"
 * Example #5: And the app field "Customer name" should contain "Webship"
 *
 * Fails with: The app field "Customer name" contains "Webship", not "Ada"
 * Hint: Fill it first ("When I fill in the app field "Customer name" with "Ada"").
 */
Then(/^the app field "([^"]*)" should contain "([^"]*)"$/, async function (label, value) {
  const page = await inApp(this);
  const input = field(page, label);
  if (!(await h.until(() => input.isVisible(), h.WAIT.element))) throw h.failure(page, `The app has no field "${label}".`, { hint: 'The label is the one the field shows above it.' });
  if (!(await h.until(async () => (await input.inputValue()) === value, h.WAIT.element))) {
    throw h.failure(page, `The app field "${label}" contains "${await input.inputValue()}", not "${value}".`, { hint: `Fill it first ("When I fill in the app field "${label}" with "${value}"").` });
  }
});

/**
 * Press a button of the app by its text (an open dialog's buttons first).
 *
 * Example #1: When I press the app button "Say hello"
 * Example #2: When I press the app button "Order details"
 * Example #3: And we press the app button "Close"
 * Example #4: When I press the app button "Done"
 * Example #5: When press the app button "Say hello"
 *
 * Fails with: The app has no button "Save order"; it has
 * Hint: The text is the one the button shows.
 */
When(/^(I |we )*press the app button "([^"]*)"$/, async function (pronounCase, text) {
  const page = await inApp(this);
  const dialog = page.getByRole('dialog').last();
  const inDialog = (await dialog.isVisible().catch(() => false)) ? dialog.getByRole('button', { name: h.exactly(text) }).first() : null;
  const button = inDialog && (await inDialog.isVisible().catch(() => false)) ? inDialog : page.getByRole('button', { name: h.exactly(text) }).first();
  if (!(await h.until(() => button.isVisible(), h.WAIT.element))) {
    const names = (await page.getByRole('button').allInnerTexts().catch(() => [])).map(h.fold).filter(Boolean);
    throw h.failure(page, `The app has no button "${text}"; it has ${[...new Set(names)].map((n) => `"${n}"`).join(', ') || 'none'}.`, { hint: 'The text is the one the button shows.' });
  }
  await button.click();
  await h.settle(page);
});

/**
 * The app showed this message (a toast) since its page loaded, or did not. Messages stay a few seconds only: the pack
 * notes each one as it shows.
 *
 * Example #1: Then the app should show the message "Hello Webship"
 * Example #2: Then the app should show the message "Hello"
 * Example #3: And the app should show the message "Hello Ada"
 * Example #4: Then the app should not show the message "Hello Nobody"
 * Example #5: And the app should not show the message "Error"
 *
 * Fails with: The app did not show the message "Goodbye"; it showed
 * Hint: A message shows when its event runs; press the button first.
 */
Then(/^the app should( not)? show the message "([^"]*)"$/, async function (not, text) {
  const page = await inApp(this);
  const seen = async () => (await h.notes(page)).some((n) => h.holds(n, text));
  const ok = not ? !(await seen()) : await h.until(seen, h.WAIT.element);
  if (!ok) {
    const shown = (await h.notes(page)).map((n) => `"${n}"`).join(', ') || 'none';
    throw h.failure(page, `The app ${not ? 'showed' : 'did not show'} the message "${text}"; it showed ${shown}.`, { hint: 'A message shows when its event runs; press the button first.' });
  }
});

/**
 * The app shows this text (a text component, a label, a dialog's description ...), its bindings evaluated, or does not.
 *
 * Example #1: Then the app should show the text "Typed: Webship"
 * Example #2: Then the app should show the text "Selected: Gamma Tools"
 * Example #3: And the app should not show the text "Typed: Nobody"
 * Example #4: Then the app should show the text "Orders of the Webship test app"
 * Example #5: And the app should not show the text "Selected: Beta Foods"
 *
 * Fails with: The app does not show the text "Typed: Ada"
 * Hint: A binding shows its value a moment after the page draws; check what the text is bound to.
 */
Then(/^the app should( not)? show the text "([^"]*)"$/, async function (not, text) {
  const page = await inApp(this);
  const target = page.getByText(text, { exact: false }).first();
  const ok = await h.until(async () => (await target.isVisible().catch(() => false)) === !not, h.WAIT.element);
  if (!ok) throw h.failure(page, `The app ${not ? 'shows' : 'does not show'} the text "${text}".`, { hint: 'A binding shows its value a moment after the page draws; check what the text is bound to.' });
});

/**
 * Choose an option in a select of the app, by the select's label and the option's text.
 *
 * Example #1: When I choose "Shipped" in the app select "Status"
 * Example #2: When we choose "Pending" in the app select "Status"
 * Example #3: And I choose "Delivered" in the app select "Status"
 * Example #4: When I choose "Shipped" in the app select "Status"
 * Example #5: When choose "Pending" in the app select "Status"
 *
 * Fails with: The select "Status" has no option "Lost"; it has
 * Hint: The options are the ones the select lists when it opens.
 */
When(/^(I |we )*choose "([^"]*)" in the app select "([^"]*)"$/, async function (pronounCase, option, label) {
  const page = await inApp(this);
  const select = page.getByRole('combobox', { name: h.exactly(label) }).first();
  if (!(await h.until(() => select.isVisible(), h.WAIT.element))) throw h.failure(page, `The app has no select "${label}".`, { hint: 'The label is the one the select shows above it.' });
  await select.click();
  const options = page.getByRole('option');
  await h.until(async () => (await options.count()) > 0, h.WAIT.element);
  const choice = page.getByRole('option', { name: h.exactly(option) }).first();
  if (!(await choice.isVisible().catch(() => false))) {
    const listed = (await options.allInnerTexts()).map(h.fold);
    await page.keyboard.press('Escape').catch(() => {});
    throw h.failure(page, `The select "${label}" has no option "${option}"; it has ${listed.map((o) => `"${o}"`).join(', ') || 'none'}.`, { hint: 'The options are the ones the select lists when it opens.' });
  }
  await choice.click();
  await h.settle(page);
});

/**
 * A select of the app shows this option as chosen.
 *
 * Example #1: Then the app select "Status" should show "Shipped"
 * Example #2: Then the app select "Status" should show "Select an option"
 * Example #3: And the app select "Status" should show "Pending"
 * Example #4: Then the app select "Status" should show "Delivered"
 * Example #5: And the app select "Status" should show "Shipped"
 *
 * Fails with: The app select "Status" shows "Shipped", not "Lost"
 * Hint: Choose it first ("When I choose "Lost" in the app select "Status"").
 */
Then(/^the app select "([^"]*)" should show "([^"]*)"$/, async function (label, option) {
  const page = await inApp(this);
  const select = page.getByRole('combobox', { name: h.exactly(label) }).first();
  if (!(await h.until(() => select.isVisible(), h.WAIT.element))) throw h.failure(page, `The app has no select "${label}".`, { hint: 'The label is the one the select shows above it.' });
  const read = async () => h.fold(await select.innerText().catch(() => ''));
  if (!(await h.until(async () => h.same(await read(), option), h.WAIT.element))) {
    throw h.failure(page, `The app select "${label}" shows "${await read()}", not "${option}".`, { hint: `Choose it first ("When I choose "${option}" in the app select "${label}"").` });
  }
});

/**
 * Type in the search box of the app's table; the rows that match stay.
 *
 * Example #1: When I search the app table for "Beta"
 * Example #2: When we search the app table for "Shipped"
 * Example #3: And I search the app table for "Gamma"
 * Example #4: When I search the app table for ""
 * Example #5: When search the app table for "nothing like it"
 *
 * Fails with: The app's table has no search box
 * Hint: The table's search box is on in its properties ("Search box").
 */
When(/^(I |we )*search the app table for "([^"]*)"$/, async function (pronounCase, text) {
  const page = await inApp(this);
  const box = page.getByRole('textbox', { name: 'Search', exact: true }).first();
  if (!(await h.until(() => box.isVisible(), h.WAIT.element))) throw h.failure(page, 'The app\'s table has no search box.', { hint: 'The table\'s search box is on in its properties ("Search box").' });
  const before = JSON.stringify(await tableRows(page));
  await box.fill(text);
  await h.until(async () => JSON.stringify(await tableRows(page)) !== before, 2000);
  await h.settle(page);
});

/**
 * The app's table shows this many rows.
 *
 * Example #1: Then the app table should show 5 rows
 * Example #2: Then the app table should show 1 row
 * Example #3: And the app table should show 0 rows
 * Example #4: Then the app table should show 2 rows
 * Example #5: And the app table should show 5 rows
 *
 * Fails with: The app table shows 5 rows, not 3
 * Hint: A search narrows the rows; search for "" to see them all.
 */
Then(/^the app table should show (\d+) rows?$/, async function (count) {
  const page = await inApp(this);
  const want = Number(count);
  const rows = async () => (await tableRows(page)).filter((r) => r.length > 1).length;
  if (!(await h.until(async () => (await rows()) === want, h.WAIT.element))) {
    throw h.failure(page, `The app table shows ${await rows()} rows, not ${want}.`, { hint: 'A search narrows the rows; search for "" to see them all.' });
  }
});

/**
 * The app's table shows a row with a cell of this text, or does not.
 *
 * Example #1: Then the app table should show a row with "Beta Foods"
 * Example #2: Then the app table should not show a row with "Beta Foods"
 * Example #3: And the app table should show a row with "Gamma Tools"
 * Example #4: Then the app table should not show a row with "Omega Shop"
 * Example #5: And the app table should show a row with "Shipped"
 *
 * Fails with: The app table shows no row with "Omega Shop"
 * Hint: A search narrows the rows; search for "" to see them all.
 */
Then(/^the app table should( not)? show a row with "([^"]*)"$/, async function (not, text) {
  const page = await inApp(this);
  const has = async () => (await tableRows(page)).some((r) => r.some((c) => h.same(c, text)));
  if (!(await h.until(async () => (await has()) === !not, h.WAIT.element))) {
    throw h.failure(page, `The app table ${not ? 'shows a row' : 'shows no row'} with "${text}".`, { hint: 'A search narrows the rows; search for "" to see them all.' });
  }
});

/**
 * Select the row of the app's table that has a cell of this text (click it).
 *
 * Example #1: When I select the app table row with "Gamma Tools"
 * Example #2: When we select the app table row with "Beta Foods"
 * Example #3: And I select the app table row with "Alpha Books"
 * Example #4: When I select the app table row with "Delta Wear"
 * Example #5: When select the app table row with "Epsilon Toys"
 *
 * Fails with: The app table has no row with "Omega Shop"
 * Hint: The text is a cell's whole text.
 */
When(/^(I |we )*select the app table row with "([^"]*)"$/, async function (pronounCase, text) {
  const page = await inApp(this);
  const cell = page.getByRole('table').first().getByRole('cell', { name: h.exactly(text) }).first();
  if (!(await h.until(() => cell.isVisible(), h.WAIT.element))) throw h.failure(page, `The app table has no row with "${text}".`, { hint: 'The text is a cell\'s whole text.' });
  await cell.click();
  await h.until(() => page.getByRole('table').first().locator('[data-state=selected]').filter({ hasText: text }).first().isVisible(), h.WAIT.element);
  await h.settle(page);
});

/**
 * The selected row of the app's table has a cell of this text.
 *
 * Example #1: Then the selected app table row should have "Gamma Tools"
 * Example #2: Then the selected app table row should have "Delivered"
 * Example #3: And the selected app table row should have "$300.00"
 * Example #4: Then the selected app table row should have "Beta Foods"
 * Example #5: And the selected app table row should have "3"
 *
 * Fails with: The selected app table row does not have "Beta Foods"
 * Hint: Select a row first ("When I select the app table row with "Beta Foods"").
 */
Then(/^the selected app table row should have "([^"]*)"$/, async function (text) {
  const page = await inApp(this);
  const row = page.getByRole('table').first().locator('[data-state=selected]').first();
  const read = async () => [...(await row.locator('td, [role=cell]').allInnerTexts().catch(() => []))].map(h.fold);
  if (!(await h.until(async () => (await read()).some((c) => h.same(c, text)), h.WAIT.element))) {
    const cells = await read();
    throw h.failure(page, `The selected app table row does not have "${text}"; ${cells.length ? `it has ${cells.map((c) => `"${c}"`).join(', ')}` : 'no row is selected'}.`, { hint: `Select a row first ("When I select the app table row with "${text}"").` });
  }
});

/**
 * Sort the app's table by a column (press its header once; the table sorts ascending first, descending on the second
 * press).
 *
 * Example #1: When I sort the app table by "Total"
 * Example #2: When we sort the app table by "Customer"
 * Example #3: And I sort the app table by "ID"
 * Example #4: When I sort the app table by "Status"
 * Example #5: When sort the app table by "Total"
 *
 * Fails with: The app table has no column "Price"; it has
 * Hint: The column is the one its header shows.
 */
When(/^(I |we )*sort the app table by "([^"]*)"$/, async function (pronounCase, column) {
  const page = await inApp(this);
  const header = page.getByRole('table').first().getByRole('columnheader', { name: h.exactly(column) }).first();
  if (!(await h.until(() => header.isVisible(), h.WAIT.element))) {
    throw h.failure(page, `The app table has no column "${column}"; it has ${(await tableHeaders(page)).map((c) => `"${c}"`).join(', ') || 'none'}.`, { hint: 'The column is the one its header shows.' });
  }
  const before = await header.getAttribute('aria-sort');
  await header.getByRole('button').first().click();
  await h.until(async () => (await header.getAttribute('aria-sort')) !== before, h.WAIT.element);
  await h.settle(page);
});

/**
 * A column of the app's table reads these values, top to bottom, separated by commas.
 *
 * Example #1: Then the app table column "Total" should read "$45.00, $80.00, $120.00, $150.00, $300.00"
 * Example #2: Then the app table column "Customer" should read "Alpha Books, Beta Foods, Delta Wear, Epsilon Toys, Gamma Tools"
 * Example #3: And the app table column "ID" should read "1, 2, 3, 4, 5"
 * Example #4: Then the app table column "Status" should read "Pending"
 * Example #5: And the app table column "Total" should read "$300.00, $150.00, $120.00, $80.00, $45.00"
 *
 * Fails with: The app table column "Total" reads
 * Hint: The table sorts ascending on the first press of a header, descending on the second.
 */
Then(/^the app table column "([^"]*)" should read "([^"]*)"$/, async function (column, values) {
  const page = await inApp(this);
  const headers = await tableHeaders(page);
  const index = headers.findIndex((c) => h.same(c, column));
  if (index < 0) throw h.failure(page, `The app table has no column "${column}"; it has ${headers.map((c) => `"${c}"`).join(', ') || 'none'}.`, { hint: 'The column is the one its header shows.' });
  const want = values.split(',').map(h.fold);
  const read = async () => (await tableRows(page)).filter((r) => r.length > index).map((r) => r[index]);
  if (!(await h.until(async () => JSON.stringify(await read()) === JSON.stringify(want), h.WAIT.element))) {
    throw h.failure(page, `The app table column "${column}" reads "${(await read()).join(', ')}", not "${want.join(', ')}".`, { hint: 'The table sorts ascending on the first press of a header, descending on the second.' });
  }
});

/**
 * The app shows a dialog with this title (or a text it holds), or does not.
 *
 * Example #1: Then the app should show the dialog "Order details"
 * Example #2: Then the app should not show the dialog "Order details"
 * Example #3: And the app should show the dialog "Customer: Gamma Tools"
 * Example #4: Then the app should show the dialog "Order details"
 * Example #5: And the app should not show the dialog "Delete order"
 *
 * Fails with: The app does not show the dialog "Delete order"
 * Hint: A dialog opens when its button is pressed.
 */
Then(/^the app should( not)? show the dialog "([^"]*)"$/, async function (not, text) {
  const page = await inApp(this);
  const dialog = page.getByRole('dialog').filter({ hasText: text }).first();
  const ok = await h.until(async () => (await dialog.isVisible().catch(() => false)) === !not, h.WAIT.element);
  if (!ok) throw h.failure(page, `The app ${not ? 'shows' : 'does not show'} the dialog "${text}".`, { hint: 'A dialog opens when its button is pressed.' });
});

/**
 * Go to a page of the app through its navigation, by the page's name.
 *
 * Example #1: When I go to the app page "About"
 * Example #2: When we go to the app page "Home"
 * Example #3: And I go to the app page "About"
 * Example #4: Given I go to the app page "Home"
 * Example #5: When go to the app page "About"
 *
 * Fails with: The app's navigation has no page "Help"; it has
 * Hint: The name is the one the navigation shows.
 */
When(/^(I |we )*go to the app page "([^"]*)"$/, async function (pronounCase, name) {
  const page = await inApp(this);
  const item = page.locator('button.tj-list-item').filter({ hasText: h.exactly(name) }).first();
  const entry = (await item.isVisible().catch(() => false)) ? item : page.getByRole('button', { name: h.exactly(name) }).first();
  if (!(await h.until(() => entry.isVisible(), h.WAIT.element))) {
    const names = (await page.locator('button.tj-list-item').allInnerTexts().catch(() => [])).map(h.fold).filter(Boolean);
    throw h.failure(page, `The app's navigation has no page "${name}"; it has ${names.map((n) => `"${n}"`).join(', ') || 'none'}.`, { hint: 'The name is the one the navigation shows.' });
  }
  const before = page.url();
  await entry.click();
  await h.until(() => page.url() !== before, h.WAIT.element);
  await h.settle(page);
});

/**
 * The navigation of the app marks this page as the open one.
 *
 * Example #1: Then the app page "About" should be open
 * Example #2: Then the app page "Home" should be open
 * Example #3: And the app page "About" should be open
 * Example #4: Then the app page "Home" should be open
 * Example #5: And the app page "About" should be open
 *
 * Fails with: The app page "Help" is not the open one
 * Hint: Go to it first ("When I go to the app page "Help"").
 */
Then(/^the app page "([^"]*)" should be open$/, async function (name) {
  const page = await inApp(this);
  const read = async () => h.fold(await page.evaluate(() => {
    const item = document.querySelector('button.tj-list-item-selected');
    return item ? (item.getAttribute('aria-label') || item.textContent || '') : '';
  }).catch(() => ''));
  if (!(await h.until(async () => h.same(await read(), name), h.WAIT.element))) {
    throw h.failure(page, `The app page "${name}" is not the open one; "${await read() || 'none'}" is.`, { hint: `Go to it first ("When I go to the app page "${name}"").` });
  }
});

/**
 * Open the editor of the app the browser shows, by its address, as a person who knows it would (an End-user may not).
 *
 * Example #1: When I open the editor of this app
 * Example #2: When we open the editor of this app
 * Example #3: And I open the editor of this app
 * Example #4: Then I open the editor of this app
 * Example #5: When open the editor of this app
 *
 */
When(/^(I |we )*open the editor of this app$/, async function (pronounCase) {
  const page = this.page;
  const slug = (page.url().match(/\/applications\/([^/?#]+)/) || [])[1];
  if (!slug) throw h.failure(page, `The browser is not in a released app (it is ${page.url()}).`, { hint: 'Open one first ("Given I am using the app "Webship Orders"").' });
  const ws = await h.theWorkspace(this);
  await h.go(page, h.url(this, `/${ws.slug}/apps/${slug}`));
  await h.until(async () => (await h.restricted(page)) || page.locator('#real-canvas').isVisible(), h.WAIT.page);
});

/**
 * The site restricts the app for this account ("Restricted access"), or the editor opened.
 *
 * Example #1: Then the site should restrict the app
 * Example #2: Then the site should not restrict the app
 * Example #3: And the site should restrict the app
 * Example #4: And the site should not restrict the app
 * Example #5: Then the site should restrict the app
 *
 * Fails with: The site does not restrict the app
 * Hint: An End-user may use a released app but not open its editor.
 */
Then(/^the site should( not)? restrict the app$/, async function (not) {
  const page = this.page;
  const ok = await h.until(async () => Boolean(await h.restricted(page)) === !not, h.WAIT.page);
  if (!ok) throw h.failure(page, `The site ${not ? 'restricts' : 'does not restrict'} the app (the page is ${page.url()}).`, { hint: 'An End-user may use a released app but not open its editor.' });
});

/**
 * A released app asks a visitor to sign in ("Sign in to application - <name>"), naming the app.
 *
 * Example #1: Then the app "Webship Orders" should ask to sign in
 * Example #2: And the app "Webship Orders" should ask to sign in
 * Example #3: Then the app "Webship test app" should ask to sign in
 * Example #4: Then the app "Webship Orders" should ask to sign in
 * Example #5: And the app "Webship Orders" should ask to sign in
 *
 * Fails with: The app "Webship Orders" does not ask to sign in
 * Hint: A visitor who opens a released app that is not public is asked to sign in ("Given I am not logged in").
 */
Then(/^the app "([^"]*)" should ask to sign in$/, async function (name) {
  const page = this.page;
  const prompt = page.getByText(`Sign in to application - ${name}`, { exact: false }).first();
  if (!(await h.until(() => prompt.isVisible(), h.WAIT.page))) throw h.failure(page, `The app "${name}" does not ask to sign in (the page is ${page.url()}).`, { hint: 'A visitor who opens a released app that is not public is asked to sign in ("Given I am not logged in").' });
});
