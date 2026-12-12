'use strict';

// Editor step definitions: building a page of an app. Adding a component from the components panel (dragged onto the
// canvas, as a person does), naming and selecting components, setting a property to text or a binding ({{ ... }}),
// giving a component an event that shows a message, deleting a component, adding a page, saving the version and
// releasing it, and opening the released app.
//
// The editor saves each change by itself: a POST of a new component, a PUT of a changed one (its name, a property, an
// event), a DELETE of a removed one, and a PUT of a page. Every step waits for that request to come back, never on the
// clock. A version that is saved is locked: the editor of a released app shows its components but takes no change.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./tooljet-helpers');

// The requests that save a change of the editor: a component made, changed or removed, a page or an event changed.
const SAVE = (m, u) => m !== 'GET' && /\/api\/v2\/apps\/[^/]+\/versions\/[^/]+\/(components|pages|events)/.test(u);
const EVENTS = (m, u) => m !== 'GET' && /\/api\/v2\/apps\/[^/]+\/versions\/[^/]+\/events/.test(u);

/** The page of the editor, or a failure when the browser is not in one. */
async function inEditor(world) {
  const page = world.page;
  if (!/\/apps\//.test(page.url())) throw h.failure(page, `The browser is not in the editor of an app (it is ${page.url()}).`, { hint: 'Create an app or edit one first ("When I create the app "Webship test app"").' });
  await h.editorReady(page);
  return page;
}

/** Close the components panel when it is open: it covers the left of the canvas. */
async function closePanel(page) {
  const close = page.locator('[data-cy=components-close-button]').first();
  if (await close.isVisible().catch(() => false)) {
    await close.click();
    await h.until(async () => !(await page.getByPlaceholder('Search components').isVisible().catch(() => false)), h.WAIT.element);
  }
}

/** The names of the components on the canvas of the open page. */
async function canvasComponents(page) {
  return page.locator('#real-canvas [data-cy^="draggable-widget-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-cy').replace(/^draggable-widget-/, ''))).catch(() => []);
}

/** The name of the component the inspector shows, or ''. */
async function selected(page) {
  const name = page.locator('[data-cy=edit-widget-name]').first();
  if (!(await name.isVisible().catch(() => false))) return '';
  return name.inputValue().catch(() => '');
}

/** Fill a code field of the inspector (a property, an event's option) with a value, and leave it. */
async function fillCode(page, field, value, escape = true) {
  const editor = field.locator('.cm-content').first();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText(value);
  // The field offers completions while one types a binding: close them before leaving it (an Escape with none open
  // would close the event handler around the field instead).
  if (escape && await h.until(() => page.locator('.cm-tooltip-autocomplete').first().isVisible(), 500)) await page.keyboard.press('Escape');
}

/** What a code field holds (its lines; the editor's screen-reader announcements left out). */
async function codeOf(field) {
  return h.fold((await field.locator('.cm-line').allInnerTexts().catch(() => [])).join('\n'));
}

/** The code field of a property of the selected component, by the label the inspector shows. */
async function propertyField(page, label) {
  const field = page.locator(`[data-cy="${h.hook(label)}-input-field"]`).first();
  if (await h.until(() => field.isVisible(), h.WAIT.element)) return field;
  const labels = (await page.locator('[data-cy$="-widget-parameter-label"]').allInnerTexts().catch(() => [])).map(h.fold).filter(Boolean);
  throw h.failure(page, `The component "${await selected(page)}" has no property "${label}"; it has ${labels.map((l) => `"${l}"`).join(', ') || 'none'}.`, { hint: 'The label is the one the inspector shows (a Button\'s text is its "Label", a Text\'s is its "Text").' });
}

/** Leave a field of the inspector by clicking the component's name above it, and wait for the editor's save. */
async function leaveAndSave(page) {
  const [saved] = await Promise.all([
    page.waitForResponse((r) => SAVE(r.request().method(), r.url()), { timeout: h.WAIT.request }).catch(() => null),
    page.locator('[data-cy=edit-widget-name]').first().click(),
  ]);
  if (saved && saved.status() >= 400) throw h.failure(page, `The editor could not save the change (${saved.status()}).`, { hint: 'A saved version is locked: create a draft version to change it.' });
  await h.settle(page);
  return saved;
}

/**
 * Add a component from the components panel onto the canvas (dragged there, as a person does), by the name the panel
 * shows. The editor selects the new component.
 *
 * Example #1: When I add the "Input" component to the page
 * Example #2: When I add the "Button" component to the page
 * Example #3: And we add the "Text" component to the page
 * Example #4: When I add the "Data Table" component to the page
 * Example #5: When add the "Select" component to the page
 *
 * Fails with: The components panel has no "Calendar view"; for "Calendar view" it offers
 * Hint: The name is the one the components panel shows under its picture.
 */
When(/^(I |we )*add the "([^"]*)" component to the page$/, async function (pronounCase, kind) {
  const page = await inEditor(this);
  const search = page.getByPlaceholder('Search components');
  if (!(await search.isVisible().catch(() => false))) await page.locator('[data-cy=left-sidebar-components-button]').click();
  if (!(await h.until(() => search.isVisible(), h.WAIT.element))) throw h.failure(page, 'The editor shows no components panel.', { hint: 'Press "Add" in the editor\'s side bar in a browser.' });
  await search.fill(kind);
  const card = page.locator('[data-cy^="custom-component-"]').filter({ has: page.locator('.component-title', { hasText: h.exactly(kind) }) }).first();
  if (!(await h.until(() => card.isVisible(), h.WAIT.element))) {
    const offered = (await page.locator('[data-cy^="custom-component-"] .component-title').allInnerTexts().catch(() => [])).map((n) => `"${h.fold(n)}"`).join(', ');
    throw h.failure(page, `The components panel has no "${kind}"; for "${kind}" it offers ${offered || 'nothing'}.`, { hint: 'The name is the one the components panel shows under its picture.' });
  }
  const before = await canvasComponents(page);
  const canvas = page.locator('#real-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw h.failure(page, 'The editor has no canvas to drop a component on.', { hint: 'Open a page of the app in the editor.' });
  // Right of the components panel, below what the page holds already.
  const panel = await page.locator('[data-cy=components-close-button]').first().boundingBox().catch(() => null);
  const bottom = await page.locator('#real-canvas [data-cy^="draggable-widget-"]').evaluateAll((els) => els.reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), 0)).catch(() => 0);
  const left = Math.max(box.x, panel ? panel.x + panel.width + 40 : box.x);
  const x = Math.min(left + 120, box.x + box.width - 200) - box.x;
  const y = Math.min(Math.max(60, bottom - box.y + 30), box.height - 80);
  // The first drag after the editor opens can fall through before the canvas listens for drops (the platform's own
  // tests prime theirs): a drag that saved nothing is tried again, up to three times, each waiting for the save.
  let saved = null;
  for (let attempt = 0; attempt < 3 && !saved; attempt += 1) {
    [saved] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && SAVE('POST', r.url()), { timeout: attempt < 2 ? 5000 : h.WAIT.request }).catch(() => null),
      (async () => {
        await card.hover();
        await page.mouse.down();
        await page.mouse.move(box.x + x - 20, box.y + y - 20, { steps: 5 });
        await page.mouse.move(box.x + x, box.y + y, { steps: 5 });
        await page.mouse.up();
      })(),
    ]);
  }
  const added = await h.until(async () => (await canvasComponents(page)).find((n) => !before.includes(n)), h.WAIT.element);
  if (!added || !saved) throw h.failure(page, `The "${kind}" component did not land on the canvas${saved ? '' : ' (the editor saved nothing)'}.`, { hint: 'Drag it from the components panel onto the canvas in a browser.' });
  if (saved.status() >= 400) throw h.failure(page, `The editor could not save the page (${saved.status()}).`, { hint: 'A saved version is locked: create a draft version to change it.' });
  await h.until(async () => h.same(await selected(page), added), h.WAIT.element);
  // The platform's own tests close the panel after a drop: it covers the left of the canvas.
  await closePanel(page);
  await h.settle(page);
});

/**
 * Give the selected component a name (the name at the top of the inspector). Bindings use it:
 * {{components.NameInput.value}}.
 *
 * Example #1: When I name the component "NameInput"
 * Example #2: When I name the component "GreetButton"
 * Example #3: And we name the component "GreetingText"
 * Example #4: Then I name the component "OrdersTable"
 * Example #5: When name the component "NameInput"
 *
 * Fails with: The editor kept the name "input1"; it did not take "Name Input".
 * Hint: A name is one word of letters, digits and underscores, and unique in the app.
 */
When(/^(I |we )*name the component "([^"]*)"$/, async function (pronounCase, name) {
  const page = await inEditor(this);
  const field = page.locator('[data-cy=edit-widget-name]').first();
  if (!(await h.until(() => field.isVisible(), h.WAIT.element))) throw h.failure(page, 'No component is selected.', { hint: 'Add a component or select one first ("When I select the component "input1"").' });
  const before = await field.inputValue();
  await field.click();
  await field.fill(name);
  const [saved] = await Promise.all([
    page.waitForResponse((r) => SAVE(r.request().method(), r.url()), { timeout: h.WAIT.request }).catch(() => null),
    field.blur(),
  ]);
  const took = await h.until(async () => (await canvasComponents(page)).includes(name), h.WAIT.element);
  if (!took || !saved) {
    throw h.failure(page, `The editor kept the name "${before}"; it did not take "${name}".`, { hint: 'A name is one word of letters, digits and underscores, and unique in the app.' });
  }
  await h.settle(page);
});

/**
 * Select a component of the open page by its name: the inspector shows it.
 *
 * Example #1: When I select the component "NameInput"
 * Example #2: When I select the component "GreetButton"
 * Example #3: And we select the component "OrdersTable"
 * Example #4: Given I select the component "GreetingText"
 * Example #5: When select the component "StatusSelect"
 *
 * Fails with: The page has no component "CalendarView"; it has
 * Hint: The name is the one the component's handle shows on the canvas.
 */
When(/^(I |we )*select the component "([^"]*)"$/, async function (pronounCase, name) {
  const page = await inEditor(this);
  const box = page.locator(`#real-canvas [data-cy="draggable-widget-${name}"]`).first();
  if (!(await h.until(() => box.isVisible(), h.WAIT.element))) {
    throw h.failure(page, `The page has no component "${name}"; it has ${(await canvasComponents(page)).map((n) => `"${n}"`).join(', ') || 'none'}.`, { hint: 'The name is the one the component\'s handle shows on the canvas.' });
  }
  if (h.same(await selected(page), name)) return;
  await closePanel(page);
  await box.click();
  if (!(await h.until(async () => h.same(await selected(page), name), h.WAIT.element))) throw h.failure(page, `The inspector does not show "${name}" after it was clicked; it shows "${await selected(page)}".`, { hint: 'Click the component on the canvas in a browser.' });
});

/**
 * Set a property of the selected component, by the label the inspector shows, to a value: text, or a binding such as
 * {{components.NameInput.value}}. The editor saves it.
 *
 * Example #1: When I set the "Label" property to "Say hello"
 * Example #2: When I set the "Text" property to "Typed: {{components.NameInput.value}}"
 * Example #3: And we set the "Placeholder" property to "Your name"
 * Example #4: When I set the "Label" property to "Customer name"
 * Example #5: When set the "Default value" property to "Webship"
 *
 * Fails with: The component "GreetButton" has no property "Colour"; it has
 * Hint: The label is the one the inspector shows (a Button's text is its "Label", a Text's is its "Text").
 */
When(/^(I |we )*set the "([^"]*)" property to "([^"]*)"$/, async function (pronounCase, label, value) {
  const page = await inEditor(this);
  if (!(await selected(page))) throw h.failure(page, 'No component is selected.', { hint: 'Add a component or select one first ("When I select the component "NameInput"").' });
  const field = await propertyField(page, label);
  await fillCode(page, field, value);
  const saved = await leaveAndSave(page);
  if (!saved) throw h.failure(page, `The editor did not save the "${label}" property.`, { hint: 'Type in the property\'s field and click outside it in a browser.' });
});

/**
 * A property of the selected component holds this value (as typed: a binding is not evaluated).
 *
 * Example #1: Then the "Label" property should be "Say hello"
 * Example #2: Then the "Text" property should be "Typed: {{components.NameInput.value}}"
 * Example #3: And the "Placeholder" property should be "Your name"
 * Example #4: Then the "Label" property should be "Customer name"
 * Example #5: And the "Default value" property should be "Webship"
 *
 * Fails with: The "Label" property of "GreetButton" is "Say hello", not "Hello"
 * Hint: Set it first ("When I set the "Label" property to "Hello"").
 */
Then(/^the "([^"]*)" property should be "([^"]*)"$/, async function (label, value) {
  const page = await inEditor(this);
  const field = await propertyField(page, label);
  const read = async () => codeOf(field);
  if (!(await h.until(async () => h.same(await read(), value), h.WAIT.element))) {
    throw h.failure(page, `The "${label}" property of "${await selected(page)}" is "${await read()}", not "${value}".`, { hint: `Set it first ("When I set the "${label}" property to "${value}"").` });
  }
});

/**
 * The open page of the editor has a component of this name, or does not.
 *
 * Example #1: Then the page should have the component "NameInput"
 * Example #2: Then the page should not have the component "NameInput"
 * Example #3: And the page should have the component "GreetButton"
 * Example #4: And the page should not have the component "OldButton"
 * Example #5: Then the page should have the component "OrdersTable"
 *
 * Fails with: The page does not have the component "CalendarView"; it has
 * Hint: The name is the one the component's handle shows on the canvas.
 */
Then(/^the page should( not)? have the component "([^"]*)"$/, async function (not, name) {
  const page = await inEditor(this);
  const ok = await h.until(async () => (await canvasComponents(page)).includes(name) === !not, h.WAIT.element);
  if (!ok) throw h.failure(page, `The page ${not ? 'has' : 'does not have'} the component "${name}"; it has ${(await canvasComponents(page)).map((n) => `"${n}"`).join(', ') || 'none'}.`, { hint: 'The name is the one the component\'s handle shows on the canvas.' });
});

/**
 * The canvas of the editor shows this text (a component's label or text, bindings evaluated as the editor does).
 *
 * Example #1: Then the canvas should show "Say hello"
 * Example #2: Then the canvas should show "Customer name"
 * Example #3: And the canvas should show "Typed:"
 * Example #4: Then the canvas should not show "Say goodbye"
 * Example #5: And the canvas should not show "Label"
 *
 * Fails with: The canvas does not show "Say goodbye"
 * Hint: Set the property first; the canvas draws a change at once.
 */
Then(/^the canvas should( not)? show "([^"]*)"$/, async function (not, text) {
  const page = await inEditor(this);
  const target = page.locator('#real-canvas').getByText(text, { exact: false }).first();
  const ok = await h.until(async () => (await target.isVisible().catch(() => false)) === !not, h.WAIT.element);
  if (!ok) throw h.failure(page, `The canvas ${not ? 'shows' : 'does not show'} "${text}".`, { hint: 'Set the property first; the canvas draws a change at once.' });
});

/**
 * Delete a component of the open page by its name (its handle's delete button, then "Delete").
 *
 * Example #1: When I delete the component "NameInput"
 * Example #2: When we delete the component "GreetButton"
 * Example #3: And I delete the component "OrdersTable"
 * Example #4: Then I delete the component "button1"
 * Example #5: When delete the component "text1"
 *
 * Fails with: The page has no component "CalendarView"; it has
 * Hint: The name is the one the component's handle shows on the canvas.
 */
When(/^(I |we )*delete the component "([^"]*)"$/, async function (pronounCase, name) {
  const page = await inEditor(this);
  const box = page.locator(`#real-canvas [data-cy="draggable-widget-${name}"]`).first();
  if (!(await h.until(() => box.isVisible(), h.WAIT.element))) {
    throw h.failure(page, `The page has no component "${name}"; it has ${(await canvasComponents(page)).map((n) => `"${n}"`).join(', ') || 'none'}.`, { hint: 'The name is the one the component\'s handle shows on the canvas.' });
  }
  await closePanel(page);
  // A selected component shows its delete button already; another is selected first.
  if (!h.same(await selected(page), name)) await box.click();
  const remove = page.locator(`[data-cy="${name.toLowerCase()}-delete-component-button"]`).first();
  if (!(await h.until(() => remove.isVisible(), h.WAIT.element))) throw h.failure(page, `The handle of "${name}" has no delete button.`, { hint: 'A saved version is locked: create a draft version to change it.' });
  await remove.click({ force: true });
  const dialog = page.getByRole('dialog').filter({ hasText: `Delete "${name}"?` }).last();
  if (!(await h.until(() => dialog.isVisible(), h.WAIT.element))) throw h.failure(page, `The editor asked nothing before deleting "${name}".`, { hint: 'Press the component\'s delete button in a browser.' });
  const done = await h.clickAndAwait(page, dialog.getByRole('button', { name: 'Delete', exact: true }), (m, u) => m === 'DELETE' && SAVE(m, u));
  if (!done || done.status() >= 300) throw h.failure(page, `The editor did not delete "${name}"${done ? ` (${done.status()})` : ''}.`, { hint: 'A saved version is locked: create a draft version to change it.' });
  await h.until(async () => !(await canvasComponents(page)).includes(name), h.WAIT.element);
});

/**
 * Give the selected component an event handler that shows a message: the event (as the inspector names it, such as
 * "On click"), the message (text or a binding) and, optionally, its kind (Info, Success, Warning or Error).
 *
 * Example #1: When I make the "On click" event show the message "Hello {{components.NameInput.value}}"
 * Example #2: When I make the "On click" event show the success message "Saved"
 * Example #3: And we make the "On click" event show the warning message "Careful"
 * Example #4: When I make the "On click" event show the error message "Refused"
 * Example #5: When make the "On click" event show the info message "Hello"
 *
 * Fails with: The selected component has no "On change" event; it offers
 * Hint: The events are the ones "New event handler" offers for the component.
 */
When(/^(I |we )*make the "([^"]*)" event show the (?:(info|success|warning|error) )?message "([^"]*)"$/, async function (pronounCase, event, kind, message) {
  const page = await inEditor(this);
  if (!(await selected(page))) throw h.failure(page, 'No component is selected.', { hint: 'Select one first ("When I select the component "GreetButton"").' });
  const add = page.locator('[data-cy=add-event-handler]').first();
  if (!(await h.until(() => add.isVisible(), h.WAIT.element))) throw h.failure(page, 'The inspector offers no "New event handler".', { hint: 'Select a component that has events (a Button has "On click").' });
  await add.click();
  const option = page.locator('[data-cy^="event-trigger-option-"]').filter({ hasText: h.exactly(event) }).first();
  if (!(await h.until(() => option.isVisible(), h.WAIT.element))) {
    const offered = (await page.locator('[data-cy^="event-trigger-option-"]').allInnerTexts().catch(() => [])).map((o) => `"${h.fold(o)}"`).join(', ');
    await page.keyboard.press('Escape').catch(() => {});
    throw h.failure(page, `The selected component has no "${event}" event; it offers ${offered || 'none'}.`, { hint: 'The events are the ones "New event handler" offers for the component.' });
  }
  await Promise.all([
    page.waitForResponse((r) => EVENTS(r.request().method(), r.url()), { timeout: 5000 }).catch(() => null),
    option.click(),
  ]);
  const card = page.locator('[data-cy=popover-card]').first();
  if (!(await h.until(() => card.isVisible(), h.WAIT.element))) throw h.failure(page, 'The event handler did not open.', { hint: 'Press "New event handler" in a browser.' });
  // The new handler opens with its list of actions open: close the list (the handler stays open).
  if (await h.until(() => page.getByRole('option').first().isVisible(), 2000)) {
    await page.keyboard.press('Escape');
    await h.until(async () => !(await page.getByRole('option').first().isVisible().catch(() => false)), h.WAIT.element);
  }
  // A new handler's action is "Show Alert" already; choose it when it is not.
  const action = h.fold(await h.textOf(page.locator('[data-cy=action-selection]').first()));
  if (!h.holds(action, 'Show Alert')) {
    await page.locator('[data-cy=action-selection]').first().click();
    await page.getByRole('option').filter({ hasText: h.exactly('Show Alert') }).first().click();
  }
  const field = page.locator('[data-cy=alert-message-input-field]').first();
  await h.until(() => field.isVisible(), h.WAIT.element);
  // In a handler, an Escape closes the handler with the field's completions: the click on its label closes them.
  await fillCode(page, field, message, false);
  // Leaving the field (for a label of the handler) saves the message.
  const [saved] = await Promise.all([
    page.waitForResponse((r) => EVENTS(r.request().method(), r.url()), { timeout: h.WAIT.request }).catch(() => null),
    page.locator('[data-cy=event-name-label]').first().click(),
  ]);
  if (!saved) throw h.failure(page, 'The editor did not save the message of the handler.', { hint: 'Type the message in the handler\'s "Message" field and click outside it in a browser.' });
  if (kind) {
    const [typed] = await Promise.all([
      page.waitForResponse((r) => EVENTS(r.request().method(), r.url()), { timeout: h.WAIT.request }).catch(() => null),
      (async () => {
        await page.locator('[data-cy=alert-message-type]').first().click();
        await page.getByRole('option').filter({ hasText: h.exactly(kind) }).first().click();
      })(),
    ]);
    if (!typed) throw h.failure(page, `The editor did not save the "${kind}" kind of the message.`, { hint: 'Choose the alert type of the handler in a browser.' });
  }
  const shown = await codeOf(field);
  await page.keyboard.press('Escape').catch(() => {});
  await h.settle(page);
  if (!h.same(shown, message)) throw h.failure(page, `The handler's message is "${shown}", not "${message}".`, { hint: 'Type the message in the handler\'s "Message" field in a browser.' });
});

/** The pages of the app, by their names, from the pages panel. */
async function pageNames(page) {
  const panel = page.locator('[data-cy^="pages-name-"]').first();
  if (!(await panel.isVisible().catch(() => false))) {
    await page.locator('[data-cy=left-sidebar-pages-button]').click();
    await h.until(() => panel.isVisible(), h.WAIT.element);
  }
  return (await page.locator('[data-cy^="pages-name-"]').allInnerTexts().catch(() => [])).map(h.fold).filter(Boolean);
}

/**
 * Add a page to the app through the pages panel ("New page"), and give it a name.
 *
 * Example #1: When I add the page "Help" to the app
 * Example #2: When we add the page "About" to the app
 * Example #3: And I add the page "Settings" to the app
 * Example #4: Given I add the page "Orders" to the app
 * Example #5: When add the page "Help" to the app
 *
 * Fails with: The editor did not save the page "Help"
 * Hint: A saved version is locked: create a draft version to change it.
 */
When(/^(I |we )*add the page "([^"]*)" to the app$/, async function (pronounCase, name) {
  const page = await inEditor(this);
  await pageNames(page);
  const button = page.getByRole('button', { name: 'New page' });
  if (!(await h.until(() => button.isVisible(), h.WAIT.element))) throw h.failure(page, 'The pages panel offers no "New page".', { hint: 'Open the pages panel in a browser.' });
  const before = await pageNames(page);
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && /\/pages/.test(r.url()), { timeout: h.WAIT.request }).catch(() => null),
    button.click(),
  ]);
  const field = page.getByText('Page name', { exact: true }).locator('xpath=following::input[1]');
  if (!(await h.until(() => field.isVisible(), h.WAIT.element))) throw h.failure(page, 'The new page shows no "Page name".', { hint: 'Press "New page" in the pages panel in a browser.' });
  await field.fill(name);
  const [saved] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'PUT' && /\/pages/.test(r.url()), { timeout: h.WAIT.request }).catch(() => null),
    field.blur(),
  ]);
  const listed = await h.until(async () => (await pageNames(page)).some((n) => h.same(n, name)), h.WAIT.element);
  if (!saved || !listed) throw h.failure(page, `The editor did not save the page "${name}" (the app had ${before.map((n) => `"${n}"`).join(', ')}).`, { hint: 'A saved version is locked: create a draft version to change it.' });
  await h.settle(page);
});

/**
 * The pages panel of the editor lists this page, or does not.
 *
 * Example #1: Then the app should have the page "Help"
 * Example #2: Then the app should not have the page "Help"
 * Example #3: And the app should have the page "Home"
 * Example #4: Then the app should have the page "About"
 * Example #5: And the app should not have the page "Settings"
 *
 * Fails with: The app does not have the page "Settings"; it has
 * Hint: Add it first ("When I add the page "Settings" to the app").
 */
Then(/^the app should( not)? have the page "([^"]*)"$/, async function (not, name) {
  const page = await inEditor(this);
  const ok = await h.until(async () => (await pageNames(page)).some((n) => h.same(n, name)) === !not, h.WAIT.element);
  if (!ok) throw h.failure(page, `The app ${not ? 'has' : 'does not have'} the page "${name}"; it has ${(await pageNames(page)).map((n) => `"${n}"`).join(', ')}.`, { hint: `Add it first ("When I add the page "${name}" to the app").` });
});

/** Open the version menu of the editor (the version and environment at the top). */
async function versionMenu(page) {
  const button = page.locator('[data-cy=version-switcher-button]').first();
  await button.click();
  await h.until(() => page.locator('[data-cy$="-version-name"]').first().isVisible(), h.WAIT.element);
}

/**
 * Save the draft version of the app under a name ("Save version" in the version menu): a saved version is locked, and
 * may be released.
 *
 * Example #1: When I save the version "v1"
 * Example #2: When we save the version "v2"
 * Example #3: And I save the version "v1"
 * Example #4: Then I save the version "release-1"
 * Example #5: When save the version "v1"
 *
 * Fails with: The version menu offers no "Save version" for "v1"
 * Hint: Only a draft can be saved; a new app's first version is the draft "v1".
 */
When(/^(I |we )*save the version "([^"]*)"$/, async function (pronounCase, name) {
  const page = await inEditor(this);
  await versionMenu(page);
  const save = page.locator('[data-cy$="-save-version-button"]').first();
  if (!(await h.until(() => save.isVisible(), h.WAIT.element))) {
    await page.keyboard.press('Escape').catch(() => {});
    throw h.failure(page, `The version menu offers no "Save version" for "${name}".`, { hint: 'Only a draft can be saved; a new app\'s first version is the draft "v1".' });
  }
  await save.click();
  const field = page.locator('[data-cy=version-name-input-field]').first();
  if (!(await h.until(() => field.isVisible(), h.WAIT.element))) throw h.failure(page, 'The "Save version" dialog did not open.', { hint: 'Press "Save version" in the version menu in a browser.' });
  await field.fill(name);
  const done = await h.clickAndAwait(page, page.locator('[data-cy=create-version-save-button]').first(), (m, u) => m === 'PUT' && /\/api\/v2\/apps\/[^/]+\/versions\/[^/]+$/.test(u));
  if (!done || done.status() >= 300) {
    const said = h.fold(await h.textOf(page.locator('[data-cy=version-name-helper-text]').first()));
    throw h.failure(page, `The editor did not save the version "${name}"${done ? ` (${done.status()})` : ''}${said ? `: ${said}` : ''}.`, { hint: 'A version name has no spaces or special characters and is at most 25 characters.' });
  }
  await h.until(async () => h.holds(await page.locator('[data-cy=version-switcher-button]').first().innerText(), name), h.WAIT.element);
});

/**
 * Release a saved version of the app ("Release" in the version menu, then "Yes"): the released app shows it.
 *
 * Example #1: When I release the version "v1"
 * Example #2: When we release the version "v2"
 * Example #3: And I release the version "v1"
 * Example #4: Then I release the version "release-1"
 * Example #5: When release the version "v1"
 *
 * Fails with: The version menu offers no "Release"
 * Hint: Save the version first ("When I save the version "v1""); only a saved version can be released.
 */
When(/^(I |we )*release the version "([^"]*)"$/, async function (pronounCase, name) {
  const page = await inEditor(this);
  await versionMenu(page);
  const release = page.locator('[data-cy=release-version-button]').first();
  if (!(await h.until(() => release.isVisible(), h.WAIT.element))) {
    await page.keyboard.press('Escape').catch(() => {});
    throw h.failure(page, 'The version menu offers no "Release".', { hint: 'Save the version first ("When I save the version "v1""); only a saved version can be released.' });
  }
  await release.click();
  const dialog = page.getByRole('dialog').filter({ hasText: `Release ${name}` }).last();
  if (!(await h.until(() => dialog.isVisible(), h.WAIT.element))) throw h.failure(page, `The site did not ask to release "${name}".`, { hint: 'The version to release is the one the editor shows; open it first.' });
  const done = await h.clickAndAwait(page, dialog.getByRole('button', { name: 'Yes', exact: true }), (m, u) => m === 'PUT' && /\/api\/apps\/[^/]+\/release$/.test(u));
  if (!done || done.status() >= 300) throw h.failure(page, `The site did not release "${name}"${done ? ` (${done.status()})` : ''}.`, { hint: 'Read the message the editor shows.' });
});

/**
 * The version menu marks this version as the released one.
 *
 * Example #1: Then the version "v1" should be released
 * Example #2: Then the version "v2" should be released
 * Example #3: And the version "v1" should be released
 * Example #4: Then the version "release-1" should be released
 * Example #5: And the version "v1" should be released
 *
 * Fails with: The version "v1" is not the released one
 * Hint: Release it first ("When I release the version "v1"").
 */
Then(/^the version "([^"]*)" should be released$/, async function (name) {
  const page = await inEditor(this);
  // The editor learns of the release from the site: read the app's released version from its API.
  const appId = (page.url().match(/\/apps\/([^/?#]+)/) || [])[1] || '';
  const read = async () => {
    const r = await page.context().request.get(h.url(this, `/api/apps/${appId}`), { failOnStatusCode: false, headers: { 'Tj-Workspace-Id': ((await h.session(this)) || {}).current_organization_id || '' } }).catch(() => null);
    const app = r && r.status() === 200 ? await r.json().catch(() => ({})) : {};
    // current_version_id is the released version; the app names the version the editor has open.
    if (!app.current_version_id) return '';
    const open = app.editing_version || {};
    return open.id === app.current_version_id ? open.name : 'another version';
  };
  const ok = await h.until(async () => h.same(await read(), name), h.WAIT.element);
  if (!ok) {
    const now = await read();
    throw h.failure(page, `The version "${name}" is not the released one${now ? `; "${now}" is` : '; no version is released'}.`, { hint: `Release it first ("When I release the version "${name}"").` });
  }
});

/**
 * Leave the editor for the released app, in this tab (/applications/<the app's address>).
 *
 * Example #1: When I open the released app
 * Example #2: When we open the released app
 * Example #3: And I open the released app
 * Example #4: Then I open the released app
 * Example #5: When open the released app
 *
 * Fails with: The app did not draw its page.
 * Hint: Release a version first ("When I release the version "v1"").
 */
When(/^(I |we )*open the released app$/, async function (pronounCase) {
  const page = await inEditor(this);
  const slug = (page.url().match(/\/apps\/([^/?#]+)/) || [])[1];
  await h.go(page, h.url(this, `/applications/${slug}`));
  await h.appReady(page);
});
