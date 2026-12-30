import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  launchBrowser,
  newAppPage,
  startServer,
  openSettings,
  closeSettings,
  rowByLabel,
  readStorage,
  MOCK_WEATHER,
  MOCK_GEOCODING
} from './helpers.mjs';

let server;
let browser;

before(async () => {
  server = await startServer();
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function enableWidget(page, label) {
  await openSettings(page, 'widgets');
  const row = rowByLabel(page, label);
  const checkbox = row.locator('input[type="checkbox"]');
  if (!(await checkbox.isChecked())) await checkbox.check();
  await page.waitForTimeout(120);
  await closeSettings(page);
  await page.waitForTimeout(100);
}

test('disabled widgets do not mount and local widgets persist separate from config', async () => {
  const { context, page, externalRequests, errors } = await newAppPage(browser, server);
  try {
    assert.equal(await page.locator('calendar-widget, notes-widget, todo-widget, weather-widget').count(), 0);
    await enableWidget(page, 'Quick notes');
    assert.equal(await page.locator('notes-widget').count(), 1);
    const textarea = page.locator('notes-widget textarea');
    await textarea.fill('Local only note — merhaba');
    await textarea.blur();
    await page.waitForTimeout(250);
    const storage = await readStorage(page);
    assert.equal(storage.local.notes.text, 'Local only note — merhaba');
    assert.equal(JSON.stringify(storage.config).includes('Local only note'), false);

    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    assert.equal(await page.locator('notes-widget textarea').inputValue(), 'Local only note — merhaba');
    assert.deepEqual(externalRequests, []);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('todo widget supports add, complete, edit, reorder, remove and persistence', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await enableWidget(page, 'Tasks');
    const addInput = page.locator('todo-widget input[type="text"]').first();
    const addBtn = page.locator('todo-widget button[type="submit"]');
    for (const text of ['Alpha', 'Beta', 'Gamma']) {
      await addInput.fill(text);
      await addBtn.click();
      await page.waitForTimeout(70);
    }
    let items = locatorTodos(page);
    assert.equal(await items.count(), 3);
    assert.match(await items.nth(0).textContent(), /Alpha/);

    // Complete Alpha
    await items.nth(0).locator('input[type="checkbox"]').check();
    await page.waitForTimeout(80);
    let local = (await readStorage(page)).local;
    assert.equal(local.todos[0].done, true);
    assert.equal(await items.nth(0).evaluate((el) => el.classList.contains('done')), true);

    // Edit Beta
    await items.nth(1).locator('button[aria-label^="Edit task"]').click();
    const editInput = items.nth(1).locator('input.edit-input');
    await editInput.fill('Beta edited');
    await page.locator('todo-widget button', { hasText: 'Save' }).click();
    await page.waitForTimeout(80);
    local = (await readStorage(page)).local;
    assert.equal(local.todos[1].text, 'Beta edited');

    // Reorder Gamma up
    await items.nth(2).locator('button[aria-label^="Move up"]').click();
    await page.waitForTimeout(80);
    local = (await readStorage(page)).local;
    assert.deepEqual(
      local.todos.map((t) => t.text),
      ['Alpha', 'Gamma', 'Beta edited']
    );

    // Delete Alpha
    await items.nth(0).locator('button[aria-label^="Delete task"]').click();
    await page.waitForTimeout(80);
    local = (await readStorage(page)).local;
    assert.equal(local.todos.length, 2);
    assert.equal(
      local.todos.some((t) => t.text === 'Alpha'),
      false
    );

    // Reject empty task
    await addInput.fill('   ');
    await addBtn.click();
    await page.waitForTimeout(60);
    assert.match(await page.locator('todo-widget .error').textContent(), /Task text/);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    assert.equal(await locatorTodos(page).count(), 2);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

function locatorTodos(page) {
  return page.locator('todo-widget li.todo');
}

test('calendar, year progress, week number, reading list and sunrise widgets work locally', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await enableWidget(page, 'Calendar');
    await enableWidget(page, 'Year progress');
    await enableWidget(page, 'Week number');
    await enableWidget(page, 'Reading list');
    await enableWidget(page, 'Sunrise & sunset');
    assert.equal(await page.locator('calendar-widget').count(), 1);
    assert.equal(await page.locator('year-progress-widget').count(), 1);
    assert.equal(await page.locator('week-number-widget').count(), 1);
    assert.equal(await page.locator('reading-list-widget').count(), 1);
    assert.equal(await page.locator('sunrise-widget').count(), 1);

    // Calendar navigation
    const title = page.locator('calendar-widget .cal-title');
    const initial = await title.textContent();
    await page.locator('calendar-widget button[aria-label="Next month"]').click();
    await page.waitForTimeout(40);
    const nextTitle = await title.textContent();
    assert.notEqual(initial, nextTitle);
    await page.locator('calendar-widget button', { hasText: 'Today' }).click();
    await page.waitForTimeout(40);
    assert.equal(await title.textContent(), initial);
    assert.equal(await page.locator('calendar-widget td.today').count(), 1);
    assert.equal(await page.locator('calendar-widget td.today').getAttribute('aria-current'), 'date');

    // Year progress
    const valueNow = await page.locator('year-progress-widget .bar').getAttribute('aria-valuenow');
    assert.ok(Number(valueNow) >= 0 && Number(valueNow) <= 100);
    assert.match(await page.locator('year-progress-widget .card').textContent(), /% complete/);
    assert.match(await page.locator('week-number-widget .card').textContent(), /Week \d+/);

    // Reading list add/invalid/remove
    const titleInput = page.locator('reading-list-widget input[placeholder="Title"]');
    const urlInput = page.locator('reading-list-widget input[placeholder="https://…"]');
    await titleInput.fill('Bad');
    await urlInput.fill('javascript:alert(1)');
    await page.locator('reading-list-widget button[type="submit"]').click();
    await page.waitForTimeout(60);
    assert.match(await page.locator('reading-list-widget .error').textContent(), /URL/);
    await titleInput.fill('Example');
    await urlInput.fill('https://example.com/read');
    await page.locator('reading-list-widget button[type="submit"]').click();
    await page.waitForTimeout(80);
    assert.equal(await page.locator('reading-list-widget li.item').count(), 1);
    assert.equal(await page.locator('reading-list-widget li.item a').getAttribute('href'), 'https://example.com/read');
    assert.equal(await page.locator('reading-list-widget li.item a').getAttribute('rel'), 'noopener noreferrer');
    await page.locator('reading-list-widget li.item button').click();
    await page.waitForTimeout(80);
    assert.equal(await page.locator('reading-list-widget li.item').count(), 0);

    // Sunrise requires coordinates
    assert.match(await page.locator('sunrise-widget .card').textContent(), /latitude and longitude/i);
    await openSettings(page, 'widgets');
    await page.locator('settings-panel input[aria-label="Latitude"]').fill('52.52');
    await page.locator('settings-panel input[aria-label="Longitude"]').fill('13.405');
    await page.locator('settings-panel input[aria-label="Longitude"]').blur();
    await page.waitForTimeout(150);
    await closeSettings(page);
    await page.waitForTimeout(120);
    assert.match(await page.locator('sunrise-widget .card').textContent(), /Sunrise/);
    assert.match(await page.locator('sunrise-widget .card').textContent(), /\d{2}:\d{2}/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('countdown, pomodoro, stopwatch and timer use timestamp-based state and controls', async () => {
  const { context, page, errors } = await newAppPage(browser, server);
  try {
    await enableWidget(page, 'Countdowns');
    await enableWidget(page, 'Pomodoro');
    await enableWidget(page, 'Stopwatch');
    await enableWidget(page, 'Timer');

    // Countdown add/delete
    const future = new Date(Date.now() + 2 * 86400000 + 3600000);
    const localTarget = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}T${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
    await page.locator('countdown-widget input[type="text"]').fill('Release');
    await page.locator('countdown-widget input[type="datetime-local"]').fill(localTarget);
    await page.locator('countdown-widget button[type="submit"]').click();
    await page.waitForTimeout(120);
    assert.match(await page.locator('countdown-widget li.item').textContent(), /Release/);
    assert.match(await page.locator('countdown-widget .remaining').textContent(), /\d/);
    assert.ok((await readStorage(page)).local.countdowns.length === 1);
    await page.locator('countdown-widget li.item button').click();
    await page.waitForTimeout(100);
    assert.equal(await page.locator('countdown-widget li.item').count(), 0);

    // Pomodoro start/pause/reset
    const pomo = page.locator('pomodoro-widget');
    assert.match(await pomo.locator('.time').textContent(), /25:00/);
    await pomo.locator('button', { hasText: 'Start' }).click();
    await page.waitForTimeout(1200);
    await pomo.locator('button', { hasText: 'Pause' }).click();
    await page.waitForTimeout(80);
    const paused = await pomo.locator('.time').textContent();
    assert.notEqual(paused, '25:00');
    await pomo.locator('button', { hasText: 'Reset' }).click();
    await page.waitForTimeout(80);
    assert.equal(await pomo.locator('.time').textContent(), '25:00');

    // Stopwatch start/lap/pause/reset
    const sw = page.locator('stopwatch-widget');
    await sw.locator('button', { hasText: 'Start' }).click();
    await page.waitForTimeout(350);
    await sw.locator('button', { hasText: 'Lap' }).click();
    await page.waitForTimeout(80);
    assert.equal(await sw.locator('ol.laps li').count(), 1);
    await sw.locator('button', { hasText: 'Pause' }).click();
    await page.waitForTimeout(60);
    assert.notEqual(await sw.locator('.time').textContent(), '00:00.0');
    await sw.locator('button', { hasText: 'Reset' }).click();
    await page.waitForTimeout(60);
    assert.equal(await sw.locator('.time').textContent(), '00:00.0');

    // Timer 2 seconds
    const timer = page.locator('timer-widget');
    const minInput = timer.locator('input[aria-label="Minutes"]');
    const secInput = timer.locator('input[aria-label="Seconds"]');
    await minInput.fill('0');
    await secInput.fill('2');
    await secInput.blur();
    await page.waitForTimeout(80);
    assert.match(await timer.locator('.time').textContent(), /00:02/);
    await timer.locator('button', { hasText: 'Start' }).click();
    await page.waitForTimeout(2400);
    assert.match(await timer.locator('.time').textContent(), /Time is up/);
    await timer.locator('button', { hasText: 'Reset' }).click();
    await page.waitForTimeout(80);
    assert.match(await timer.locator('.time').textContent(), /00:02/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('weather is opt-in, cached, deduplicated across reloads, cancellable and fails gracefully', async () => {
  let wttrRequests = [];
  let failWeather = false;
  let releaseResponse = null;
  const { context, page, externalRequests, errors } = await newAppPage(browser, server, {
    route: async (p) => {
      await p.route('https://wttr.in/**', async (route) => {
        wttrRequests.push(route.request().url());
        if (failWeather) return route.abort('failed');
        if (releaseResponse) await releaseResponse;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_WEATHER) });
      });
    }
  });
  try {
    // Disabled by default: no weather widget and no request
    assert.equal(await page.locator('weather-widget').count(), 0);
    assert.deepEqual(wttrRequests, []);
    assert.deepEqual(externalRequests, []);

    // Enable weather through settings disclosure toggle
    await openSettings(page, 'widgets');
    assert.match(await rowByLabel(page, 'Weather').textContent(), /wttr\.in/);
    await rowByLabel(page, 'Weather').locator('input[type="checkbox"]').check();
    await page.waitForTimeout(250);
    await closeSettings(page);
    await page.waitForTimeout(300);
    assert.equal(wttrRequests.length, 1);
    assert.ok(wttrRequests[0].startsWith('https://wttr.in/'));
    assert.equal(wttrRequests[0].includes('format=j1'), true);
    const weather = page.locator('weather-widget .weather');
    assert.equal(await weather.count(), 1);
    assert.match(await weather.textContent(), /12°C/);
    assert.match(await weather.textContent(), /Berlin, Germany/);
    assert.match(await weather.textContent(), /65%/);
    assert.match(await weather.textContent(), /11 km\/h/);
    assert.match(await weather.textContent(), /UV 3/);
    assert.equal(await page.locator('weather-widget details.forecast summary').count(), 1);

    // Reload uses local cache: no new network request
    const beforeReload = wttrRequests.length;
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page.waitForTimeout(300);
    assert.equal(wttrRequests.length, beforeReload);
    assert.match(await page.locator('weather-widget .weather').textContent(), /12°C/);

    // Fahrenheit change fetches separately
    await openSettings(page, 'widgets');
    await rowByLabel(page, 'Temperature unit').locator('select').selectOption('fahrenheit');
    await page.waitForTimeout(250);
    await closeSettings(page);
    await page.waitForTimeout(200);
    assert.match(await page.locator('weather-widget .weather').textContent(), /54°F/);
    // Location change
    await openSettings(page, 'widgets');
    const loc = page.locator('settings-panel input[aria-label="Location"]');
    await loc.fill('Paris');
    await loc.blur();
    await page.waitForTimeout(250);
    await closeSettings(page);
    await page.waitForTimeout(250);
    assert.ok(wttrRequests.some((u) => u.includes('Paris')));

    // Disable weather -> widget removed, no further requests
    await openSettings(page, 'widgets');
    await rowByLabel(page, 'Weather').locator('input[type="checkbox"]').uncheck();
    await page.waitForTimeout(150);
    await closeSettings(page);
    await page.waitForTimeout(150);
    assert.equal(await page.locator('weather-widget').count(), 0);
    const afterDisable = wttrRequests.length;
    await page.waitForTimeout(400);
    assert.equal(wttrRequests.length, afterDisable);

    // Privacy gate: widget enabled but privacy weather disabled => no request and notice
    await page.evaluate(() => {
      const key = 'betterStart:local:v2.config';
      const config = JSON.parse(localStorage.getItem(key));
      config.privacy.weather = false;
      config.widgets.weather.enabled = true;
      config.widgets.weather.units = 'celsius';
      localStorage.setItem(key, JSON.stringify(config));
    });
    const requestsBeforeGate = wttrRequests.length;
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page.waitForTimeout(250);
    assert.equal(wttrRequests.length, requestsBeforeGate);
    assert.match(await page.locator('weather-widget .weather').textContent(), /disabled in privacy settings/i);

    // Network failure shows error with retry and doesn't break startup
    await page.evaluate(() => {
      const key = 'betterStart:local:v2.config';
      const config = JSON.parse(localStorage.getItem(key));
      config.privacy.weather = true;
      config.widgets.weather.location = '';
      config.widgets.weather.units = 'celsius';
      localStorage.setItem(key, JSON.stringify(config));
      localStorage.removeItem('betterStart:local:v2.local');
    });
    failWeather = true;
    const page2 = await context.newPage();
    const page2Errors = [];
    page2.on('pageerror', (e) => page2Errors.push(e.message));
    await page2.route('https://wttr.in/**', (route) => {
      wttrRequests.push(route.request().url());
      return route.abort('failed');
    });
    await page2.goto(server.url);
    await page2.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page2.waitForTimeout(350);
    assert.match(await page2.locator('weather-widget .weather').textContent(), /Weather unavailable/);
    assert.equal(await page2.locator('weather-widget button', { hasText: 'Retry' }).count(), 1);
    // Retry after failure recovers
    failWeather = false;
    await page2.unroute('https://wttr.in/**');
    await page2.route('https://wttr.in/**', (route) => {
      wttrRequests.push(route.request().url());
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_WEATHER) });
    });
    await page2.locator('weather-widget button', { hasText: 'Retry' }).click();
    await page2.waitForTimeout(300);
    assert.match(await page2.locator('weather-widget .weather').textContent(), /12°C/);
    await page2.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(page2Errors, []);
  } finally {
    await context.close();
  }
});

test('geocoding autocomplete stays off until explicitly enabled and makes no hidden requests', async () => {
  let geocodeRequests = [];
  const { context, page, errors } = await newAppPage(browser, server, {
    route: async (p) => {
      await p.route('https://geocoding-api.open-meteo.com/**', (route) => {
        geocodeRequests.push(route.request().url());
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_GEOCODING) });
      });
    }
  });
  try {
    await openSettings(page, 'widgets');
    const locationInput = page.locator('settings-panel input[aria-label="Location"]');
    await locationInput.fill('Ber');
    await page.waitForTimeout(500);
    assert.equal(geocodeRequests.length, 0);
    assert.equal(await page.locator('settings-panel [role="listbox"] button').count(), 0);

    // Enable geocoding -> request only after typing
    await rowByLabel(page, 'Location autocomplete').locator('input[type="checkbox"]').check();
    await page.waitForTimeout(200);
    const locationInput2 = page.locator('settings-panel input[aria-label="Location"]');
    await locationInput2.fill('');
    await locationInput2.type('Ber', { delay: 20 });
    await page.waitForTimeout(650);
    assert.equal(geocodeRequests.length, 1);
    assert.ok(geocodeRequests[0].includes('name=Ber'));
    const suggestions = page.locator('settings-panel [role="listbox"] button');
    assert.equal(await suggestions.count(), 1);
    assert.match(await suggestions.first().textContent(), /Berlin, Berlin, Germany/);
    await suggestions.first().click();
    await page.waitForTimeout(150);
    assert.equal(await locationInput2.inputValue(), 'Berlin, Berlin, Germany');
    assert.equal((await readStorage(page)).config.widgets.weather.location, 'Berlin, Berlin, Germany');
    // Disabling geocoding stops requests
    await rowByLabel(page, 'Location autocomplete').locator('input[type="checkbox"]').uncheck();
    await page.waitForTimeout(150);
    const locationInput3 = page.locator('settings-panel input[aria-label="Location"]');
    await locationInput3.fill('Paris');
    await page.waitForTimeout(500);
    assert.equal(geocodeRequests.length, 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
