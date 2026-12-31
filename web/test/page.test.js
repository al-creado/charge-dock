const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const PAGE_URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
let browser;
test.before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }); });
test.after(async () => { await browser.close(); });

// Opens the page in a fresh context; collects errors and any non-file network requests.
const WEATHER_HOSTS = ['api.open-meteo.com', 'geocoding-api.open-meteo.com', 'get.geojs.io'];
async function open({ greet = false, width = 915, height = 412, time, settings, rawStorage, init, net, touch = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: 'dark', hasTouch: touch });
  const page = await context.newPage();
  page.setDefaultTimeout(2000);
  const problems = [], external = [], weatherRequests = [];
  const network = { ...(net || {}) };   // ip / forecast / geocode answers; leave one out (or the whole thing) to simulate no connection
  await context.route(u => WEATHER_HOSTS.includes(new URL(u).hostname), route => {
    const url = route.request().url(), host = new URL(url).hostname;
    weatherRequests.push(url);
    const answer = host === 'get.geojs.io' ? network.ip : host === 'geocoding-api.open-meteo.com' ? network.geocode : network.forecast;
    return answer ? route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(answer) }) : route.abort('internetdisconnected');
  });
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/net::ERR|Failed to load resource/.test(m.text())) problems.push(m.text()); });
  page.on('request', r => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:') && !WEATHER_HOSTS.includes(new URL(u).hostname)) external.push(u); });
  if (settings !== undefined || rawStorage !== undefined) {
    const value = rawStorage !== undefined ? rawStorage : JSON.stringify(settings);
    await context.addInitScript(v => { try { localStorage.setItem('charge-dock-settings', v); } catch (e) {} }, value);
  }
  if (init) await context.addInitScript(init);
  if (time) await page.clock.install({ time });
  await page.goto(PAGE_URL);
  // Freeze the pretend clock: otherwise it also runs in real time between steps, and a slow CI machine misses short moments.
  if (time) await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
  await page.waitForLoadState('load');
  if (!greet) await page.evaluate(() => { greeted = true; });      // most tests are not about the animation that plays when the dock opens
  return { page, context, problems, external, weatherRequests, network };
}

test('loads offline with local fonts', async () => {
  const { page, context, problems, external } = await open();
  const doto = await page.evaluate(() => document.fonts.load('700 20px Doto').then(f => f.length));
  const mono = await page.evaluate(() => document.fonts.load('400 14px "Space Mono"').then(f => f.length));
  assert.deepEqual(external, []);
  assert.deepEqual(problems, []);
  assert.ok(doto > 0, 'Doto loaded from local file');
  assert.ok(mono > 0, 'Space Mono loaded from local file');
  await context.close();
});

test('renders battery from setBattery', async () => {
  const { page, context } = await open();
  const read = () => page.evaluate(() => ({
    pct: document.getElementById('pct').textContent,
    big: document.getElementById('battBig').textContent,
    sub: document.getElementById('battSub').textContent,
  }));
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  assert.deepEqual(await read(), { pct: '82%', big: 'Charging', sub: 'Full in about 38 min' });
  await page.evaluate(() => window.setBattery(-1, true, -1));
  const unknown = await read();
  assert.equal(unknown.pct, '--%');
  assert.equal(unknown.sub, 'Level unknown');
  await context.close();
});

for (const [w, h] of [[915, 412], [412, 915], [800, 360], [360, 800]]) {
  test(`fits ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h });
    await page.evaluate(() => document.fonts.ready);
    const r = await page.evaluate(() => {
      const t = document.querySelector('.time').getBoundingClientRect();
      const c = document.querySelector('.tile.clock').getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, iw: innerWidth, t, c };
    });
    assert.ok(r.sw <= r.iw, `no horizontal overflow (${r.sw} > ${r.iw})`);
    assert.ok(r.t.left >= r.c.left && r.t.right <= r.c.right, 'clock digits inside the clock tile');
    await context.close();
  });
}

test('auto-dim follows the clock', async () => {
  let o = await open({ time: new Date(2026, 10, 17, 23, 15) });
  assert.equal(await o.page.evaluate(() => document.getElementById('dock').classList.contains('dim')), true);
  await o.page.click('#settingsBtn');
  await o.page.click('#setAuto');
  await o.page.click('#settingsClose');
  assert.equal(await o.page.evaluate(() => document.getElementById('dock').classList.contains('dim')), false);
  await o.context.close();
  o = await open({ time: new Date(2026, 10, 17, 12, 15) });
  assert.equal(await o.page.evaluate(() => document.getElementById('dock').classList.contains('dim')), false);
  await o.context.close();
});

test('night mode toggles from the clock tile', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15) });
  const red = () => page.evaluate(() => document.body.classList.contains('red'));
  const pressed = () => page.getAttribute('#redBtn', 'aria-pressed');
  assert.equal(await red(), false);
  await page.click('.tile.clock');
  assert.equal(await red(), true);
  assert.equal(await pressed(), 'true');
  await page.click('.tile.clock');
  assert.equal(await red(), false);
  assert.equal(await pressed(), 'false');
  await context.close();
});

test('page one has Battery and Next alarm, page two Battery details, page three This week', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15) });
  const labels = async () => page.evaluate(() => [...document.querySelectorAll('.tiles .page:not([hidden]) .tile:not([hidden]) .label')].map(l => l.textContent.trim().replace(/ · sample$/, '')));
  assert.deepEqual(await labels(), ['Battery', 'Next alarm']);
  assert.equal(await page.isVisible('#week'), false);
  await page.click('.dots [data-page="1"]');
  assert.deepEqual(await labels(), ['Battery details']);
  assert.equal(await page.isVisible('#battBig'), false);
  await page.click('.dots [data-page="2"]');
  assert.deepEqual(await labels(), ['This week']);
  assert.equal(await page.isVisible('#week'), true);
  assert.equal(await page.locator('#week > div').count(), 7);
  assert.equal(await page.locator('#week .today').count(), 1);
  await context.close();
});

test('dots mark the current page', async () => {
  const { page, context } = await open();
  const current = () => page.evaluate(() =>
    [...document.querySelectorAll('.dots button')].map(b => b.getAttribute('aria-current')));
  assert.deepEqual(await current(), ['true', 'false', 'false']);
  await page.click('.dots [data-page="1"]');
  assert.deepEqual(await current(), ['false', 'true', 'false']);
  await page.click('.dots [data-page="2"]');
  assert.deepEqual(await current(), ['false', 'false', 'true']);
  await context.close();
});

test('arrow keys and swiping change pages', async () => {
  const { page, context } = await open();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.isVisible('#detailsTile'), true);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.isVisible('#week'), true);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.isVisible('#week'), true, 'stops at the last page');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  assert.equal(await page.isVisible('#battTile'), true);
  const box = await page.locator('#tiles').boundingBox();
  const y = box.y + box.height / 2;
  const swipe = async (from, to) => { await page.mouse.move(from, y); await page.mouse.down(); await page.mouse.move(to, y, { steps: 5 }); await page.mouse.up(); };
  await swipe(box.x + box.width - 20, box.x + 20);
  assert.equal(await page.isVisible('#detailsTile'), true, 'swipe left shows page 2');
  await swipe(box.x + box.width - 20, box.x + 20);
  assert.equal(await page.isVisible('#week'), true, 'swipe left again shows page 3');
  await swipe(box.x + 20, box.x + box.width - 20);
  await swipe(box.x + 20, box.x + box.width - 20);
  assert.equal(await page.isVisible('#battTile'), true, 'swipe right twice is back on page 1');
  await context.close();
});

for (const [w, h] of [[915, 412], [412, 915]]) {
  test(`week page fits ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h });
    await page.click('.dots [data-page="2"]');
    await page.evaluate(() => document.fonts.ready);
    const r = await page.evaluate(() => {
      const wk = document.getElementById('week');
      const tile = wk.closest('.tile').getBoundingClientRect();
      const box = wk.getBoundingClientRect();
      return { overflow: wk.scrollWidth > wk.clientWidth, inside: box.left >= tile.left && box.right <= tile.right && box.top >= tile.top && box.bottom <= tile.bottom };
    });
    assert.equal(r.overflow, false, 'week strip does not overflow sideways');
    assert.equal(r.inside, true, 'week strip stays inside its tile');
    await context.close();
  });
}

test('no status bar at the top', async () => {
  const { page, context } = await open();
  assert.equal(await page.locator('.status').count(), 0);
  assert.equal(await page.evaluate(() => document.body.textContent.includes('Bedroom')), false);
  assert.equal(await page.evaluate(() => !!document.getElementById('chg')), false);
  await context.close();
});

for (const font of ['dot', 'mono', 'sans']) {
  for (const [w, h] of [[915, 412], [412, 915], [360, 800]]) {
    test(`clock fits with ${font} font, 12-hour, ${w}x${h}`, async () => {
      const { page, context } = await open({ width: w, height: h, time: new Date(2026, 10, 17, 12, 55), settings: { font, hour12: true } });
      await page.evaluate(() => document.fonts.ready);
      const r = await page.evaluate(() => {
        const t = document.querySelector('.time').getBoundingClientRect();
        const c = document.querySelector('.tile.clock').getBoundingClientRect();
        return { sw: document.documentElement.scrollWidth, iw: innerWidth, inside: t.left >= c.left && t.right <= c.right };
      });
      assert.ok(r.sw <= r.iw, 'no horizontal overflow');
      assert.equal(r.inside, true, 'clock inside its tile');
      await context.close();
    });
  }
}

test('settings opens and closes', async () => {
  const { page, context } = await open();
  assert.equal(await page.isVisible('#settings'), false);
  await page.click('#settingsBtn');
  assert.equal(await page.isVisible('#settings'), true);
  await page.click('#settingsClose');
  assert.equal(await page.isVisible('#settings'), false);
  await page.click('#settingsBtn');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#settings'), false);
  await context.close();
});

test('settings fit on small landscape screens', async () => {
  for (const [w, h] of [[915, 412], [800, 360]]) {
    const { page, context } = await open({ width: w, height: h });
    await page.click('#settingsBtn');
    const box = await page.locator('#settingsClose').boundingBox();
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= h, `close button on screen at ${w}x${h}`);
    await page.locator('#resetSettings').scrollIntoViewIfNeeded();
    assert.equal(await page.isVisible('#resetSettings'), true);
    await context.close();
  }
});

test('font setting changes the clock font and survives a reload', async () => {
  const { page, context } = await open();
  const family = () => page.evaluate(() => getComputedStyle(document.querySelector('.time')).fontFamily);
  assert.match(await family(), /Doto/);
  await page.click('#settingsBtn');
  await page.click('[data-font="mono"]');
  assert.match(await family(), /Space Mono/);
  await page.click('[data-font="sans"]');
  assert.doesNotMatch(await family(), /Doto|Space Mono/);
  await page.reload();
  assert.doesNotMatch(await family(), /Doto|Space Mono/);
  await context.close();
});

test('accent colour setting', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  await page.click('[data-accent="#4aa3ff"]');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent').trim()), '#4aa3ff');
  await context.close();
});

test('12-hour clock setting', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 13, 5) });
  assert.match(await page.textContent('#time'), /^13:05$/);
  await page.click('#settingsBtn');
  await page.click('[data-hour12="true"]');
  assert.match(await page.textContent('#time'), /^1:05\s*PM$/);
  await context.close();
});

test('week can start on Sunday', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 0) });
  await page.click('#settingsBtn');
  await page.click('[data-weekstart="0"]');
  await page.click('#settingsClose');
  await page.click('.dots [data-page="2"]');
  assert.equal(await page.textContent('#week > div:first-child span'), 'S');
  assert.equal(await page.textContent('#week > div:first-child b'), '15');
  await context.close();
});

test('dim hours and level are adjustable', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 22, 30) });
  const dim = () => page.evaluate(() => document.getElementById('dock').classList.contains('dim'));
  assert.equal(await dim(), true);
  await page.click('#settingsBtn');
  await page.click('#startPlus');
  assert.equal(await page.textContent('#startValue'), '23:00');
  await page.click('#settingsClose');
  assert.equal(await dim(), false, 'dimming now starts at 23:00');
  await page.click('#settingsBtn');
  await page.click('#levelPlus');
  assert.equal(await page.textContent('#levelValue'), '40%');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--dim-opacity').trim()), '0.4');
  await context.close();
});

test('reset restores the defaults', async () => {
  const { page, context } = await open({ settings: { font: 'mono', accent: '#4aa3ff', hour12: true } });
  await page.click('#settingsBtn');
  await page.click('#resetSettings');
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.time')).fontFamily), /Doto/);
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent').trim()), '#d71921');
  await context.close();
});

test('corrupt stored settings fall back to defaults without errors', async () => {
  for (const rawStorage of ['{not json', 'null', '"text"', '{"font":"comic","dimLevel":"x"}']) {
    const { page, context, problems } = await open({ rawStorage });
    assert.deepEqual(problems, [], `no errors for ${rawStorage}`);
    assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.time')).fontFamily), /Doto/);
    assert.match(await page.textContent('#time'), /^\d\d:\d\d$/);
    await context.close();
  }
});

// Sets a range input the way a finger drag would.
const slide = (page, sel, value) => page.locator(sel).evaluate((el, v) => {
  el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true }));
}, value);
const accentVar = page => page.evaluate(() => document.documentElement.style.getPropertyValue('--accent').trim());

test('custom colour picker sets the accent from sliders', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  assert.equal(await page.isVisible('#customRow'), false);
  await page.click('#customSwatch');
  assert.equal(await page.isVisible('#customRow'), true);
  await slide(page, '#hue', 210); await slide(page, '#sat', 100); await slide(page, '#lig', 60);
  assert.equal(await accentVar(page), '#3399ff');
  assert.equal(await page.inputValue('#customHex'), '#3399ff');
  assert.equal(await page.getAttribute('#customSwatch', 'aria-pressed'), 'true');
  assert.equal(await page.getAttribute('[data-accent="#d71921"]', 'aria-pressed'), 'false');
  await context.close();
});

test('custom colour survives a reload and opens with its sliders in place', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  await page.click('#customSwatch');
  await slide(page, '#hue', 210); await slide(page, '#sat', 100); await slide(page, '#lig', 60);
  await page.reload();
  assert.equal(await accentVar(page), '#3399ff');
  await page.click('#settingsBtn');
  assert.equal(await page.isVisible('#customRow'), true, 'custom row is open for a custom accent');
  assert.equal(await page.inputValue('#hue'), '210');
  await context.close();
});

test('a too-dark custom colour is lifted so the accent stays visible', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  await page.click('#customSwatch');
  await slide(page, '#lig', 0);
  const shown = await accentVar(page);
  assert.notEqual(shown, '#000000');
  assert.notEqual(shown, '#000');
  await context.close();
});

test('selected buttons stay readable on a light accent', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  await page.click('[data-accent="#f4f3f0"]');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--on-accent').trim()), '#000000');
  await page.click('[data-accent="#d71921"]');
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--on-accent').trim()), '#ffffff');
  await context.close();
});

test('reset also clears a custom colour', async () => {
  const { page, context } = await open({ settings: { accent: '#3399ff' } });
  await page.click('#settingsBtn');
  await page.click('#resetSettings');
  assert.equal(await accentVar(page), '#d71921');
  assert.equal(await page.isVisible('#customRow'), false);
  await context.close();
});

test('the colour picker fits on small landscape screens', async () => {
  const { page, context } = await open({ width: 800, height: 360 });
  await page.click('#settingsBtn');
  await page.click('#customSwatch');
  await page.locator('#lig').scrollIntoViewIfNeeded();
  const box = await page.locator('#lig').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 800 && box.y >= 0 && box.y + box.height <= 360, 'lightness slider on screen');
  const closeBox = await page.locator('#settingsClose').boundingBox();
  assert.ok(closeBox.y >= 0 && closeBox.y + closeBox.height <= 360, 'close stays reachable');
  await context.close();
});

// How much of its tile each right-hand tile's content uses, and whether anything is clipped.
const measureTiles = page => page.evaluate(() => [...document.querySelectorAll('.tiles .page:not([hidden]) .tile:not([hidden])')].map(tile => {
  const t = tile.getBoundingClientRect();
  const label = tile.querySelector('.label').getBoundingClientRect();
  const content = tile.lastElementChild.getBoundingClientRect();
  return {
    name: tile.querySelector('.label').textContent.trim(),
    fill: content.height / (t.height - label.height),
    clipped: tile.scrollHeight > tile.clientHeight + 1 || tile.scrollWidth > tile.clientWidth + 1,
    inside: content.bottom <= t.bottom + 1 && content.right <= t.right + 1,
  };
}));

for (const [w, h] of [[412, 915], [360, 800], [915, 412], [800, 360]]) {
  test(`tiles use their space at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: new Date(2026, 10, 17, 12, 15) });
    await page.evaluate(() => window.setBattery(0.82, true, 2280));
    await page.evaluate(() => document.fonts.ready);
    for (const tile of await measureTiles(page)) {
      assert.equal(tile.clipped, false, `${tile.name} is not clipped`);
      assert.equal(tile.inside, true, `${tile.name} content stays inside`);
      const need = tile.name === 'Battery' ? 0.4 : 0.35;
      assert.ok(tile.fill >= need, `${tile.name} content fills ${Math.round(tile.fill * 100)}% (needs ${need * 100}%)`);
    }
    await page.click('.dots [data-page="1"]');
    for (const tile of await measureTiles(page)) {
      assert.equal(tile.clipped, false, `${tile.name} is not clipped`);
      assert.equal(tile.inside, true, `${tile.name} content stays inside`);
      assert.ok(tile.fill >= 0.35, `${tile.name} content fills ${Math.round(tile.fill * 100)}% (needs 35%)`);
    }
    await page.click('.dots [data-page="2"]');
    for (const tile of await measureTiles(page)) {
      assert.equal(tile.clipped, false, `${tile.name} is not clipped`);
      assert.ok(tile.fill >= 0.6, `${tile.name} content fills ${Math.round(tile.fill * 100)}% (needs 60%)`);
    }
    await context.close();
  });
}

for (const [w, h] of [[412, 915], [360, 800], [915, 412], [800, 360]]) {
  test(`clock tile is tall enough for its digits at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: new Date(2026, 10, 17, 12, 15) });
    await page.evaluate(() => document.fonts.ready);
    const r = await page.evaluate(() => {
      const c = document.querySelector('.tile.clock').getBoundingClientRect();
      const t = document.querySelector('.time').getBoundingClientRect();
      const d = document.querySelector('.date').getBoundingClientRect();
      return { tileH: c.height, inside: t.top >= c.top - 1 && d.bottom <= c.bottom + 1 };
    });
    assert.ok(r.tileH > 100, `clock tile has height (${Math.round(r.tileH)}px)`);
    assert.equal(r.inside, true, 'digits and date are inside the clock tile');
    await context.close();
  });
}

test('custom colour button shows an edit icon, not a rainbow', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  assert.equal(await page.locator('#customSwatch svg').count(), 1, 'has an icon');
  assert.doesNotMatch(await page.evaluate(() => getComputedStyle(document.getElementById('customSwatch')).backgroundImage), /conic|gradient/);
  await context.close();
});

test('custom colour button takes on the chosen colour and keeps a readable icon', async () => {
  const { page, context } = await open({ settings: { accent: '#3399ff' } });
  await page.click('#settingsBtn');
  const look = await page.evaluate(() => {
    const s = getComputedStyle(document.getElementById('customSwatch'));
    return { bg: s.backgroundColor, icon: s.color };
  });
  assert.equal(look.bg, 'rgb(51, 153, 255)');
  assert.equal(look.icon, 'rgb(0, 0, 0)', 'black icon on a light blue');
  await context.close();
});

for (const [w, h] of [[915, 412], [412, 915]]) {
  test(`edit icon is centred in its button at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h });
    await page.click('#settingsBtn');
    const d = await page.evaluate(() => {
      const b = document.getElementById('customSwatch').getBoundingClientRect();
      const i = document.querySelector('#customSwatch svg').getBoundingClientRect();
      return { dx: Math.abs((b.left + b.width / 2) - (i.left + i.width / 2)), dy: Math.abs((b.top + b.height / 2) - (i.top + i.height / 2)) };
    });
    assert.ok(d.dx <= 0.5 && d.dy <= 0.5, `icon off centre by ${d.dx}px, ${d.dy}px`);
    await context.close();
  });
}

test('a pasted hex code sets the accent and moves the sliders', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  await page.click('#customSwatch');
  await page.fill('#customHex', '#12AB34');
  assert.equal(await accentVar(page), '#12ab34');
  assert.equal(await page.getAttribute('#customHex', 'aria-invalid'), 'false');
  assert.equal(await page.inputValue('#hue'), '133');
  await page.fill('#customHex', '39f');
  assert.equal(await accentVar(page), '#3399ff');
  await context.close();
});

test('typing a real clipboard-style insert works too', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  await page.click('#customSwatch');
  await page.focus('#customHex');
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText('#aa00ff');
  assert.equal(await accentVar(page), '#aa00ff');
  await context.close();
});

test('an invalid hex code leaves the colour alone and is marked, then restores on blur', async () => {
  const { page, context } = await open({ settings: { accent: '#3399ff' } });
  await page.click('#settingsBtn');
  await page.fill('#customHex', 'nope');
  assert.equal(await accentVar(page), '#3399ff');
  assert.equal(await page.getAttribute('#customHex', 'aria-invalid'), 'true');
  await page.locator('#customHex').blur();
  assert.equal(await page.inputValue('#customHex'), '#3399ff');
  assert.equal(await page.getAttribute('#customHex', 'aria-invalid'), 'false');
  await context.close();
});

test('moving a slider updates the hex field', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  await page.click('#customSwatch');
  await slide(page, '#hue', 210); await slide(page, '#sat', 100); await slide(page, '#lig', 60);
  assert.equal(await page.inputValue('#customHex'), '#3399ff');
  await context.close();
});

const theme = page => page.evaluate(() => document.documentElement.dataset.theme);
const bodyBg = page => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('theme setting switches the palette and survives a reload', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15) });
  assert.equal(await theme(page), 'dark');
  await page.click('#settingsBtn');
  await page.click('[data-themeopt="light"]');
  assert.equal(await theme(page), 'light');
  assert.equal(await bodyBg(page), 'rgb(242, 242, 244)');
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('settings')).backgroundColor), 'rgb(242, 242, 244)', 'settings sheet is light too');
  await page.reload();
  assert.equal(await theme(page), 'light');
  await page.click('#settingsBtn');
  assert.equal(await page.getAttribute('[data-themeopt="light"]', 'aria-pressed'), 'true');
  await page.click('#resetSettings');
  assert.equal(await theme(page), 'dark');
  await context.close();
});

test('device default follows the phone, live', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), settings: { theme: 'system' } });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await page.evaluate(() => window.setSystemTheme(false));
  assert.equal(await theme(page), 'light', 'the app can report the system theme directly');
  await context.close();
});

test('a dimmed screen is dark even on the light theme, and returns to light after', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 23, 15), settings: { theme: 'light' } });
  assert.equal(await theme(page), 'dark');
  await page.click('#settingsBtn');
  await page.click('#setAuto');
  assert.equal(await theme(page), 'light');
  await context.close();
});

test('night mode stays dark, in the accent colour, on the light theme', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), settings: { theme: 'light', red: true } });
  const [r, g, b] = (await bodyBg(page)).match(/\d+/g).map(Number);
  assert.ok(r < 15 && g < 5 && b < 8 && r > g, `dark red background (${r}, ${g}, ${b})`);
  await context.close();
});

// ---- night mode takes the colour the user chose ----
const nightColours = page => page.evaluate(() => {
  const cs = getComputedStyle(document.body), rgb = v => { const el = document.createElement('i'); el.style.color = v; document.body.append(el); const c = getComputedStyle(el).color; el.remove(); return c.match(/\d+/g).map(Number); };
  return { bg: rgb(cs.getPropertyValue('--bg')), surface: rgb(cs.getPropertyValue('--surface')), fg: rgb(cs.getPropertyValue('--fg')), accent: rgb(cs.getPropertyValue('--accent')), pageBg: cs.backgroundColor.match(/\d+/g).map(Number) };
});

test('night mode is tinted with the accent colour the user chose', async () => {
  const { page, context } = await open({ time: DAY, settings: { red: true, accent: '#3399ff' } });
  const c = await nightColours(page);
  assert.deepEqual(c.pageBg, c.bg, 'the page background is the night background');
  assert.ok(c.bg[2] > c.bg[0] && c.bg[2] > c.bg[1] && Math.max(...c.bg) < 15, `dark blue background ${c.bg}`);
  assert.ok(c.surface[2] > c.surface[0] && Math.max(...c.surface) < 30, `dark blue tiles ${c.surface}`);
  assert.ok(c.fg[2] > c.fg[0] && c.fg[2] > 120, `blue text ${c.fg}`);
  assert.ok(c.accent[2] > c.accent[0], `blue accent ${c.accent}`);
  await context.close();
});

test('changing the accent while night mode is on recolours it straight away, and turning night off puts the normal colours back', async () => {
  const { page, context } = await open({ time: DAY, settings: { red: true } });
  const before = await nightColours(page);
  assert.ok(before.bg[0] > before.bg[2], 'red to start with');
  await page.click('#settingsBtn');
  await page.click('[data-accent="#5be28c"]');
  const green = await nightColours(page);
  assert.ok(green.bg[1] > green.bg[0] && green.bg[1] > green.bg[2], `now green ${green.bg}`);
  await page.click('#settingsClose');
  await page.click('#redBtn');
  assert.equal(await page.evaluate(() => document.body.style.getPropertyValue('--bg')), '', 'no night colours left behind');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(5, 5, 6)');
  await context.close();
});

test('a grey or white accent gives a grey night mode, not a coloured one', async () => {
  const { page, context } = await open({ time: DAY, settings: { red: true, accent: '#f4f3f0' } });
  const c = await nightColours(page);
  assert.ok(Math.max(...c.fg) - Math.min(...c.fg) < 40, `fairly neutral text ${c.fg}`);
  await context.close();
});

test('pale accents are darkened on the light theme', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), settings: { theme: 'light', accent: '#ffb25b' } });
  assert.notEqual(await accentVar(page), '#ffb25b');
  await context.close();
});

// ---- findings from the whole-branch review ----

test('the colon keeps blinking: its element survives the clock ticking', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15, 0) });
  await page.evaluate(() => { window.__colon = document.querySelector('.colon'); });
  await page.clock.runFor(3500);
  assert.equal(await page.evaluate(() => window.__colon === document.querySelector('.colon')), true, 'same colon element after ticks');
  await page.clock.runFor(60000);
  assert.equal(await page.evaluate(() => window.__colon === document.querySelector('.colon')), true, 'same colon element after the minute changes');
  assert.match(await page.textContent('#time'), /^12:16$/);
  await context.close();
});

test('burn-in drift moves the whole dock, bottom bar included', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15, 0) });
  assert.equal(await page.evaluate(() => document.getElementById('dock').style.transform), '');
  await page.clock.runFor(125000);
  assert.match(await page.evaluate(() => document.getElementById('dock').style.transform), /translate\(/);
  assert.equal(await page.evaluate(() => document.getElementById('stage').style.transform), '');
  await context.close();
});

const hostStub = () => { window.__exits = 0; window.__clock = 0; window.DockHost = { exit() { window.__exits++; }, openClock() { window.__clock++; } }; };
const exits = page => page.evaluate(() => window.__exits);
const holdOn = async (page, selector, ms = 900) => {
  const box = await page.locator(selector).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.clock.runFor(ms);
  await page.mouse.up();
};

test('a tap on the clock tile toggles night mode and does not leave', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: hostStub });
  await holdOn(page, '.tile.clock', 100);
  assert.equal(await exits(page), 0);
  assert.equal(await page.evaluate(() => document.body.classList.contains('red')), true);
  await context.close();
});

test('holding a control in settings never leaves the dock', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: hostStub });
  await page.click('#settingsBtn');
  await page.click('#customSwatch');
  await holdOn(page, '#customHex');
  await holdOn(page, '#hue');
  await holdOn(page, '#startPlus');
  assert.equal(await exits(page), 0);
  await context.close();
});

test('once the app reports the theme, the browser media query is ignored', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), settings: { theme: 'system' } });
  await page.evaluate(() => window.setSystemTheme(false));
  assert.equal(await theme(page), 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(300);
  assert.equal(await theme(page), 'light');
  await page.evaluate(() => window.setSystemTheme(true));
  assert.equal(await theme(page), 'dark');
  await context.close();
});

test('dim hours follow the 12-hour setting', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15) });
  const values = () => page.evaluate(() => [document.getElementById('startValue').textContent, document.getElementById('endValue').textContent]);
  await page.click('#settingsBtn');
  assert.deepEqual(await values(), ['22:00', '07:00']);
  await page.click('[data-hour12="true"]');
  assert.deepEqual(await values(), ['10:00 PM', '7:00 AM']);
  await page.click('#startPlus');
  assert.equal(await page.textContent('#startValue'), '11:00 PM');
  await page.click('#startPlus');
  assert.equal(await page.textContent('#startValue'), '12:00 AM');
  await page.click('[data-hour12="false"]');
  assert.equal(await page.textContent('#startValue'), '00:00');
  await context.close();
});

for (const hour12 of [false, true]) {
  test(`dim rows fit on a narrow phone (${hour12 ? '12' : '24'}-hour)`, async () => {
    const { page, context } = await open({ width: 360, height: 800, settings: { hour12 } });
    await page.click('#settingsBtn');
    const overflow = await page.evaluate(() => ['startValue', 'endValue'].map(id => {
      const row = document.getElementById(id).closest('.row');
      return row.scrollWidth > row.clientWidth;
    }));
    assert.deepEqual(overflow, [false, false]);
    await context.close();
  });
}

// ---- hidden: hold the battery tile for five seconds ----
const HOLD = 2000, CHARGE = 1800;   // hold for 2 s, then the ring charges up for 1.8 s (while you keep holding)
const randomZero = () => { Math.random = () => 0; };
const flashStyle = page => page.evaluate(() => document.getElementById('flash').style.opacity);
const pct = page => page.textContent('#pct');
const press = async (page, selector) => {
  const box = await page.locator(selector).boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  return { x, y };
};

const agent = page => page.evaluate(() => document.getElementById('flash').dataset.agent || '');
const orbShown = page => page.evaluate(() => !document.getElementById('orb').hidden);

test('holding the battery tile for two seconds charges the ring to 100%, an orb flies in, the screen flashes, then it returns to normal', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  await press(page, '#battTile');
  await page.clock.runFor(HOLD - 100);
  assert.equal(await pct(page), '82%', 'nothing happens before two seconds');
  assert.equal(await orbShown(page), false);
  await page.clock.runFor(1100);                       // 1.0 s into the charge-up
  const mid = parseInt(await pct(page), 10);
  assert.ok(mid > 82 && mid < 100, `the percentage is climbing (${mid}%)`);
  assert.notEqual(await page.textContent('#battBig'), 'Fully flashed', 'not full yet');
  assert.equal(await orbShown(page), false, 'no orb until the ring is full');
  assert.equal(await flashStyle(page), '0');
  await page.clock.runFor(CHARGE - 1000 + 100);         // just past full
  assert.equal(await pct(page), '100%', 'the ring reaches 100%');
  assert.equal(await page.textContent('#battBig'), 'Fully flashed', 'the heading says it');
  assert.equal(await page.isHidden('#battSub'), true, 'and the line underneath is gone');
  assert.equal(await agent(page), 'phoenix');
  assert.equal(await orbShown(page), true, 'the orb is in flight');
  assert.equal(await flashStyle(page), '0', 'the flash is still winding up');
  await page.clock.runFor(800);                         // Phoenix: 700 ms windup
  assert.equal(await flashStyle(page), '1', 'full white');
  assert.equal(await orbShown(page), false, 'the orb has popped');
  assert.equal(await page.evaluate(() => document.getElementById('flash').style.getPropertyValue('--tint')), '#ff7a1a');
  await page.clock.runFor(400);                         // hold
  // Fade and recovery. Step the clock until the effect has cleared (bounded), so a slow CI machine can't make this flaky.
  for (let i = 0; i < 8 && (await agent(page)) !== ''; i++) await page.clock.runFor(500);
  assert.equal(await flashStyle(page), '0', 'back to normal');
  assert.equal(await pct(page), '82%', 'the real battery level returns');
  assert.equal(await page.isVisible('#battSub'), true, 'the line under the heading is back');
  assert.equal(await page.textContent('#battBig'), 'Charging');
  assert.equal(await page.textContent('#battSub'), 'Full in about 38 min', 'and its text');
  assert.equal(await agent(page), '', 'the effect is cleared');
  await page.mouse.up();
  await context.close();
});

for (const [i, id, tint, windup] of [[0, 'phoenix', '#ff7a1a', 700], [1, 'breach', '#ffb21e', 350], [2, 'yoru', '#4a7dff', 900], [3, 'skye', '#4be08a', 550], [4, 'kayo', '#2fd0ff', 500], [5, 'hush', '#f02fc0', 850]]) {
  test(`${id} flashes with its own colour`, async () => {
    const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: () => { Math.random = () => (Number(window.name || 0) + 0.5) / 6; } });
    await page.evaluate(n => { window.name = String(n); }, i);
    await page.evaluate(() => window.setBattery(0.82, true, 2280));
    await press(page, '#battTile');
    await page.clock.runFor(HOLD + CHARGE + windup + 50);   // just after this agent's windup, while the screen is white
    assert.equal(await agent(page), id);
    assert.equal(await flashStyle(page), '1');
    assert.equal(await page.evaluate(() => document.getElementById('flash').style.getPropertyValue('--tint')), tint);
    await page.mouse.up();
    await context.close();
  });
}

test('releasing early, moving away, or other tiles do nothing', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  // each check is made 2.5 s after pressing, when the charge-up would be under way
  await press(page, '#battTile'); await page.clock.runFor(1000); await page.mouse.up(); await page.clock.runFor(1500);
  assert.equal(await pct(page), '82%', 'released early');
  await page.clock.runFor(5000);
  const { x, y } = await press(page, '#battTile');
  await page.clock.runFor(500); await page.mouse.move(x + 60, y + 40); await page.clock.runFor(2000);
  assert.equal(await pct(page), '82%', 'moved away');
  await page.mouse.up(); await page.clock.runFor(5000);
  await press(page, '#page0 .tile:nth-child(2)'); await page.clock.runFor(2500);
  assert.equal(await pct(page), '82%', 'a different tile');
  assert.equal(await flashStyle(page), '0');
  await page.mouse.up();
  await context.close();
});

test('the flash overlay and the orb never block touches', async () => {
  const { page, context } = await open();
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('flash')).pointerEvents), 'none');
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('orb')).pointerEvents), 'none');
  await context.close();
});

test('the same agent never flashes twice in a row', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  await press(page, '#battTile'); await page.clock.runFor(HOLD + CHARGE + 300); await page.mouse.up();
  assert.equal(await agent(page), 'phoenix', 'the first agent');
  await page.clock.runFor(6000);
  await press(page, '#battTile'); await page.clock.runFor(HOLD + CHARGE + 400); await page.mouse.up();
  assert.equal(await agent(page), 'breach', 'a different agent the second time');
  await context.close();
});

test('with visual effects turned down, holding does nothing', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero, settings: { reduceEffects: true } });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  await press(page, '#battTile'); await page.clock.runFor(HOLD + 300);
  assert.equal(await pct(page), '82%', 'the ring does not charge up');
  await page.clock.runFor(CHARGE + 800);   // where the white flash would be
  assert.equal(await flashStyle(page), '0');
  assert.equal(await orbShown(page), false);
  await page.mouse.up();
  await context.close();
});

test('with reduce-motion on, the ring still fills but the screen never goes white', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  await press(page, '#battTile'); await page.clock.runFor(HOLD + CHARGE + 200);
  assert.equal(await pct(page), '100%');
  await page.clock.runFor(700);   // where the Phoenix flash would be at full white
  assert.equal(await flashStyle(page), '0', 'no white flash');
  assert.equal(await orbShown(page), false, 'and no flying orb');
  await page.mouse.up();
  await context.close();
});

test('the turn-down-effects switch is off by default, can be turned on, and is remembered', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15) });
  await page.click('#settingsBtn');
  assert.equal(await page.getAttribute('#setReduce', 'aria-checked'), 'false');
  await page.click('#setReduce');
  assert.equal(await page.getAttribute('#setReduce', 'aria-checked'), 'true');
  await page.reload();
  await page.click('#settingsBtn');
  assert.equal(await page.getAttribute('#setReduce', 'aria-checked'), 'true');
  await context.close();
});

test('a battery reading that arrives during the effect does not break it', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  await press(page, '#battTile'); await page.clock.runFor(HOLD + CHARGE + 200);
  await page.evaluate(() => window.setBattery(0.83, true, 2200));
  assert.equal(await pct(page), '100%', 'the effect keeps the ring full');
  await page.clock.runFor(6000); await page.mouse.up();
  assert.equal(await pct(page), '83%', 'then the newest reading is shown');
  await context.close();
});

// ---- even spacing ----
// Every outer margin and every gap between tiles should be the same value.
const settled = page => page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect && a.effect.getTiming().iterations !== Infinity).map(a => a.finished)));
const spacing = async page => { await settled(page); return page.evaluate(() => {
  const r = el => el.getBoundingClientRect();
  const q = s => document.querySelector(s);
  const clock = r(q('.tile.clock')), tiles = [...document.querySelectorAll('.tiles .page:not([hidden]) .tile:not([hidden])')].map(r);
  const bottom = r(q('.bottom')), W = innerWidth, H = innerHeight;
  const rightmost = Math.max(...tiles.map(t => t.right)), lowest = Math.max(clock.bottom, ...tiles.map(t => t.bottom));
  const out = { left: clock.left, right: W - rightmost, top: Math.min(clock.top, ...tiles.map(t => t.top)), bottomBar: H - bottom.bottom, aboveBar: bottom.top - lowest, tilesBottom: H - lowest };
  const landscape = clock.right < tiles[0].left;
  if (landscape) out.clockToTiles = tiles[0].left - clock.right; else out.clockToTiles = tiles[0].top - clock.bottom;
  if (tiles.length > 1) { if (landscape) out.tileRow = tiles[1].top - tiles[0].bottom; else out.tileColumn = tiles[1].left - tiles[0].right; }
  return out;
}); };

for (const [w, h] of [[915, 412], [412, 915], [800, 360], [360, 800]]) {
  test(`spacing is even on page one at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: new Date(2026, 10, 17, 12, 15) });
    await page.evaluate(() => document.fonts.ready);
    const sp = await spacing(page);
    const portrait = w < h;
    assert.ok(sp.top >= 28, `room at the top (${sp.top.toFixed(1)}px)`);
    assert.ok(Math.abs(sp.top - sp.tilesBottom) <= 1, `the tiles sit in the middle: ${sp.top.toFixed(1)}px above, ${sp.tilesBottom.toFixed(1)}px below`);
    delete sp.top; delete sp.tilesBottom;
    const values = Object.values(sp);
    const spread = Math.max(...values) - Math.min(...values);
    assert.ok(spread <= 1, `spacing differs by ${spread.toFixed(1)}px: ${JSON.stringify(Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, +v.toFixed(1)])))}`);
    assert.ok(Math.min(...values) >= 8, 'spacing is not cramped');
    for (const n of [1, 2]) {
      await page.click(`.dots [data-page="${n}"]`);
      const sp2 = await spacing(page);
      assert.ok(Math.abs(sp2.top - sp2.tilesBottom) <= 1, `page ${n + 1}: the tiles sit in the middle`);
      delete sp2.top; delete sp2.tilesBottom;
      const v2 = Object.values(sp2);
      assert.ok(Math.max(...v2) - Math.min(...v2) <= 1, `page ${n + 1} spacing differs: ${JSON.stringify(sp2)}`);
    }
    await context.close();
  });
}

test('tile padding is the same on every side', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15) });
  const pads = await page.evaluate(() => [...document.querySelectorAll('.tiles .page:not([hidden]) .tile:not([hidden])')].map(t => {
    const s = getComputedStyle(t); return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat);
  }));
  for (const p of pads) assert.ok(Math.max(...p) - Math.min(...p) < 0.5, JSON.stringify(p));
  assert.ok(Math.max(...pads.flat()) - Math.min(...pads.flat()) < 0.5, 'all tiles share one padding');
  await context.close();
});

test('settings rows have the same gap across and down', async () => {
  const { page, context } = await open({ width: 915, height: 412 });
  await page.click('#settingsBtn');
  const g = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.rows')); return [parseFloat(s.rowGap), parseFloat(s.columnGap)]; });
  assert.equal(g[0], g[1]);
  await context.close();
});

const colonAnimation = page => page.evaluate(() => getComputedStyle(document.querySelector('.colon')).animationName);

test('the switch is called Turn down visual effects and gives nothing else away', async () => {
  const { page, context } = await open();
  await page.click('#settingsBtn');
  assert.equal(await page.getAttribute('#setReduce', 'aria-label'), 'Turn down visual effects');
  const labels = await page.evaluate(() => [...document.querySelectorAll('#settings .rl')].map(e => e.textContent));
  assert.ok(labels.includes('Turn down visual effects'));
  assert.equal(labels.some(l => /flash|surprise|egg/i.test(l)), false);
  await context.close();
});

test('the clock colon blinks by default and stops when visual effects are turned down', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15) });
  assert.notEqual(await colonAnimation(page), 'none');
  await page.click('#settingsBtn');
  await page.click('#setReduce');
  assert.equal(await colonAnimation(page), 'none', 'colon is steady');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.colon')).opacity), '1');
  await page.click('#setReduce');
  assert.notEqual(await colonAnimation(page), 'none', 'and blinks again when turned back on');
  await context.close();
});

test('a steady colon stays steady after a reload', async () => {
  const { page, context } = await open({ settings: { reduceEffects: true } });
  assert.equal(await colonAnimation(page), 'none');
  await context.close();
});

test('tapping never shows the browser tap-highlight overlay (the blue layer on Android)', async () => {
  const { page, context } = await open();
  const colours = await page.evaluate(() => ['.tile.clock', '#battTile', '#redBtn', '#dimBtn', '#settingsBtn', '.dots button', '#page0 .tile'].map(sel =>
    getComputedStyle(document.querySelector(sel)).webkitTapHighlightColor));
  for (const c of colours) assert.equal(c, 'rgba(0, 0, 0, 0)');
  await page.click('#settingsBtn');
  const inside = await page.evaluate(() => ['[data-font="dot"]', '#setAuto', '#customSwatch', '#startPlus'].map(sel =>
    getComputedStyle(document.querySelector(sel)).webkitTapHighlightColor));
  for (const c of inside) assert.equal(c, 'rgba(0, 0, 0, 0)');
  await context.close();
});

test('there is no exit hint line and holding the clock does not leave', async () => {
  const { page, context } = await open({ time: DAY, init: hostStub });
  assert.equal(await page.locator('#exitHint').count(), 0, 'no hint');
  assert.equal(await page.locator('.hint').count(), 0);
  await holdOn(page, '.tile.clock', 1500);
  assert.equal(await exits(page), 0, 'a long press on the clock does nothing now');
  await context.close();
});

// ---- the week cards: text must sit exactly in the middle ----
for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800], [700, 1000]]) {
  test(`this week text is centred in its cards at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: new Date(2026, 10, 17, 12, 15) });
    await page.click('.dots [data-page="2"]');
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    const cells = await page.evaluate(() => [...document.querySelectorAll('#week > div')].map(cell => {
      const c = cell.getBoundingClientRect();
      const label = getComputedStyle(cell.querySelector('.wl')).display !== 'none' ? cell.querySelector('.wl') : cell.querySelector('.wn');
      const num = cell.querySelector('b');
      const l = label.getBoundingClientRect(), n = num.getBoundingClientRect();
      return {
        cx: c.left + c.width / 2, labelCx: l.left + l.width / 2, numCx: n.left + n.width / 2,
        padLeft: l.left - c.left, padRight: c.right - n.right, numLeft: n.left - c.left, numRight: c.right - n.right,
        spacing: [getComputedStyle(label).letterSpacing, getComputedStyle(num).letterSpacing],
      };
    }));
    const cards = await page.evaluate(() => getComputedStyle(document.querySelector('#week > div')).flexDirection === 'column');   // wide tile: centred day cards; squarish or tall tile: a list of rows
    const landscape = cards;
    for (const c of cells) {
      assert.ok(c.spacing.every(v => v === '0px' || v === 'normal'), `no letter-spacing (it shifts text off-centre): ${c.spacing}`);
      if (landscape) {
        assert.ok(Math.abs(c.labelCx - c.cx) <= 1, `day letter centred (off by ${(c.labelCx - c.cx).toFixed(1)}px)`);
        assert.ok(Math.abs(c.numCx - c.cx) <= 2.5, `date number box is within the card (off by ${(c.numCx - c.cx).toFixed(1)}px; the drawn dots are checked separately)`);
        assert.ok(c.numLeft >= 4 && c.numRight >= 4, `number keeps room at the edges (${c.numLeft.toFixed(1)} / ${c.numRight.toFixed(1)}px)`);
      } else {
        assert.ok(Math.abs(c.padLeft - c.padRight) <= 1, `row text has equal padding left and right (${c.padLeft.toFixed(1)} vs ${c.padRight.toFixed(1)})`);
      }
    }
    await context.close();
  });
}

// ---- right side: Battery + Next alarm on page one; temperature lives on the clock tile ----
test('page one holds Battery and Next alarm; the battery details are on page two', async () => {
  const { page, context } = await open();
  const labelsOf = id => page.evaluate(id => [...document.querySelectorAll(`#${id} .tile:not([hidden]) .label`)].map(l => l.textContent.trim()), id);
  assert.deepEqual(await labelsOf('page0'), ['Battery', 'Next alarm · sample']);
  assert.deepEqual(await labelsOf('page1'), ['Battery details · sample']);
  assert.equal(await page.evaluate(() => !!document.getElementById('dayNum') || document.body.textContent.includes('H 22')), false);
  await context.close();
});

test('the Notifications card is only there while the app has notification access', async () => {
  const { page, context, problems } = await open({ init: hostStub });
  const visible = () => page.evaluate(() => [...document.querySelectorAll('.page')].map(p => [...p.children].map(t => t.id)));
  const without = [['battTile', 'alarmTile'], ['detailsTile'], ['weekTile']];
  assert.deepEqual(await visible(), without, 'not there to begin with');
  await page.evaluate(() => { window.setNotificationAccess(false); });
  assert.deepEqual(await visible(), without);
  await page.evaluate(() => { window.setNotificationAccess(true); window.setNotifications([{ app: 'Mail', count: 2 }, { app: '<b>Chat</b>', count: 3 }]); });
  assert.deepEqual(await visible(), [['battTile', 'alarmTile'], ['notifTile', 'detailsTile'], ['weekTile']]);
  await page.click('.dots [data-page="1"]');
  assert.equal(await page.textContent('#notifTotal'), '5');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#notifRows li')].map(l => [l.querySelector('span').textContent, l.querySelector('b').textContent])), [['<b>Chat</b>', '3'], ['Mail', '2']], 'names are shown as text');
  await page.evaluate(() => window.setNotifications([]));
  assert.equal(await page.textContent('#notifMessage'), 'Nothing new');
  await page.evaluate(() => window.setNotificationAccess(false));
  assert.deepEqual(await visible(), without, 'gone again when access is turned off');
  assert.equal(await page.isVisible('#detailsTile'), true, 'and you stay on the page you were looking at');
  assert.deepEqual(problems, []);
  await context.close();
});

for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
  test(`with every card on, no card is cut off at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY, net: NET_TOMORROW, init: hostStub });
    await page.waitForFunction(() => !document.getElementById('tomorrowTile').hidden);
    await page.evaluate(() => { window.setBattery(0.82, true, 2280, true, 'charger', 'rapid'); window.setNotificationAccess(true);
      window.setNotifications([{ app: 'A very long application name indeed', count: 120 }, { app: 'Mail', count: 4 }, { app: 'Chat', count: 3 }, { app: 'News', count: 1 }, { app: 'Bank', count: 1 }]); window.setNowPlaying({ title: 'A very long song title that goes on and on for ever', artist: 'An equally long list of artists', playing: true, position: 61000, duration: 180000 }); });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('.dots button').count(), 4);
    for (let k = 0; k < 8; k++) {
      const i = k % 4;
      if (k === 4) { await page.clock.runFor(11000); await page.waitForTimeout(600); assert.equal(await page.evaluate(() => document.getElementById('dock').classList.contains('quiet')), true); }
      await page.evaluate(n => document.querySelector(`.dots [data-page="${n}"]`).click(), i);
      await settled(page);
      const bad = await page.evaluate(() => [...document.querySelectorAll('.page:not([hidden]) .tile')].flatMap(t => {
        const T = t.getBoundingClientRect();
        return [...t.querySelectorAll('.big, .sub, li, .ring, .week > div, .wx, .keys button, .title')].filter(e => { const r = e.getBoundingClientRect(); return r.height && (r.top < T.top || r.bottom > T.bottom + .5 || r.left < T.left || r.right > T.right + .5); }).map(e => t.id + ' ' + (e.id || e.className || e.tagName));
      }));
      assert.deepEqual(bad, [], 'page ' + (i + 1) + (k > 3 ? ', buttons hidden' : ''));
    }
    await context.close();
  });
}

// ---- arranging the cards ----
const pageCards = page => page.evaluate(() => [...document.querySelectorAll('.page')].map(p => [...p.children].map(t => t.id.replace('Tile', ''))));
const openArrange = async page => { await page.click('#settingsBtn'); await page.click('#arrangeOpen'); };
for (const [w, h, touch] of [[412, 915, true], [915, 412, false]]) {
  test(`cards can be dragged into a new order at ${w}x${h}, and it is remembered`, async () => {
    const { page, context, problems } = await open({ width: w, height: h, touch });
    await openArrange(page);
    assert.equal(await page.isVisible('#settings'), false);
    const from = await page.locator('.chip[data-card="battery"]').boundingBox(), to = await page.locator('.chip[data-card="details"]').boundingBox();
    await page.mouse.move(from.x + 30, from.y + 20); await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y + 30, { steps: 3 });
    assert.equal(await page.locator('.chip.ghost').count(), 1, 'the card follows the finger');
    await page.mouse.move(to.x + 40, to.y + 25, { steps: 12 });
    await page.mouse.up();
    assert.equal(await page.locator('.chip.ghost, .chip.held').count(), 0, 'nothing left floating');
    const now = await pageCards(page);
    assert.deepEqual(now, [['alarm', 'details'], ['batt'], ['week']]);
    await page.click('#arrangeClose');
    assert.equal(await page.isVisible('#alarmTile') && await page.isVisible('#detailsTile'), true, 'the dock shows the new order');
    await page.reload();
    assert.deepEqual(await pageCards(page), now, 'still there after a restart');
    assert.deepEqual(problems, []);
    await context.close();
  });
}

for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
  test(`card names fit their boxes in Arrange cards at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY, net: NET_TOMORROW, init: hostStub });
    await page.waitForFunction(() => !document.getElementById('tomorrowTile').hidden);
    await page.evaluate(() => { window.setNotificationAccess(true); window.setNowPlaying({ title: 'x', artist: '', playing: true, position: 0, duration: 9 }); });
    await openArrange(page);
    const over = await page.evaluate(() => [...document.querySelectorAll('.chip')].filter(c => { const r = document.createRange(); r.selectNodeContents(c); return r.getBoundingClientRect().right > c.getBoundingClientRect().right - 4; }).map(c => c.dataset.card));
    assert.equal(await page.locator('.chip').count(), 7);
    assert.deepEqual(over, []);
    await context.close();
  });
}

test('the arrow keys move a card too, Reset puts the usual order back, and unavailable cards are explained', async () => {
  const { page, context } = await open({ init: hostStub });
  await openArrange(page);
  await page.focus('.chip[data-card="alarm"]');
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual((await pageCards(page))[0], ['alarm', 'batt']);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.card), 'alarm', 'keeps the focus');
  assert.match(await page.textContent('#arrangeAway'), /Notifications appears when you turn on notification access.*Weather appears when you are online/);
  await page.click('#arrangeReset');
  assert.deepEqual((await pageCards(page))[0], ['batt', 'alarm']);
  await context.close();
});

test('back and Escape close Arrange cards without leaving the dock, and a swipe up there does nothing', async () => {
  const { page, context } = await open({ width: 412, height: 915, init: hostStub });
  await openArrange(page);
  assert.equal(await page.evaluate(() => window.handleBack()), true);
  assert.equal(await page.isVisible('#arrange'), false);
  await openArrange(page);
  await page.mouse.move(200, 880); await page.mouse.down(); await page.mouse.move(200, 500, { steps: 6 }); await page.mouse.up();
  assert.equal(await page.evaluate(() => window.__exits), 0);
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#arrange'), false);
  assert.equal(await page.evaluate(() => window.handleBack()), false, 'on the dock itself, back leaves');
  await context.close();
});

// ---- the bottom buttons are big enough to hit ----
for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
  test(`the bottom buttons are easy to press at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY, settings: { chargeLimit: 80 }, init: () => { window.DockHost = { exit() {}, openClock() {}, chargeToFull() { return true; } }; } });
    await page.evaluate(() => { window.setBattery(0.8, false, -1, true, 'charger', ''); window.setNotificationAccess(true); document.getElementById('tomorrowTile').hidden = false; window.setNotificationAccess(true); });
    assert.equal(await page.locator('.dots button').count(), 4, 'the tightest case: four pages');
    const r = await page.evaluate(() => {
      const hit = (id, dy) => { const b = document.getElementById(id).getBoundingClientRect(), e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2 + dy); return !!e && !!e.closest('#' + id); };
      return ['fullBtn', 'redBtn', 'dimBtn', 'settingsBtn'].map(id => { const b = document.getElementById(id).getBoundingClientRect(); return { id, w: b.width, h: b.height, left: b.left, right: b.right, reach: hit(id, -23) && hit(id, 0) && hit(id, 23) }; });
    });
    for (const b of r) { assert.ok(b.w >= 40 && b.h >= 40, `${b.id} is ${b.w}x${b.h}`); assert.ok(b.reach, `${b.id} takes touches over 46px or more`); assert.ok(b.left >= 0 && b.right <= w, b.id + ' is on screen'); }
    const gaps = await page.evaluate(() => { const q = id => document.getElementById(id).getBoundingClientRect(); return [q('dots').left - q('fullBtn').right, q('redBtn').left - q('dots').right]; });
    assert.ok(Math.min(...gaps) >= 13, 'room either side of the dots: ' + gaps);
    const mid = await page.evaluate(() => ['dots', 'fullBtn', 'settingsBtn'].map(id => { const b = document.getElementById(id).getBoundingClientRect(); return b.top + b.height / 2; }));
    assert.ok(Math.max(...mid) - Math.min(...mid) <= 1, 'dots and buttons share one line: ' + mid);
    for (let i = 1; i < r.length; i++) assert.ok(r[i].left > r[i - 1].right, `${r[i].id} does not touch ${r[i - 1].id}`);
    assert.equal(await page.evaluate(() => document.getElementById('dimBtn').getAttribute('aria-label')), 'Dim', 'Dim has a name even as an icon');
    await context.close();
  });
}

// ---- what is actually drawn must be centred, not just the boxes ----
test('the dates in the week cards are centred by their drawn dots', async () => {
  const { page, context } = await open({ width: 700, height: 1000, time: new Date(2026, 10, 17, 12, 15) });
  await page.click('.dots [data-page="2"]');
  await page.evaluate(() => document.fonts.ready);
  await settled(page);
  const offs = await page.evaluate(() => [...document.querySelectorAll('#week > div')].map(cell => {
    const c = cell.getBoundingClientRect(), b = cell.querySelector('b'), r = b.getBoundingClientRect(), cs = getComputedStyle(b);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = ctx.measureText(b.textContent);
    const shift = new DOMMatrix(cs.transform === 'none' ? undefined : cs.transform).m41;
    const inkCx = r.left - shift + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
    return inkCx + shift - (c.left + c.width / 2);
  }));
  for (const o of offs) assert.ok(Math.abs(o) <= 0.6, `ink off centre by ${o.toFixed(2)}px`);
  await context.close();
});

test('by default the dock follows the phone: dark on a dark phone, light on a light phone', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15) });
  assert.equal(await theme(page), 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await page.click('#settingsBtn');
  assert.equal(await page.getAttribute('[data-themeopt="system"]', 'aria-pressed'), 'true', 'Device is the selected option');
  await context.close();
});

// ---- the charge-up only continues while you keep holding ----
const ringOffset = page => page.evaluate(() => document.getElementById('ringFill').style.strokeDashoffset);

test('letting go before 100% puts everything back and nothing flashes', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  const before = await ringOffset(page);
  await press(page, '#battTile');
  await page.clock.runFor(HOLD + 900);                       // half way through the charge-up
  assert.ok(parseInt(await pct(page), 10) > 82, 'it was charging');
  await page.mouse.up();                                     // ...and you let go
  assert.equal(await pct(page), '82%', 'the real level is back straight away');
  assert.equal(await page.textContent('#battBig'), 'Charging');
  assert.equal(await page.isVisible('#battSub'), true);
  assert.equal(await ringOffset(page), before, 'the ring is back where it was');
  await page.clock.runFor(10000);
  assert.equal(await pct(page), '82%', 'it never goes on to 100%');
  assert.equal(await orbShown(page), false);
  assert.equal(await flashStyle(page), '0');
  assert.equal(await agent(page), '');
  await context.close();
});

test('sliding away mid-charge also puts everything back', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  const { x, y } = await press(page, '#battTile');
  await page.clock.runFor(HOLD + 900);
  await page.mouse.move(x + 80, y + 40);
  assert.equal(await pct(page), '82%');
  await page.clock.runFor(10000);
  assert.equal(await flashStyle(page), '0');
  await page.mouse.up();
  await context.close();
});

test('after a cancelled attempt you can start again and it completes', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  await press(page, '#battTile'); await page.clock.runFor(HOLD + 500); await page.mouse.up();
  assert.equal(await pct(page), '82%');
  await press(page, '#battTile'); await page.clock.runFor(HOLD + CHARGE + 100);
  assert.equal(await pct(page), '100%');
  assert.equal(await orbShown(page), true);
  await page.mouse.up();
  await context.close();
});

test('once it has reached 100%, letting go does not stop the flash', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  await press(page, '#battTile'); await page.clock.runFor(HOLD + CHARGE + 100);
  await page.mouse.up();
  assert.equal(await orbShown(page), true, 'the orb is still in flight');
  await page.clock.runFor(800);
  assert.equal(await flashStyle(page), '1', 'and the screen still flashes');
  await context.close();
});

test('Fully flashed fits in the battery tile at every size', async () => {
  for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
    const { page, context } = await open({ width: w, height: h, time: new Date(2026, 10, 17, 12, 15), init: randomZero });
    await page.evaluate(() => window.setBattery(0.82, true, 2280));
    await press(page, '#battTile'); await page.clock.runFor(HOLD + CHARGE + 100);
    const r = await page.evaluate(() => { const t = document.getElementById('battTile'); const b = document.getElementById('battBig').getBoundingClientRect(), c = t.getBoundingClientRect(); return { clipped: t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1, inside: b.right <= c.right && b.left >= c.left }; });
    assert.equal(r.clipped, false, `not clipped at ${w}x${h}`);
    assert.equal(r.inside, true, `heading inside its tile at ${w}x${h}`);
    await page.mouse.up();
    await context.close();
  }
});

// ---- weather: shown when the internet answers, nothing at all otherwise ----
const NET = {
  ip: { latitude: '28.6139', longitude: '77.2090', city: 'Delhi' },
  forecast: { current: { temperature_2m: 18.4, weather_code: 1 } },
  geocode: { results: [{ name: 'Pune', latitude: 18.52, longitude: 73.85, country: 'India' }] },
};
const DAY = new Date(2026, 10, 17, 12, 15);
const tempShown = page => page.evaluate(() => !document.getElementById('temp').hidden);
const tempText = page => page.evaluate(() => (document.getElementById('temp').hidden ? '' : document.getElementById('temp').textContent));
const waitForTemp = (page, text) => page.waitForFunction(t => { const e = document.getElementById('temp'); return !e.hidden && (!t || e.textContent === t); }, text);

test('with no internet the temperature line is not there at all', async () => {
  const { page, context, problems } = await open({ time: DAY });
  await page.waitForTimeout(400);
  assert.equal(await tempShown(page), false);
  assert.equal(await page.evaluate(() => document.querySelector('.tile.clock').textContent.includes('sample')), false, 'and the clock tile says nothing about a sample');
  assert.deepEqual(problems, []);
  await context.close();
});

test('with internet it shows the temperature for the rough location', async () => {
  const { page, context, weatherRequests } = await open({ time: DAY, net: NET });
  await waitForTemp(page, '18° · Mostly clear · Delhi');
  assert.ok(weatherRequests.some(u => u.startsWith('https://get.geojs.io/')), 'asked for a rough location');
  assert.ok(weatherRequests.includes('https://api.open-meteo.com/v1/forecast?latitude=28.6139&longitude=77.209&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&forecast_days=7&timezone=auto'));
  assert.equal(await page.evaluate(() => !!document.getElementById('temp').closest('.tile.clock')), true, 'on the clock tile');
  await context.close();
});

test('Fahrenheit shows the converted temperature, and switching in settings is immediate', async () => {
  let o = await open({ time: DAY, net: NET, settings: { unit: 'F' } });
  await waitForTemp(o.page, '65° · Mostly clear · Delhi');
  await o.context.close();
  o = await open({ time: DAY, net: NET });
  await waitForTemp(o.page, '18° · Mostly clear · Delhi');
  await o.page.click('#settingsBtn');
  await o.page.click('[data-unit="F"]');
  assert.equal(await tempText(o.page), '65° · Mostly clear · Delhi');
  await o.context.close();
});

test('a city saved in settings is used and the rough location lookup is skipped', async () => {
  const { page, context, weatherRequests } = await open({ time: DAY, net: NET, settings: { weatherCity: { name: 'Mumbai', lat: 19.07, lon: 72.88 } } });
  await waitForTemp(page, '18° · Mostly clear · Mumbai');
  assert.equal(weatherRequests.some(u => u.includes('geojs.io')), false);
  assert.ok(weatherRequests.some(u => u.includes('latitude=19.07&longitude=72.88')));
  await context.close();
});

test('typing a city in settings looks it up, saves it and shows its weather', async () => {
  const { page, context, weatherRequests } = await open({ time: DAY, net: NET });
  await waitForTemp(page, '18° · Mostly clear · Delhi');
  await page.click('#settingsBtn');
  await page.fill('#cityInput', 'Pune');
  await page.press('#cityInput', 'Enter');
  await waitForTemp(page, '18° · Mostly clear · Pune');
  assert.ok(weatherRequests.some(u => u.includes('geocoding-api.open-meteo.com') && u.includes('name=Pune')));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('charge-dock-settings')).weatherCity);
  assert.deepEqual(saved, { name: 'Pune', lat: 18.52, lon: 73.85 });
  assert.equal(await page.getAttribute('#cityInput', 'aria-invalid'), 'false');
  await context.close();
});

test('a city that cannot be found is rejected and the weather is left alone', async () => {
  const { page, context, network } = await open({ time: DAY, net: NET });
  await waitForTemp(page, '18° · Mostly clear · Delhi');
  network.geocode = { results: [] };
  await page.click('#settingsBtn');
  await page.fill('#cityInput', 'Nowhereville');
  await page.press('#cityInput', 'Enter');
  await page.waitForFunction(() => document.getElementById('cityInput').getAttribute('aria-invalid') === 'true');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('charge-dock-settings') || '{}').weatherCity || null), null);
  assert.equal(await tempText(page), '18° · Mostly clear · Delhi');
  await context.close();
});

test('clearing the city goes back to the automatic location', async () => {
  const { page, context } = await open({ time: DAY, net: NET, settings: { weatherCity: { name: 'Mumbai', lat: 19.07, lon: 72.88 } } });
  await waitForTemp(page, '18° · Mostly clear · Mumbai');
  await page.click('#settingsBtn');
  await page.fill('#cityInput', '');
  await page.press('#cityInput', 'Enter');
  await waitForTemp(page, '18° · Mostly clear · Delhi');
  await context.close();
});

test('losing the connection hides the line, and it returns when the connection does', async () => {
  const { page, context, network } = await open({ time: DAY, net: NET });
  await waitForTemp(page, '18° · Mostly clear · Delhi');
  const forecast = network.forecast;
  network.forecast = null;                                   // the connection drops
  await page.clock.runFor(31 * 60 * 1000);                   // the next half-hourly refresh fails
  await page.waitForFunction(() => document.getElementById('temp').hidden);
  network.forecast = forecast;                               // and comes back
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await waitForTemp(page, '18° · Mostly clear · Delhi');
  await context.close();
});

test('an odd or empty answer shows nothing rather than a broken line', async () => {
  for (const forecast of [{ current: {} }, { error: true }, { current: { temperature_2m: 'hot', weather_code: 1 } }]) {
    const { page, context, problems } = await open({ time: DAY, net: { ...NET, forecast } });
    await page.waitForTimeout(400);
    assert.equal(await tempShown(page), false, JSON.stringify(forecast));
    assert.deepEqual(problems, []);
    await context.close();
  }
});

for (const [w, h] of [[360, 800], [915, 412]]) {
  test(`a long city name stays inside the clock tile at ${w}x${h}`, async () => {
    const long = 'Thiruvananthapuram-on-the-Long-River-Delta';
    const { page, context } = await open({ width: w, height: h, time: DAY, net: NET, settings: { weatherCity: { name: long, lat: 8.5, lon: 76.9 } } });
    await waitForTemp(page);
    const r = await page.evaluate(() => { const t = document.getElementById('temp').getBoundingClientRect(), c = document.querySelector('.tile.clock').getBoundingClientRect(); return { inside: t.left >= c.left - 1 && t.right <= c.right + 1 && t.bottom <= c.bottom + 1, sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    assert.equal(r.inside, true);
    assert.ok(r.sw <= r.iw);
    await context.close();
  });
}

test('the dock says Paused when the phone is plugged in but holding at its charge limit', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15) });
  const read = () => page.evaluate(() => ({ pct: document.getElementById('pct').textContent, big: document.getElementById('battBig').textContent, sub: document.getElementById('battSub').textContent }));
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  assert.deepEqual(await read(), { pct: '80%', big: 'Paused', sub: 'Holding at 80%' });
  await page.evaluate(() => window.setBattery(0.8, true, 1800, true));
  assert.equal((await read()).big, 'Charging', 'and back to Charging when charging resumes');
  await page.evaluate(() => window.setBattery(0.8, false, -1, false));
  assert.deepEqual(await read(), { pct: '80%', big: '', sub: '' }, 'unplugged is not paused, and shows only the percentage');
  await context.close();
});

// ---- Next alarm and Battery details tiles ----
const alarmText = page => page.evaluate(() => ({
  time: document.getElementById('alarmTime').textContent,
  when: document.getElementById('alarmWhen').textContent,
  state: document.getElementById('alarmTile').dataset.state,
  label: document.getElementById('alarmLabel').textContent,
}));
const localMs = (y, m, d, h, min) => new Date(y, m - 1, d, h, min).getTime();

test('the clock takes 60% and the tiles 40%: stacked beside it in landscape, side by side below it in portrait', async () => {
  for (const [w, h] of [[915, 412], [412, 915]]) {
    const { page, context } = await open({ width: w, height: h, time: DAY });
    for (const n of [0]) {
      await page.click(`.dots [data-page="${n}"]`);
      const g = await page.evaluate(() => {
        const r = e => e.getBoundingClientRect();
        const clock = r(document.querySelector('.tile.clock')), tiles = [...document.querySelectorAll('.tiles .page:not([hidden]) .tile:not([hidden])')].map(r);
        return { clock, tiles: tiles.map(t => ({ l: t.left, t: t.top, w: t.width, h: t.height })), cw: clock.width, ch: clock.height, gap: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gap')) };
      });
      assert.equal(g.tiles.length, 2);
      if (w > h) {
        const total = g.cw + g.tiles[0].w;
        assert.ok(Math.abs(g.cw / total - 0.6) < 0.01, `clock is ${(g.cw / total * 100).toFixed(1)}% of the width`);
        assert.ok(Math.abs(g.tiles[0].l - g.tiles[1].l) <= 1 && g.tiles[1].t > g.tiles[0].t, 'tiles are stacked');
        assert.ok(Math.abs(g.tiles[0].h - g.tiles[1].h) <= 1, 'equal heights');
      } else {
        const total = g.ch + g.tiles[0].h;
        assert.ok(Math.abs(g.ch / total - 0.6) < 0.01, `clock is ${(g.ch / total * 100).toFixed(1)}% of the height`);
        assert.ok(Math.abs(g.tiles[0].t - g.tiles[1].t) <= 1 && g.tiles[1].l > g.tiles[0].l, 'tiles are side by side');
        assert.ok(Math.abs(g.tiles[0].w - g.tiles[1].w) <= 1, 'equal widths');
      }
    }
    await context.close();
  }
});

test('Next alarm shows the time and how long until it rings', async () => {
  const { page, context } = await open({ time: DAY, init: hostStub });
  await page.evaluate(ms => window.setNextAlarm(ms), localMs(2026, 11, 18, 7, 0));
  assert.deepEqual(await alarmText(page), { time: '07:00', when: 'in 18h 45m', state: 'ready', label: 'Next alarm' });
  await context.close();
});

test('Next alarm follows the 12-hour setting and counts down as time passes', async () => {
  const { page, context } = await open({ time: DAY, init: hostStub, settings: { hour12: true } });
  await page.evaluate(ms => window.setNextAlarm(ms), localMs(2026, 11, 18, 7, 0));
  assert.match((await alarmText(page)).time, /^7:00\s*AM$/);
  await page.clock.runFor(61000);
  assert.equal((await alarmText(page)).when, 'in 18h 44m', '18h 43m 59s rounds up');
  await context.close();
});

test('Next alarm names the weekday when the alarm is more than a day away', async () => {
  const { page, context } = await open({ time: DAY, init: hostStub });
  await page.evaluate(ms => window.setNextAlarm(ms), localMs(2026, 11, 20, 7, 0));
  assert.equal((await alarmText(page)).when, 'in 2d 18h \u00b7 Fri');
  await context.close();
});

test('with no alarm, or one already past, the tile says so quietly', async () => {
  const { page, context } = await open({ time: DAY, init: hostStub });
  assert.deepEqual(await alarmText(page), { time: '--:--', when: 'No alarm set', state: 'none', label: 'Next alarm' });
  await page.evaluate(ms => window.setNextAlarm(ms), localMs(2026, 11, 18, 7, 0));
  await page.evaluate(() => window.setNextAlarm(null));
  assert.equal((await alarmText(page)).when, 'No alarm set');
  await page.evaluate(ms => window.setNextAlarm(ms), localMs(2026, 11, 17, 6, 0));
  assert.equal((await alarmText(page)).when, 'No alarm set', 'an alarm in the past is not shown');
  await context.close();
});

test('in a plain browser the alarm is a labelled sample for tomorrow morning', async () => {
  const { page, context } = await open({ time: DAY });
  const a = await alarmText(page);
  assert.equal(a.state, 'sample');
  assert.equal(a.label, 'Next alarm \u00b7 sample');
  assert.equal(a.time, '07:00');
  assert.equal(a.when, 'in 18h 45m');
  await context.close();
});

const detailsText = page => page.evaluate(() => ({
  big: document.getElementById('detailsBig').textContent,
  sub: document.getElementById('detailsSub').textContent,
  state: document.getElementById('detailsTile').dataset.state,
  label: document.getElementById('detailsLabel').textContent,
}));

test('Battery details shows temperature, voltage and health, in the chosen unit', async () => {
  let o = await open({ time: DAY, init: hostStub });
  await o.page.evaluate(() => window.setBatteryDetails(31.2, 4210, 2));
  assert.deepEqual(await detailsText(o.page), { big: '31\u00b0', sub: '4.21 V \u00b7 Good', state: 'ready', label: 'Battery details' });
  await o.page.click('#settingsBtn');
  await o.page.click('[data-unit="F"]');
  assert.equal((await detailsText(o.page)).big, '88\u00b0', 'Fahrenheit');
  await o.context.close();
});

test('Battery details copes with missing readings', async () => {
  const { page, context } = await open({ time: DAY, init: hostStub });
  assert.deepEqual(await detailsText(page), { big: '\u2013', sub: 'Not available', state: 'waiting', label: 'Battery details' });
  await page.evaluate(() => window.setBatteryDetails(null, 4210, 0));
  assert.equal((await detailsText(page)).sub, '4.21 V');
  await context.close();
});

test('in a plain browser Battery details is a labelled sample', async () => {
  const { page, context } = await open({ time: DAY });
  const d = await detailsText(page);
  assert.equal(d.state, 'sample');
  assert.equal(d.label, 'Battery details \u00b7 sample');
  assert.equal(d.big, '31\u00b0');
  await context.close();
});

// ---- a real finger on a phone: hold anywhere on the battery tile ----
async function finger(page, context) {
  const cdp = await context.newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  return { down: (x, y) => send('touchStart', [[x, y]]), move: (x, y) => send('touchMove', [[x, y]]), up: () => send('touchEnd', []) };
}
const tilePoint = (page, fx, fy) => page.locator('#battTile').boundingBox().then(b => [b.x + b.width * fx, b.y + b.height * fy]);
const elementCentre = (page, selector) => page.locator(selector).boundingBox().then(b => [b.x + b.width / 2, b.y + b.height / 2]);

test('with a finger, holding anywhere on the battery tile starts the charge-up, not only on the ring', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero, touch: true });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  const f = await finger(page, context);
  const spots = {
    'the label': await elementCentre(page, '#battTile .label'),
    'the ring': await elementCentre(page, '#battTile .ring'),
    'the big text': await elementCentre(page, '#battBig'),
    'the small text': await elementCentre(page, '#battSub'),
    'an empty corner': await tilePoint(page, 0.93, 0.93),
    'the top-right corner': await tilePoint(page, 0.93, 0.08),
  };
  for (const [name, [x, y]] of Object.entries(spots)) {
    await f.down(x, y);
    await page.clock.runFor(HOLD + 400);
    assert.notEqual(await pct(page), '82%', `holding on ${name} charges the ring up`);
    await f.up();
    await page.clock.runFor(800);
    assert.equal(await pct(page), '82%', `and letting go after ${name} puts it back`);
  }
  await context.close();
});

test('a normal wobble of the finger does not cancel the hold', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero, touch: true });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  const f = await finger(page, context);
  const [x, y] = await tilePoint(page, 0.5, 0.5);
  await f.down(x, y);
  await page.clock.runFor(600);
  await f.move(x + 6, y + 14);                  // fingers are never perfectly still
  await page.clock.runFor(300);
  await f.move(x - 4, y - 12);
  await page.clock.runFor(HOLD - 900 + 400);
  assert.notEqual(await pct(page), '82%', 'still charging up after a wobble');
  await f.up();
  await context.close();
});

test('sliding the finger well away does cancel it', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 15), init: randomZero, touch: true });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  const f = await finger(page, context);
  const [x, y] = await tilePoint(page, 0.3, 0.5);
  await f.down(x, y);
  await page.clock.runFor(HOLD + 600);
  assert.notEqual(await pct(page), '82%');
  await f.move(x + 90, y + 10);
  await page.clock.runFor(300);
  assert.equal(await pct(page), '82%', 'cancelled');
  await f.up();
  await context.close();
});

for (const hour12 of [false, true]) {
  test(`the alarm time fits its tile at every size (${hour12 ? '12' : '24'}-hour)`, async () => {
    for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
      const { page, context } = await open({ width: w, height: h, time: DAY, init: hostStub, settings: { hour12 } });
      await page.evaluate(ms => window.setNextAlarm(ms), localMs(2026, 11, 18, 10, 55));
      const r = await page.evaluate(() => { const t = document.getElementById('alarmTile'), b = document.getElementById('alarmTime').getBoundingClientRect(), c = t.getBoundingClientRect(), pad = parseFloat(getComputedStyle(t).paddingLeft); return { clipped: t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1, inside: b.left >= c.left + pad - 1 && b.right <= c.right - pad + 1 }; });
      assert.equal(r.clipped, false, `not clipped at ${w}x${h}`);
      assert.equal(r.inside, true, `time inside the tile's padding at ${w}x${h}`);
      await context.close();
    }
  });
}

// ---- the % in the battery ring sits in the middle of the circle ----
for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
  test(`with the Mono font the % is centred in the battery ring at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY, settings: { font: 'mono' } });
    await page.evaluate(() => window.setBattery(0.82, true, 2280));
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    const r = await page.evaluate(() => {
      const ring = document.querySelector('.ring'), circle = ring.querySelector('.track').getBoundingClientRect(), b = document.getElementById('pct');
      const box = ring.getBoundingClientRect(), cs = getComputedStyle(b);
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const m = ctx.measureText(b.textContent);
      const range = document.createRange(); range.selectNodeContents(b);
      const t = range.getBoundingClientRect();
      const inkCx = t.left + (m.actualBoundingBoxLeft * -1 + m.actualBoundingBoxRight) / 2;
      const inkCy = t.top + t.height / 2 + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2 - (m.fontBoundingBoxDescent - m.fontBoundingBoxAscent) / 2;
      return { square: Math.abs(box.width - box.height) < 0.5, dx: inkCx - (circle.left + circle.width / 2), dy: inkCy - (circle.top + circle.height / 2) };
    });
    assert.equal(r.square, true, 'the ring box is square, so the circle is not off-centre inside it');
    assert.ok(Math.abs(r.dx) <= 1, `% is off the circle's centre sideways by ${r.dx.toFixed(2)}px`);
    assert.ok(Math.abs(r.dy) <= 1.5, `% is off the circle's centre vertically by ${r.dy.toFixed(2)}px`);
    await context.close();
  });
}

// ---- charging speed and charger ----
test('the battery tile says Charging rapidly or slowly and where the power comes from', async () => {
  const { page, context } = await open({ time: DAY });
  const text = () => page.evaluate(() => [document.getElementById('battBig').textContent, document.getElementById('battSub').textContent]);
  await page.evaluate(() => window.setBattery(0.5, true, 1800, true, 'ac', 'fast'));
  assert.deepEqual(await text(), ['Charging rapidly', 'Charger \u00b7 Full in about 30 min']);
  await page.evaluate(() => window.setBattery(0.5, true, 7200, true, 'usb', 'slow'));
  assert.deepEqual(await text(), ['Charging slowly', 'USB \u00b7 Full in about 120 min']);
  await page.evaluate(() => window.setBattery(0.5, true, 1800, true));
  assert.deepEqual(await text(), ['Charging', 'Full in about 30 min'], 'the old four-argument call still works');
  await context.close();
});

test('Charging rapidly and the charger line fit the battery tile at every size', async () => {
  for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
    const { page, context } = await open({ width: w, height: h, time: DAY });
    await page.evaluate(() => window.setBattery(0.82, true, 2280, true, 'wireless', 'fast'));
    await page.evaluate(() => document.fonts.ready);
    const r = await page.evaluate(() => {
      const t = document.getElementById('battTile'), c = t.getBoundingClientRect();
      const inside = ['battBig', 'battSub'].every(id => { const b = document.getElementById(id).getBoundingClientRect(); return b.left >= c.left && b.right <= c.right && b.bottom <= c.bottom; });
      return { clipped: t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1, inside };
    });
    assert.equal(r.clipped, false, `not clipped at ${w}x${h}`);
    assert.equal(r.inside, true, `text inside its tile at ${w}x${h}`);
    await context.close();
  }
});

// ---- swipe up from the bottom to leave, like closing an app ----
for (const [w, h] of [[915, 412], [412, 915]]) {
  test(`swiping up from the lower part of the screen leaves the dock at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY, init: hostStub, touch: true });
    const f = await finger(page, context);
    const x = Math.round(w / 2);
    await f.down(x, h - 10);
    await f.move(x, h - 40);
    assert.equal(await exits(page), 0, 'a short drag is not enough');
    await f.move(x + 8, h - 100);
    await f.up();
    assert.equal(await exits(page), 1, 'a long upward swipe leaves');
    await context.close();
  });

  test(`other gestures do not leave the dock at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY, init: hostStub, touch: true });
    const f = await finger(page, context);
    // starting high on the screen
    await f.down(Math.round(w / 2), Math.round(h * 0.3)); await f.move(Math.round(w / 2), 5); await f.up();
    // a sideways swipe from the bottom
    await f.down(Math.round(w * 0.8), h - 20); await f.move(Math.round(w * 0.2), h - 60); await f.up();
    // a downward drag
    await f.down(Math.round(w / 2), h - 150); await f.move(Math.round(w / 2), h - 10); await f.up();
    assert.equal(await exits(page), 0);
    await context.close();
  });
}

test('swiping up does nothing in a plain browser, and not while Settings is open', async () => {
  let o = await open({ time: DAY, touch: true });
  let f = await finger(o.page, o.context);
  await f.down(450, 400); await f.move(450, 200); await f.up();
  assert.equal(await o.page.isVisible('#settingsBtn'), true, 'nothing happened');
  await o.context.close();
  o = await open({ time: DAY, init: hostStub, touch: true });
  await o.page.click('#settingsBtn');
  f = await finger(o.page, o.context);
  await f.down(450, 400); await f.move(450, 200); await f.up();
  assert.equal(await exits(o.page), 0, 'Settings is open');
  await o.context.close();
});

// ---- the dock sits centred even when the phone's camera cutout takes room on one side ----
for (const [w, h] of [[915, 412], [800, 360]]) {
  test(`a camera cutout on one side gives equal margins on both sides at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY });
    await page.evaluate(() => document.documentElement.style.setProperty('--inset-l', '90px'));   // what env(safe-area-inset-left) is on a phone with the cutout on the left
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    const m = await page.evaluate(() => {
      const c = document.querySelector('.tile.clock').getBoundingClientRect(), t = [...document.querySelectorAll('.tiles .page:not([hidden]) .tile:not([hidden])')].map(e => e.getBoundingClientRect());
      return { left: c.left, right: innerWidth - Math.max(...t.map(r => r.right)), pillsRight: innerWidth - document.querySelector('.pills').getBoundingClientRect().right };
    });
    assert.ok(Math.abs(m.left - m.right) <= 1, `left margin ${m.left.toFixed(1)}px, right margin ${m.right.toFixed(1)}px`);
    assert.ok(Math.abs(m.pillsRight - m.right) <= 1, 'the bottom buttons line up with the tiles');
    assert.ok(m.left >= 90, 'and it still clears the cutout');
    const fit = await page.evaluate(() => { const c = document.querySelector('.tile.clock').getBoundingClientRect(), t = document.querySelector('.time').getBoundingClientRect(); return { inside: t.left >= c.left && t.right <= c.right }; });
    assert.equal(fit.inside, true, 'the clock digits stay inside their tile');
    await page.evaluate(() => { document.documentElement.style.setProperty('--inset-l', '0px'); document.documentElement.style.setProperty('--inset-r', '90px'); });
    const r = await page.evaluate(() => ({ left: document.querySelector('.tile.clock').getBoundingClientRect().left }));
    assert.ok(r.left >= 90, 'a cutout on the right moves the left margin as well');
    await context.close();
  });
}

// ---- unplugged: just the percentage ----
test('unplugged, the battery tile shows only the percentage, centred and a little bigger', async () => {
  for (const [w, h] of [[915, 412], [412, 915], [800, 360], [360, 800]]) {
    const { page, context } = await open({ width: w, height: h, time: DAY });
    await page.evaluate(() => window.setBattery(0.63, false, -1, false));
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    const r = await page.evaluate(() => {
      const tile = document.getElementById('battTile').getBoundingClientRect(), ring = document.querySelector('.ring').getBoundingClientRect();
      const vis = id => { const e = document.getElementById(id); return e.offsetParent !== null && e.getBoundingClientRect().width > 0; };
      return { pct: document.getElementById('pct').textContent, words: vis('battBig') || vis('battSub'), cx: ring.left + ring.width / 2 - (tile.left + tile.width / 2), ringW: ring.width, tileW: tile.width, text: document.getElementById('battTile').textContent.replace(/\s+/g, ' ') };
    });
    assert.equal(r.pct, '63%');
    assert.equal(r.words, false, `no words under the ring at ${w}x${h}`);
    assert.doesNotMatch(r.text, /charging|plug/i, 'no charging text anywhere in the tile');
    assert.ok(Math.abs(r.cx) <= 1.5, `ring centred in the tile (off by ${r.cx.toFixed(1)}px) at ${w}x${h}`);
    assert.ok(r.ringW >= 64, `ring is ${r.ringW}px`);
    await context.close();
  }
});

test('plugging in brings the words back, and unplugging takes them away again', async () => {
  const { page, context } = await open({ time: DAY });
  const words = () => page.evaluate(() => ({ big: document.getElementById('battBig').textContent, shown: document.getElementById('battBig').offsetParent !== null }));
  await page.evaluate(() => window.setBattery(0.63, true, 1800, true));
  assert.deepEqual(await words(), { big: 'Charging', shown: true });
  await page.evaluate(() => window.setBattery(0.63, false, -1, false));
  assert.equal((await words()).shown, false);
  await page.evaluate(() => window.setBattery(0.63, false, -1, true));   // plugged in, holding at the limit
  assert.deepEqual(await words(), { big: 'Paused', shown: true }, 'Paused still has its words');
  await context.close();
});

test('the hidden charge-up effect still shows its words when unplugged, then goes back to just the percentage', async () => {
  const { page, context } = await open({ time: DAY, init: randomZero });
  await page.evaluate(() => window.setBattery(0.63, false, -1, false));
  await press(page, '#battTile'); await page.clock.runFor(HOLD + CHARGE + 100);
  assert.equal(await page.textContent('#battBig'), 'Fully flashed');
  assert.equal(await page.isVisible('#battBig'), true, 'the heading is visible during the effect');
  for (let i = 0; i < 8 && (await agent(page)) !== ''; i++) await page.clock.runFor(500);
  await page.mouse.up();
  assert.equal(await pct(page), '63%');
  assert.equal(await page.isVisible('#battBig'), false, 'back to just the percentage');
  await context.close();
});

// ---- back closes Settings before it leaves the dock ----
test('the back button closes Settings first, and only then asks to leave', async () => {
  const { page, context } = await open({ time: DAY, init: hostStub });
  assert.equal(await page.evaluate(() => typeof window.handleBack), 'function');
  assert.equal(await page.evaluate(() => window.handleBack()), false, 'with Settings closed, back is not handled (the app leaves)');
  await page.click('#settingsBtn');
  assert.equal(await page.isVisible('#settings'), true);
  assert.equal(await page.evaluate(() => window.handleBack()), true, 'with Settings open, back is handled');
  assert.equal(await page.isVisible('#settings'), false, 'and Settings is closed');
  assert.equal(await page.evaluate(() => window.handleBack()), false, 'a second back is not handled, so the app leaves');
  assert.equal(await exits(page), 0, 'the page itself never exits on back');
  await context.close();
});

// A finger from one point to another; cancel = the phone takes the gesture for itself.
const sideSwipe = (page, from, to, { cancel = false, on = 'body' } = {}) => page.evaluate(([from, to, cancel, on]) => {
  const el = document.querySelector(on), at = ([x, y]) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
  const send = (type, p, held) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: held ? [at(p)] : [], changedTouches: [at(p)] }));
  send('touchstart', from, true); send('touchmove', to, true); send(cancel ? 'touchcancel' : 'touchend', to, false);
}, [from, to, cancel, on]);

test('a sideways swipe in Settings and Arrange cards goes back to the dock, once', async () => {
  const { page, context } = await open({ width: 412, height: 915, time: DAY, init: hostStub });
  const shown = () => page.isVisible('#settings');
  for (const [from, to] of [[[5, 400], [150, 410]], [[200, 400], [330, 420]], [[408, 400], [250, 390]]]) {
    await page.click('#settingsBtn');
    await sideSwipe(page, from, to);
    assert.equal(await shown(), false, 'closed by ' + from + ' to ' + to);
    assert.equal(await page.evaluate(() => window.handleBack()), true, 'the phone reporting the same swipe does not also leave the dock');
    await page.clock.runFor(700);
    assert.equal(await page.evaluate(() => window.handleBack()), false, 'a later back does');
  }
  await page.click('#settingsBtn');
  await sideSwipe(page, [200, 300], [210, 700]); assert.equal(await shown(), true, 'scrolling is not back');
  await sideSwipe(page, [200, 400], [90, 400]); assert.equal(await shown(), true, 'the wrong way is not back');
  await sideSwipe(page, [5, 400], [150, 400], { cancel: true }); assert.equal(await shown(), true, 'the phone took the gesture');
  await sideSwipe(page, [100, 400], [300, 400], { on: '#settings input[type=range]' }); assert.equal(await shown(), true, 'moving a slider is not back');
  await page.click('#arrangeOpen');
  await sideSwipe(page, [5, 800], [150, 800]);
  assert.equal(await page.isVisible('#arrange'), false);
  assert.equal(await exits(page), 0);
  await context.close();
});

test('the app hears when Settings opens and closes, and the back arrow is clear of the camera', async () => {
  const { page, context } = await open({ width: 412, height: 915, time: DAY, init: hostStub });
  await page.evaluate(() => { window.heard = []; window.DockHost.settingsOpen = o => window.heard.push(o); });
  await page.click('#settingsBtn');
  const top = sel => page.evaluate(q => document.querySelector(q).getBoundingClientRect().top, sel);
  assert.ok(await top('#settingsClose') >= 56, 'Settings');
  await page.click('#arrangeOpen');
  assert.ok(await top('#arrangeClose') >= 56, 'Arrange cards');
  await page.click('#arrangeClose');
  const heard = await page.evaluate(() => window.heard);
  assert.equal(heard[0], true); assert.equal(heard.at(-1), false);
  await context.close();
});

test('Escape still closes Settings', async () => {
  const { page, context } = await open({ time: DAY });
  await page.click('#settingsBtn');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#settings'), false);
  await context.close();
});

// ---- the Tomorrow tile (page two, beside Battery details) ----
const NET_TOMORROW = { ...NET, forecast: { current: { temperature_2m: 18.4, weather_code: 1 }, daily: { weather_code: [1, 2], temperature_2m_max: [22, 24.4], temperature_2m_min: [14, 17.4], precipitation_probability_max: [10, 60], sunrise: ['2026-11-17T06:41', '2026-11-18T06:42'], sunset: ['2026-11-17T17:12', '2026-11-18T17:05'] } } };
const tomorrow = page => page.evaluate(() => ({ shown: !document.getElementById('tomorrowTile').hidden, text: document.getElementById('tomorrowTile').innerText.replace(/\s+/g, ' ').trim(), single: document.getElementById('page1').classList.contains('single') }));

test('with a forecast, page two has a Weather card beside Battery details', async () => {
  const { page, context } = await open({ time: DAY, net: NET_TOMORROW });
  await waitForTemp(page);
  await page.click('.dots [data-page="1"]');
  const t = await tomorrow(page);
  assert.equal(t.shown, true);
  assert.equal(t.single, false);
  assert.equal(t.text, 'WEATHER · DELHI 18° Mostly clear Rain tomorrow 60% Sunset 17:12');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#page1 .tile:not([hidden]) .label')].map(l => l.textContent.trim().replace(/ · sample$/, ''))), ['Battery details', 'Weather·Delhi']);
  await context.close();
});

test('without a forecast (offline, or no daily data) there is no Weather card and Battery details fills the page', async () => {
  for (const net of [undefined, NET]) {
    const { page, context } = await open({ time: DAY, net });
    if (net) await waitForTemp(page);
    await page.click('.dots [data-page="1"]');
    const t = await tomorrow(page);
    assert.equal(t.shown, false);
    assert.equal(t.single, true);
    const r = await page.evaluate(() => { const tile = document.getElementById('detailsTile').getBoundingClientRect(), tiles = document.querySelector('.tiles').getBoundingClientRect(); return { fills: tile.height >= tiles.height - 2 }; });
    assert.equal(r.fills, true, 'Battery details takes the whole page');
    await context.close();
  }
});

test('Weather follows the temperature unit and the 12 or 24-hour setting', async () => {
  const { page, context } = await open({ time: DAY, net: NET_TOMORROW, settings: { unit: 'F', hour12: true } });
  await waitForTemp(page);
  await page.click('.dots [data-page="1"]');
  assert.equal((await tomorrow(page)).text, 'WEATHER · DELHI 65° Mostly clear Rain tomorrow 60% Sunset 5:12 PM');
  await context.close();
});

test('the Weather card moves on from sunset to the next sunrise as the day passes', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 17, 11), net: NET_TOMORROW });
  await waitForTemp(page);
  await page.click('.dots [data-page="1"]');
  assert.match((await tomorrow(page)).text, /Sunset 17:12$/);
  await page.clock.runFor(3 * 60000);
  assert.match((await tomorrow(page)).text, /Sunrise 06:42$/);
  await context.close();
});

for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
  test(`the Weather card and Battery details both fit, unclipped, at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY, net: NET_TOMORROW, settings: { hour12: true } });
    await waitForTemp(page);
    await page.click('.dots [data-page="1"]');
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    const r = await page.evaluate(() => ['tomorrowTile', 'detailsTile'].map(id => {
      const t = document.getElementById(id);
      const content = t.lastElementChild.getBoundingClientRect(), box = t.getBoundingClientRect();
      return { id, clipped: t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1, inside: content.bottom <= box.bottom && content.right <= box.right + 1 };
    }));
    for (const x of r) { assert.equal(x.clipped, false, `${x.id} is not clipped`); assert.equal(x.inside, true, `${x.id} content is inside`); }
    await context.close();
  });
}

test('the forecast request also asks for tomorrow', async () => {
  const { page, context, weatherRequests } = await open({ time: DAY, net: NET_TOMORROW });
  await waitForTemp(page);
  const req = weatherRequests.find(u => /api\.open-meteo\.com/.test(u));
  assert.match(req, /daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset/);
  assert.match(req, /forecast_days=7/);
  await context.close();
});

// ---- dimming by the room's light (the app reports lux through window.setAmbientLight) ----
const dockDim = page => page.evaluate(() => document.getElementById('dock').classList.contains('dim'));

test('a dark room dims the dock even in the middle of the day, and a bright room brings it back', async () => {
  const { page, context } = await open({ time: DAY });   // 12:15, well outside the dim hours
  assert.equal(await dockDim(page), false);
  await page.evaluate(() => window.setAmbientLight(2));
  assert.equal(await dockDim(page), true);
  await page.evaluate(() => window.setAmbientLight(12));
  assert.equal(await dockDim(page), true, 'in between, it stays dim (no flicker)');
  await page.evaluate(() => window.setAmbientLight(60));
  assert.equal(await dockDim(page), false);
  await page.evaluate(() => window.setAmbientLight(12));
  assert.equal(await dockDim(page), false, 'and stays bright in between');
  await context.close();
});

test('the dark-room setting can be turned off, and Auto-dim off turns all automatic dimming off', async () => {
  let o = await open({ time: DAY, settings: { lightDim: false } });
  await o.page.evaluate(() => window.setAmbientLight(0));
  assert.equal(await dockDim(o.page), false, 'Dim in a dark room is off');
  await o.context.close();
  o = await open({ time: DAY, settings: { autoDim: false } });
  await o.page.evaluate(() => window.setAmbientLight(0));
  assert.equal(await dockDim(o.page), false, 'Auto-dim is off');
  await o.context.close();
});

test('garbage light readings are ignored', async () => {
  const { page, context, problems } = await open({ time: DAY });
  await page.evaluate(() => { for (const v of [NaN, -5, 'dark', null, undefined]) window.setAmbientLight(v); });
  assert.equal(await dockDim(page), false);
  assert.deepEqual(problems, []);
  await context.close();
});

test('pressing Dim or Bright by hand wins until the room changes', async () => {
  const { page, context } = await open({ time: DAY });
  await page.evaluate(() => window.setAmbientLight(1));
  assert.equal(await dockDim(page), true);
  await page.click('#dimBtn');                                      // Bright
  assert.equal(await dockDim(page), false, 'the hand-set Bright holds while the room stays dark');
  await page.evaluate(() => window.setAmbientLight(1.5));
  assert.equal(await dockDim(page), false, 'a reading that changes nothing does not undo it');
  await page.evaluate(() => window.setAmbientLight(80));            // the room lights up
  await page.evaluate(() => window.setAmbientLight(1));             // and goes dark again
  assert.equal(await dockDim(page), true, 'a new change in the room takes over again');
  await context.close();
});

test('Settings has a Dim in a dark room switch, on by default, that is remembered', async () => {
  const { page, context } = await open({ time: DAY });
  await page.click('#settingsBtn');
  assert.equal(await page.getAttribute('#setLight', 'aria-checked'), 'true');
  await page.click('#setLight');
  assert.equal(await page.getAttribute('#setLight', 'aria-checked'), 'false');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('charge-dock-settings')).lightDim), false);
  await page.evaluate(() => window.setAmbientLight(0));
  assert.equal(await dockDim(page), false, 'and it no longer dims for a dark room');
  await context.close();
});

// ---- tap the Next alarm tile to open the Clock app ----
test('tapping the Next alarm tile opens the Clock app, inside the app only', async () => {
  const { page, context } = await open({ time: DAY, init: hostStub });
  const clock = () => page.evaluate(() => window.__clock);
  assert.equal(await page.getAttribute('#alarmTile', 'role'), 'button');
  await page.click('#alarmTile');
  assert.equal(await clock(), 1);
  await page.focus('#alarmTile'); await page.keyboard.press('Enter');
  assert.equal(await clock(), 2, 'the keyboard works too');
  await context.close();
});

test('in a plain browser the alarm tile is not a button and does nothing', async () => {
  const { page, context, problems } = await open({ time: DAY });
  assert.equal(await page.getAttribute('#alarmTile', 'role'), null);
  await page.click('#alarmTile');
  assert.deepEqual(problems, []);
  await context.close();
});

test('a swipe that starts on the alarm tile changes the page and does not open the Clock', async () => {
  const { page, context } = await open({ time: DAY, init: hostStub });
  const b = await page.locator('#alarmTile').boundingBox();
  const y = b.y + b.height / 2;
  await page.mouse.move(b.x + b.width - 15, y); await page.mouse.down(); await page.mouse.move(b.x + 15, y, { steps: 6 }); await page.mouse.up();
  assert.equal(await page.evaluate(() => window.__clock), 0, 'not opened');
  assert.equal(await page.isVisible('#detailsTile'), true, 'the page changed');
  await context.close();
});

// ---- Settings looks and behaves like an Android settings screen ----
test('Settings is a grouped list with a back arrow in the top bar', async () => {
  const { page, context } = await open({ time: DAY });
  await page.click('#settingsBtn');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#settings .gt')].map(h => h.textContent)), ['Appearance', 'Cards', 'Time and weather', 'Battery', 'Night and dimming', 'Effects']);
  assert.equal(await page.getAttribute('#settingsClose', 'aria-label'), 'Back');
  const b = await page.locator('#settingsClose').boundingBox();
  assert.ok(b.width >= 48 && b.height >= 48, `back arrow is ${b.width}x${b.height}`);
  const order = await page.evaluate(() => [...document.querySelectorAll('#settings header > *')].map(e => e.id));
  assert.deepEqual(order, ['settingsClose', 'settingsTitle'], 'arrow first, then the title');
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('settingsTitle')).textTransform), 'none');
  await page.click('#settingsClose');
  assert.equal(await page.isVisible('#settings'), false);
  await context.close();
});

test('every Settings control is in a group, and the groups hold what you expect', async () => {
  const { page, context } = await open({ time: DAY });
  await page.click('#settingsBtn');
  const groups = await page.evaluate(() => [...document.querySelectorAll('#settings .rows')].map(g => [...g.querySelectorAll('.rl')].map(r => r.firstChild.textContent)));
  assert.deepEqual(groups, [
    ['Clock font', 'Theme', 'Accent colour'],
    ['Arrange cards'],
    ['Time format', 'Week starts on', 'Temperature', 'Weather city'],
    ['Charge limit', 'Full by your alarm'],
    ['Auto-dim at night', 'Dim in a dark room', 'Dim brightness', 'Dim from', 'Dim until', 'Wake light'],
    ['Turn down visual effects', 'Hide buttons when idle'],
  ]);
  await context.close();
});

test('Settings uses the system font, not the dock fonts', async () => {
  const { page, context } = await open({ time: DAY });
  await page.click('#settingsBtn');
  const fonts = await page.evaluate(() => ['settingsTitle', 'resetSettings', 'setAuto'].map(id => getComputedStyle(document.getElementById(id)).fontFamily));
  for (const f of fonts) assert.doesNotMatch(f, /Space Mono|Doto/, f);
  assert.match(fonts[0], /Roboto|system-ui/);
  await context.close();
});

test('switches are Material 3 style: outlined and small when off, filled with a bigger thumb when on', async () => {
  const { page, context } = await open({ time: DAY, settings: { autoDim: false } });
  await page.click('#settingsBtn');
  const look = id => page.evaluate(id => { const e = document.getElementById(id), s = getComputedStyle(e), t = getComputedStyle(e, '::after'); return { w: parseFloat(s.width), h: parseFloat(s.height), border: s.borderTopColor, bg: s.backgroundColor, thumb: parseFloat(t.width), on: e.getAttribute('aria-checked') }; }, id);
  const off = await look('setAuto'), on = await look('setLight');
  assert.equal(off.on, 'false'); assert.equal(on.on, 'true');
  assert.ok(off.w >= 52 && off.h >= 32, `track ${off.w}x${off.h}`);
  assert.ok(off.thumb < on.thumb, `thumb grows when on (${off.thumb}px to ${on.thumb}px)`);
  assert.notEqual(off.bg, on.bg, 'the track fills when on');
  assert.equal(on.border, on.bg, 'the on track has no visible outline');
  await context.close();
});

test('pressing a Settings control gives a small tick through the app, and nothing breaks in a plain browser', async () => {
  const { page, context } = await open({ time: DAY, init: () => { window.__ticks = 0; window.DockHost = { exit() {}, openClock() {}, haptic() { window.__ticks++; } }; } });
  await page.click('#settingsBtn');
  await page.click('#setAuto');
  await page.click('[data-font="mono"]');
  assert.equal(await page.evaluate(() => window.__ticks), 2, 'one tick per button press inside Settings');
  await context.close();
  const o = await open({ time: DAY });
  await o.page.click('#settingsBtn'); await o.page.click('#setAuto');
  assert.deepEqual(o.problems, []);
  await o.context.close();
});

// ---- the charge limit on the battery ring ----
const limitMark = page => page.evaluate(() => { const m = document.getElementById('ringLimit'); return { shown: m.style.display !== 'none', turn: m.getAttribute('transform') }; });
const battSub = page => page.evaluate(() => document.getElementById('battSub').textContent);
const fullPill = page => page.evaluate(() => !document.getElementById('fullBtn').hidden);
const limitHost = () => { window.__opened = 0; window.__auto = false; window.DockHost = { exit() {}, openClock() {}, chargeToFull() { window.__opened++; return window.__auto; } }; };

test('with a limit set, the ring shows a mark where it stops and the tile says "To 80%"', async () => {
  const { page, context } = await open({ time: DAY, settings: { chargeLimit: 80 } });
  await page.evaluate(() => window.setBattery(0.63, true, 1800, true, 'ac', ''));
  assert.deepEqual(await limitMark(page), { shown: true, turn: 'rotate(288 50 50)' }, '80 percent is 288 degrees round the ring');
  assert.equal(await battSub(page), 'Charger \u00b7 To 80%');
  await context.close();
});

test('the mark moves with the limit', async () => {
  for (const [limit, turn] of [[50, 'rotate(180 50 50)'], [95, 'rotate(342 50 50)'], [65, 'rotate(234 50 50)']]) {
    const { page, context } = await open({ time: DAY, settings: { chargeLimit: limit } });
    await page.evaluate(() => window.setBattery(0.4, true, 1800, true));
    assert.equal((await limitMark(page)).turn, turn, `limit ${limit}`);
    await context.close();
  }
});

test('no limit shows no mark and the usual time to full', async () => {
  const { page, context } = await open({ time: DAY });
  await page.evaluate(() => window.setBattery(0.63, true, 1800, true));
  assert.equal((await limitMark(page)).shown, false);
  assert.equal(await battSub(page), 'Full in about 30 min');
  await context.close();
});

test('the dock learns the limit when the phone holds below full, and remembers it', async () => {
  const { page, context } = await open({ time: DAY });
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));               // plugged in, holding at 80
  assert.equal(await page.evaluate(() => localStorage.getItem('charge-dock-learned-limit')), '80');
  await page.evaluate(() => window.setBattery(0.5, true, 1800, true));              // next time it charges from 50
  assert.deepEqual(await limitMark(page), { shown: true, turn: 'rotate(288 50 50)' });
  assert.equal(await battSub(page), 'To 80%');
  await page.reload();
  await page.evaluate(() => window.setBattery(0.4, true, 1800, true));
  assert.equal((await limitMark(page)).shown, true, 'still known after the dock is reopened');
  await context.close();
});

test('charging clearly past the learned limit unlearns it', async () => {
  const { page, context } = await open({ time: DAY });
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  await page.evaluate(() => window.setBattery(0.9, true, 600, true));
  assert.equal((await limitMark(page)).shown, false);
  assert.equal(await page.evaluate(() => localStorage.getItem('charge-dock-learned-limit')), null);
  assert.equal(await battSub(page), 'Full in about 10 min');
  await context.close();
});

test('a limit of None ignores what was learned, and a number you set beats it', async () => {
  let o = await open({ time: DAY, settings: { chargeLimit: 100 }, init: () => localStorage.setItem('charge-dock-learned-limit', '80') });
  await o.page.evaluate(() => window.setBattery(0.4, true, 1800, true));
  assert.equal((await limitMark(o.page)).shown, false);
  await o.context.close();
  o = await open({ time: DAY, settings: { chargeLimit: 90 }, init: () => localStorage.setItem('charge-dock-learned-limit', '80') });
  await o.page.evaluate(() => window.setBattery(0.4, true, 1800, true));
  assert.equal((await limitMark(o.page)).turn, 'rotate(324 50 50)');
  await o.context.close();
});

test('unplugged, there is no mark and no words, just the percentage', async () => {
  const { page, context } = await open({ time: DAY, settings: { chargeLimit: 80 } });
  await page.evaluate(() => window.setBattery(0.5, false, -1, false));
  assert.equal((await limitMark(page)).shown, false);
  assert.equal(await battSub(page), '');
  await context.close();
});

test('the mark is on top of the ring and inside the tile at every size', async () => {
  for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
    const { page, context } = await open({ width: w, height: h, time: DAY, settings: { chargeLimit: 80, font: 'mono' } });
    await page.evaluate(() => window.setBattery(0.5, true, 1800, true, 'ac', 'fast'));
    await settled(page);
    const r = await page.evaluate(() => { const t = document.getElementById('battTile'), m = document.getElementById('ringLimit').getBoundingClientRect(), tile = t.getBoundingClientRect(), ring = document.querySelector('.ring').getBoundingClientRect(); return { clipped: t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1, inRing: m.left >= ring.left - 1 && m.right <= ring.right + 1 && m.top >= ring.top - 1 && m.bottom <= ring.bottom + 1, inTile: m.left >= tile.left && m.right <= tile.right }; });
    assert.equal(r.clipped, false, `not clipped at ${w}x${h}`);
    assert.equal(r.inRing, true, `the mark stays on the ring at ${w}x${h}`);
    assert.equal(r.inTile, true);
    await context.close();
  }
});

test('Settings has a Charge limit stepper: Auto, 50% to 95% in fives, None, remembered', async () => {
  const { page, context } = await open({ time: DAY });
  await page.click('#settingsBtn');
  const value = () => page.textContent('#limitValue');
  assert.equal(await value(), 'Auto');
  await page.click('#limitMinus');
  assert.equal(await value(), 'Auto', 'cannot go below Auto');
  await page.click('#limitPlus'); assert.equal(await value(), '50%');
  for (let i = 0; i < 6; i++) await page.click('#limitPlus');
  assert.equal(await value(), '80%');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('charge-dock-settings')).chargeLimit), 80);
  for (let i = 0; i < 6; i++) await page.click('#limitPlus');
  assert.equal(await value(), 'None');
  await page.click('#limitPlus');
  assert.equal(await value(), 'None', 'cannot go past None');
  await page.click('#limitMinus'); assert.equal(await value(), '95%');
  await context.close();
});

test('changing the limit in Settings updates the ring straight away', async () => {
  const { page, context } = await open({ time: DAY });
  await page.evaluate(() => window.setBattery(0.4, true, 1800, true));
  assert.equal((await limitMark(page)).shown, false);
  await page.click('#settingsBtn');
  for (let i = 0; i < 8; i++) await page.click('#limitPlus');   // Auto, 50 ... 85
  assert.equal(await page.textContent('#limitValue'), '85%');
  assert.deepEqual(await limitMark(page), { shown: true, turn: 'rotate(306 50 50)' });
  await context.close();
});

// ---- "Charge to 100%" this time (shows the phone's own notification) ----
test('inside the app the Charge to 100% button appears only while the phone is paused below full', async () => {
  const { page, context } = await open({ time: DAY, init: limitHost });
  assert.equal(await fullPill(page), false, 'no reading yet');
  await page.evaluate(() => window.setBattery(0.5, true, 1800, true));
  assert.equal(await fullPill(page), false, 'charging normally: nothing to lift');
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  assert.equal(await fullPill(page), true, 'paused at 80%');
  assert.equal(await page.textContent('#fullBtn'), 'Charge to 100%');
  await page.evaluate(() => window.setBattery(1, false, -1, true));
  assert.equal(await fullPill(page), false, 'full');
  await page.evaluate(() => window.setBattery(0.8, false, -1, false));
  assert.equal(await fullPill(page), false, 'unplugged');
  await context.close();
});

test('no Charge to 100% button in a plain browser', async () => {
  const { page, context } = await open({ time: DAY });
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  assert.equal(await fullPill(page), false, 'a plain browser cannot show the phone notification');
  await context.close();
});

test('pressing Charge to 100% asks the app to show the notification and says what to tap', async () => {
  const { page, context } = await open({ time: DAY, init: limitHost });
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  await page.click('#fullBtn');
  assert.equal(await page.evaluate(() => window.__opened), 1);
  assert.equal(await battSub(page), 'Tap "Charge to full this time" in the notification');
  assert.equal(await fullPill(page), true, 'still there, so it can be pressed again if the shade closes');
  await page.click('#fullBtn');
  assert.equal(await page.evaluate(() => window.__opened), 2, 'a second press asks again');
  await context.close();
});

test('once charging resumes, the limit mark stays off for the rest of this charge and the button goes', async () => {
  const { page, context } = await open({ time: DAY, settings: { chargeLimit: 80 }, init: limitHost });
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  assert.equal((await limitMark(page)).shown, true, 'the limit is shown while paused');
  await page.click('#fullBtn');
  assert.equal((await limitMark(page)).shown, false, 'no mark for this charge');
  await page.evaluate(() => window.setBattery(0.82, true, 1200, true));     // the user tapped the notification; charging resumed
  assert.equal(await fullPill(page), false);
  assert.equal((await limitMark(page)).shown, false);
  assert.equal(await battSub(page), 'Full in about 20 min', 'and the time to full is back');
  await context.close();
});

test('unplugging ends "charge fully this time": the limit and the button come back next time', async () => {
  const { page, context } = await open({ time: DAY, settings: { chargeLimit: 80 }, init: limitHost });
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  await page.click('#fullBtn');
  await page.evaluate(() => window.setBattery(0.8, false, -1, false));    // unplugged
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));     // plugged in, paused again
  assert.equal((await limitMark(page)).shown, true);
  assert.equal(await fullPill(page), true);
  assert.notEqual(await battSub(page), 'Tap "Charge to full this time" in the notification', 'the hint is gone');
  await context.close();
});

test('a hold at 95% or more is the end of a charge, not a limit, so nothing is learned from it', async () => {
  const { page, context } = await open({ time: DAY });
  await page.evaluate(() => window.setBattery(0.98, false, -1, true));
  assert.equal(await page.evaluate(() => localStorage.getItem('charge-dock-learned-limit')), null);
  await page.evaluate(() => window.setBattery(0.5, true, 1800, true));
  assert.equal((await limitMark(page)).shown, false);
  await context.close();
});

test('an old learned limit of 95 or more is ignored', async () => {
  const { page, context } = await open({ time: DAY, init: () => localStorage.setItem('charge-dock-learned-limit', '98') });
  await page.evaluate(() => window.setBattery(0.5, true, 1800, true));
  assert.equal((await limitMark(page)).shown, false);
  await context.close();
});

for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
  test(`the Charge to 100% button sits at the left of the bottom bar without touching the dots or buttons at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY, settings: { chargeLimit: 80 }, init: limitHost });
    await page.evaluate(() => window.setBattery(0.8, false, -1, true));
    await settled(page);
    const r = await page.evaluate(() => { const b = document.getElementById('fullBtn').getBoundingClientRect(), d = document.querySelector('.dots').getBoundingClientRect(), p = document.querySelector('.pills').getBoundingClientRect(), tiles = document.querySelector('.tile.clock').getBoundingClientRect(); return { left: b.left - tiles.left, overlapsDots: b.right > d.left, overlapsPills: b.right > p.left, offScreen: b.right > innerWidth || b.left < 0, h: b.height }; });
    assert.equal(r.overlapsDots, false, 'clear of the page dots');
    assert.equal(r.overlapsPills, false, 'clear of the Night, Dim and Settings buttons');
    assert.equal(r.offScreen, false);
    assert.ok(Math.abs(r.left) <= 1, `lines up with the left edge of the tiles (off by ${r.left.toFixed(1)}px)`);
    assert.ok(r.h >= 24, `tall enough to press (${r.h}px)`);
    await context.close();
  });
}

test('the hidden charge-up effect hides the limit mark while it runs and it comes back after', async () => {
  const { page, context } = await open({ time: DAY, settings: { chargeLimit: 80 }, init: randomZero });
  await page.evaluate(() => window.setBattery(0.5, true, 1800, true));
  assert.equal((await limitMark(page)).shown, true);
  await press(page, '#battTile'); await page.clock.runFor(HOLD + CHARGE + 100);
  assert.equal((await limitMark(page)).shown, false, 'while the ring is full of the effect');
  for (let i = 0; i < 8 && (await agent(page)) !== ''; i++) await page.clock.runFor(500);
  await page.mouse.up();
  assert.equal((await limitMark(page)).shown, true, 'and back afterwards');
  await context.close();
});

// ---- the app presses the phone's button itself (when it has notification access) ----
test('when the app can press the phone\'s button itself, the tile says it is asking, and no notification hint is shown', async () => {
  const { page, context } = await open({ time: DAY, init: limitHost });
  await page.evaluate(() => { window.__auto = true; });
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  await page.click('#fullBtn');
  assert.equal(await page.evaluate(() => window.__opened), 1);
  assert.equal(await battSub(page), 'Asking your phone to charge to full\u2026');
  assert.equal(await fullPill(page), true, 'still there, in case the phone does not respond');
  await page.evaluate(() => window.setBattery(0.8, true, 1200, true));            // the phone resumed charging
  assert.equal(await fullPill(page), false);
  assert.equal(await battSub(page), 'Full in about 20 min');
  await context.close();
});

test('if the automatic press fails, the page falls back to the notification hint', async () => {
  const { page, context } = await open({ time: DAY, init: limitHost });
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  await page.click('#fullBtn');                                                   // __auto is false: the app showed the notification instead
  assert.equal(await battSub(page), 'Tap "Charge to full this time" in the notification');
  await page.evaluate(() => { window.__auto = true; });
  await page.click('#fullBtn');                                                   // now it works
  assert.equal(await battSub(page), 'Asking your phone to charge to full\u2026');
  await context.close();
});

test('the Asking hint goes away when unplugged', async () => {
  const { page, context } = await open({ time: DAY, init: limitHost });
  await page.evaluate(() => { window.__auto = true; });
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  await page.click('#fullBtn');
  await page.evaluate(() => window.setBattery(0.8, false, -1, false));
  await page.evaluate(() => window.setBattery(0.8, false, -1, true));
  assert.notEqual(await battSub(page), 'Asking your phone to charge to full\u2026');
  await context.close();
});

test('with notification access off, Charge to 100% says how to make it one tap, and the words fit', async () => {
  for (const [width, height] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
    const { page, context } = await open({ width, height, time: DAY, init: limitHost });
    await page.evaluate(() => { window.setNotificationAccess(false); window.setBattery(0.8, false, -1, true, 'charger', ''); });
    await page.click('#fullBtn');
    assert.equal(await page.textContent('#battSub'), 'For one tap, turn on Notifications in the app');
    await settled(page);
    const r = await page.evaluate(() => { const s = document.getElementById('battSub').getBoundingClientRect(), t = document.getElementById('battTile').getBoundingClientRect(); return s.bottom <= t.bottom && s.right <= t.right && s.left >= t.left; });
    assert.ok(r, `fits at ${width}x${height}`);
    await page.evaluate(() => { window.setNotificationAccess(true); window.setBattery(0.8, false, -1, true, 'charger', ''); });
    assert.match(await page.textContent('#battSub'), /in the notification/);
    await context.close();
  }
});

// ---- buttons fade out when idle ----
const isQuiet = page => page.evaluate(() => document.getElementById('dock').classList.contains('quiet'));
for (const [w, h] of [[915, 412], [412, 915]]) {
  test(`after 10 idle seconds the buttons go and the cards fill the screen evenly at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, time: DAY });
    const before = await page.locator('#stage').boundingBox();
    await page.clock.runFor(8000);          // 9 seconds since the page opened
    assert.equal(await isQuiet(page), false);
    await page.clock.runFor(2500);
    assert.equal(await isQuiet(page), true);
    await page.waitForTimeout(600);
    const after = await page.locator('#stage').boundingBox();
    assert.ok(after.height > before.height + 90, `${before.height} to ${after.height}`);
    const m = [after.y, h - after.y - after.height, after.x, w - after.x - after.width];
    assert.ok(Math.max(...m) - Math.min(...m) <= 1, 'same margin on every side: ' + m);
    assert.equal(await page.isVisible('#settingsBtn'), false);
    await page.locator('.tile.clock').click();
    assert.equal(await isQuiet(page), false, 'a tap brings them back');
    assert.equal(await page.getAttribute('#redBtn', 'aria-pressed'), 'false', 'and does nothing else');
    await page.locator('.tile.clock').click();
    assert.equal(await page.getAttribute('#redBtn', 'aria-pressed'), 'true', 'the next tap works as usual');
    await context.close();
  });
}

test('buttons stay while Settings or Arrange cards is open, and always when the switch is off', async () => {
  const { page, context } = await open({ time: DAY });
  await page.click('#settingsBtn');
  await page.clock.runFor(30000);
  assert.equal(await isQuiet(page), false);
  await page.click('#setHide');
  await page.click('#settingsClose');
  await page.clock.runFor(60000);
  assert.equal(await isQuiet(page), false);
  assert.equal(await page.isVisible('#settingsBtn'), true);
  await context.close();
});

// ---- now playing ----
const mediaHost = () => { window.__media = []; window.DockHost = { exit() {}, openClock() {}, media(c) { window.__media.push(c); } }; };
test('Now playing shows the song, follows its progress, has working buttons, and goes when the music does', async () => {
  const { page, context, problems } = await open({ time: DAY, init: mediaHost });
  assert.equal(await page.isVisible('#mediaTile'), false);
  await page.evaluate(() => window.setNowPlaying({ title: '<i>Song</i>', artist: 'Band', playing: true, position: 30000, duration: 120000 }));
  await page.evaluate(() => { const p = document.getElementById('mediaTile').closest('.page'); document.querySelector(`.dots [data-page="${p.id.slice(4)}"]`).click(); });
  assert.equal(await page.textContent('#mediaTitle'), '<i>Song</i>');
  const width = () => page.evaluate(() => parseFloat(document.getElementById('mediaFill').style.width));
  assert.equal(Math.round(await width()), 25);
  await page.clock.runFor(6000);
  assert.ok(await width() >= 29, 'moves on: ' + await width());
  for (const id of ['mediaPrev', 'mediaPlay', 'mediaNext']) await page.click('#' + id);
  assert.deepEqual(await page.evaluate(() => window.__media), ['previous', 'toggle', 'next']);
  await page.evaluate(() => window.setNowPlaying({ title: 'Song', artist: '', playing: false, position: -1, duration: -1 }));
  assert.equal(await page.getAttribute('#mediaPlay', 'aria-label'), 'Play');
  await page.evaluate(() => window.setNowPlaying(null));
  assert.equal(await page.isVisible('#mediaTile'), false);
  assert.deepEqual(problems, []);
  await context.close();
});

// ---- This week with weather ----
test('This week shows the forecast for today and the days ahead, in the chosen unit', async () => {
  const net = { ...NET, forecast: { current: { temperature_2m: 18, weather_code: 1 }, daily: { time: ['2026-11-17', '2026-11-18'], weather_code: [1, 61], temperature_2m_max: [22, 10], temperature_2m_min: [14, 5] } } };
  const { page, context } = await open({ time: DAY, net });
  await waitForTemp(page);
  const cells = () => page.evaluate(() => [...document.querySelectorAll('#week > div')].map(d => { const w = d.querySelector('.wx'); return w ? w.querySelector('svg').getAttribute('aria-label') + ' ' + w.textContent : ''; }));
  assert.deepEqual(await cells(), ['', 'Mostly clear 22\u00b0 14\u00b0', 'Rain 10\u00b0 5\u00b0', '', '', '', '']);
  await page.click('#settingsBtn'); await page.click('#settings [data-unit="F"], #settings button:text-is("\u00b0F")');
  assert.equal((await cells())[2], 'Rain 50\u00b0 41\u00b0');
  await context.close();
});

// ---- full by your alarm ----
const nightHost = () => { window.__presses = 0; window.__works = true; window.__opened = 0; window.DockHost = { exit() {}, openClock() {}, chargeToFull() { window.__opened++; return false; }, pressChargeToFull() { window.__presses++; return window.__works; } }; };
test('Full by your alarm waits at the limit, lifts it 65 minutes before, once, and never opens anything', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 5, 0), settings: { fullByAlarm: true, chargeLimit: 80 }, init: nightHost });
  await page.evaluate(() => { window.setNotificationAccess(true); window.setNextAlarm(new Date(2026, 10, 17, 6, 30).getTime()); window.setBattery(.8, false, -1, true, 'ac', ''); });
  assert.match(await page.textContent('#battSub'), /full by 06:30/);
  await page.clock.runFor(20 * 60000);
  assert.equal(await page.evaluate(() => window.__presses), 0, '05:20 is too early');
  await page.clock.runFor(6 * 60000);
  assert.equal(await page.evaluate(() => window.__presses), 1, 'pressed at 05:25');
  assert.match(await page.textContent('#battSub'), /No answer|Asking/);
  await page.evaluate(() => window.setBattery(.81, true, 1800, true, 'ac', ''));
  await page.clock.runFor(10 * 60000);
  assert.equal(await page.evaluate(() => window.__presses), 1);
  assert.equal(await page.evaluate(() => window.__opened), 0);
  await context.close();
});

test('Full by your alarm tries again every five minutes if the button is not there, and stays out of it when off or without access', async () => {
  for (const [on, access, least, most] of [[true, true, 2, 4], [false, true, 0, 0], [true, false, 0, 0]]) {
    const { page, context } = await open({ time: new Date(2026, 10, 17, 5, 30), settings: { fullByAlarm: on, chargeLimit: 80 }, init: nightHost });
    await page.evaluate(a => { window.__works = false; window.setNotificationAccess(a); window.setNextAlarm(new Date(2026, 10, 17, 6, 30).getTime()); window.setBattery(.8, false, -1, true, 'ac', ''); }, access);
    await page.clock.runFor(14 * 60000);
    const n = await page.evaluate(() => window.__presses);
    assert.ok(n >= least && n <= most, `${on}/${access}: ${n}`);
    await context.close();
  }
});

test('if the phone does not react to Charge to 100%, the card says so after a minute', async () => {
  const { page, context } = await open({ time: DAY, init: limitHost });
  await page.evaluate(() => { window.__auto = true; window.setBattery(.8, false, -1, true, 'ac', ''); });
  await page.click('#fullBtn');
  assert.match(await page.textContent('#battSub'), /Asking your phone/);
  await page.clock.runFor(80000);
  assert.match(await page.textContent('#battSub'), /No answer from your phone yet/);
  await context.close();
});

// ---- wake light ----
const lightHost = () => { window.__light = []; window.DockHost = { exit() {}, openClock() {}, setBrightness(l) { window.__light.push(l); } }; };
test('the wake light rises before the alarm, survives the alarm ringing, and hands brightness back', async () => {
  const { page, context } = await open({ time: new Date(2026, 10, 17, 6, 0), settings: { wakeLight: true }, init: lightHost });
  await page.evaluate(() => window.setNextAlarm(new Date(2026, 10, 17, 6, 30).getTime()));
  const st = () => page.evaluate(() => ({ dawn: +document.getElementById('dawn').style.opacity, last: window.__light.at(-1), dim: document.getElementById('dock').classList.contains('dim') }));
  await page.clock.runFor(8 * 60000);
  assert.deepEqual(await st(), { dawn: 0, last: undefined, dim: true });
  await page.clock.runFor(12 * 60000);
  const mid = await st();
  assert.ok(mid.dawn > .4 && mid.dawn < .5 && mid.last > .45 && mid.last < .55, JSON.stringify(mid));
  await page.clock.runFor(10 * 60000 + 6000);
  await page.evaluate(() => window.setNextAlarm(new Date(2026, 10, 18, 6, 30).getTime()));   // it rang: Android moves on to tomorrow's
  await page.clock.runFor(10000);
  let s = await st();
  assert.equal(s.last, 1); assert.equal(s.dim, false);
  await page.clock.runFor(11 * 60000);
  s = await st();
  assert.equal(s.last, -1); assert.equal(s.dawn, 0);
  await context.close();
});

test('the wake light stops if the alarm is cancelled or Dim is pressed, and is off unless turned on', async () => {
  for (const how of ['cancel', 'dim', 'off']) {
    const { page, context } = await open({ time: new Date(2026, 10, 17, 12, 0), settings: { wakeLight: how !== 'off' }, init: lightHost });
    await page.evaluate(() => window.setNextAlarm(new Date(2026, 10, 17, 12, 10).getTime()));
    await page.clock.runFor(6000);
    const last = () => page.evaluate(() => window.__light.at(-1));
    if (how === 'off') assert.equal(await last(), undefined);
    else {
      assert.ok(await last() > .4);
      if (how === 'cancel') await page.evaluate(() => window.setNextAlarm(null)); else await page.click('#dimBtn');
      await page.clock.runFor(6000);
      assert.equal(await last(), -1, how);
    }
    await context.close();
  }
});

// ---- the dot-matrix look ----
const seenDots = page => page.evaluate(() => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).display !== 'none'; };
  return { meter: vis(document.getElementById('meter')), ring: vis(document.getElementById('ringFill').closest('svg')), panels: [...document.querySelectorAll('.time .dots7')].filter(vis).length, lit: [...document.querySelectorAll('.time .dots7')].map(s => s.querySelectorAll('.on').length), hh: document.getElementById('hh').textContent };
});
const kinds = page => page.evaluate(() => { const n = {}; document.querySelectorAll('#meter circle').forEach(c => { const k = c.getAttribute('class'); n[k] = (n[k] || 0) + 1; }); return n; });

test('with the Dot font the clock, cards and battery are dot matrices; Mono and Sans keep plain numbers and the ring', async () => {
  const { page, context, problems } = await open({ time: DAY });
  await page.evaluate(() => window.setBattery(0.5, true, 1800, true, 'ac', 'fast'));
  let s = await seenDots(page);
  assert.equal(s.meter, true); assert.equal(s.ring, false); assert.equal(s.panels, 3);
  assert.ok(s.lit.every(n => n > 1)); assert.match(s.hh, /^\d\d$/, 'the real text stays for screen readers');
  for (const font of ['mono', 'sans']) {
    await page.evaluate(f => { document.documentElement.dataset.font = f; }, font);
    s = await seenDots(page);
    assert.deepEqual([s.meter, s.ring, s.panels], [false, true, 0], font);
  }
  assert.deepEqual(problems, []);
  await context.close();
});

test('the dot meter follows the level, marks the limit, and pulses only while charging', async () => {
  const { page, context } = await open({ time: DAY, settings: { chargeLimit: 80 } });
  await page.evaluate(() => window.setBattery(0.25, true, 1800, true, 'ac', 'fast'));
  const low = await kinds(page);
  assert.ok(low.tip > 0 && low.limit > 0 && low.digit > 0, JSON.stringify(low));
  await page.evaluate(() => window.setBattery(0.75, false, -1, false, '', ''));
  const high = await kinds(page);
  assert.equal(high.tip, undefined); assert.equal(high.limit, undefined, 'no mark when unplugged');
  assert.ok(high.level > 2 * (low.level + low.tip));
  await page.evaluate(() => window.setBattery(1, true, -1, true, 'ac', ''));
  const full = await kinds(page);
  assert.equal(full.edge, undefined, 'full: every rim dot is lit'); assert.equal(full.tip, undefined);
  await context.close();
});

for (const [w, h] of [[915, 412], [800, 360], [412, 915], [360, 800]]) {
  test(`dot panels and the meter stay clear of the labels and inside their tiles at ${w}x${h}`, async () => {
    for (const settings of [{ hour12: false }, { hour12: true }]) {
      const { page, context } = await open({ width: w, height: h, time: new Date(2026, 10, 17, 22, 48), settings: { ...settings, autoDim: false } });
      await page.evaluate(() => { window.setBattery(1, true, 1800, true, 'ac', 'fast'); window.setNextAlarm(Date.now() + 3600000 * 13); window.setBatteryDetails(38.8, 4210, 2); });
      for (const quiet of [false, true]) {
        if (quiet) { await page.clock.runFor(11000); await page.waitForTimeout(700); }
        await settled(page);
        const bad = await page.evaluate(() => [...document.querySelectorAll('.dots7, .meter')].filter(e => e.getBoundingClientRect().width).flatMap(e => {
          const r = e.getBoundingClientRect(), tile = e.closest('.tile'), t = tile.getBoundingClientRect(), l = tile.querySelector('.label'), top = l ? l.getBoundingClientRect().bottom : t.top;
          return r.left < t.left || r.right > t.right || r.top < top - 1 || r.bottom > t.bottom ? [tile.id || 'clock', Math.round(r.top - top), Math.round(t.right - r.right), Math.round(t.bottom - r.bottom)].join(' ') : [];
        }));
        assert.deepEqual(bad, [], JSON.stringify(settings) + (quiet ? ' quiet' : ''));
      }
      await context.close();
    }
  });
}

test('the dot meter is centred: round, and symmetrical in its card when unplugged', async () => {
  const { page, context } = await open({ width: 412, height: 915, time: DAY });
  await page.evaluate(() => window.setBattery(0.64, false, -1, false, '', ''));
  await settled(page);
  const r = await page.evaluate(() => { const m = document.getElementById('meter').getBoundingClientRect(), t = document.getElementById('battTile').getBoundingClientRect(); return { sq: Math.abs(m.width - m.height), off: Math.abs((m.left + m.right) / 2 - (t.left + t.right) / 2) }; });
  assert.ok(r.sq < 1 && r.off < 1, JSON.stringify(r));
  await context.close();
});

test('the limit tick on the dot meter is drawn as plain dots, without the outline of the old ring', async () => {
  const { page, context } = await open({ width: 412, height: 915, time: DAY, settings: { chargeLimit: 80 } });
  await page.evaluate(() => window.setBattery(0.27, true, 1800, true, 'ac', 'fast'));
  const r = await page.evaluate(() => [...document.querySelectorAll('#meter circle')].map(c => { const s = getComputedStyle(c); return [s.stroke, parseFloat(s.r)]; }));
  assert.ok(r.every(([stroke, size]) => stroke === 'none' && size <= .5), JSON.stringify(r.find(([a, b]) => a !== 'none' || b > .5)));
  await context.close();
});

test('every flash has its own sound: audible, not clipped, and silent again at the end', async () => {
  const { page, context, problems } = await open();
  const all = await page.evaluate(async () => {
    const out = [];
    for (const f of DockLogic.FLASHES) {
      const ctx = new OfflineAudioContext(1, 44100 * 4, 44100), secs = DockLogic.flashSound(ctx, f), d = (await ctx.startRendering()).getChannelData(0);
      const peak = (a, b) => { let m = 0; for (let i = Math.floor(a * 44100); i < Math.min(d.length, b * 44100); i++) m = Math.max(m, Math.abs(d[i])); return m; };
      out.push({ id: f.id, secs, windup: peak(0, f.windup / 1000), bang: peak(f.windup / 1000, f.windup / 1000 + .3), after: peak(secs + .1, 4) });
    }
    return out;
  });
  for (const s of all) {
    assert.ok(s.windup > .03, `${s.id} wind-up ${s.windup}`);
    assert.ok(s.bang > s.windup && s.bang <= 1, `${s.id} bang ${s.bang}`);
    assert.ok(s.after < .001, `${s.id} ends`);
  }
  assert.deepEqual(problems, []);
  await context.close();
});

test('the flash plays a sound once, only after the ring is full, and cleans up its trail and ring', async () => {
  const { page, context, problems } = await open({ time: DAY, init: () => { Math.random = () => 0; window.__sounds = 0; const A = window.AudioContext; window.AudioContext = class extends A { constructor() { super(); window.__sounds++; } }; } });
  await page.evaluate(() => window.setBattery(0.82, true, 2280));
  await press(page, '#battTile');
  await page.clock.runFor(HOLD + 900);
  assert.equal(await page.evaluate(() => window.__sounds), 0);
  await page.clock.runFor(CHARGE - 900 + 100);
  assert.equal(await page.evaluate(() => window.__sounds), 1);
  await page.clock.runFor(6000);
  assert.equal(await page.evaluate(() => window.__sounds), 1);
  assert.equal(await page.locator('.trail, .star').count(), 0);
  assert.deepEqual(problems, []);
  await page.mouse.up();
  await context.close();
});

test('plugging in plays a dot animation for the charger, once, and it goes away by itself', async () => {
  const { page, context, problems } = await open({ time: DAY });
  await page.evaluate(() => { window.__kinds = []; const f = DockLogic.plugFrame; DockLogic.plugFrame = (k, ...a) => { if (__kinds.at(-1) !== k) __kinds.push(k); return f(k, ...a); }; });
  const kinds = () => page.evaluate(() => __kinds.join()), shown = () => page.isVisible('#plug');
  const set = (...a) => page.evaluate(a => window.setBattery(...a), a);
  await set(.5, true, 1800, true, 'usb', '');
  await page.clock.runFor(1500);
  assert.equal(await shown(), false, 'already plugged in when the dock opens');
  await set(.5, false, -1, false, '', '');
  await set(.5, true, 1800, true, 'ac', '');
  await page.clock.runFor(400);
  await set(.5, true, 1800, true, 'ac', 'fast');           // the phone says so a moment later
  await page.clock.runFor(1000);
  assert.equal(await shown(), true);
  assert.equal(await kinds(), 'fast');
  await page.clock.runFor(3500);
  assert.equal(await shown(), false);
  await set(.5, false, -1, false, '', ''); await set(.5, true, -1, true, 'wireless', '');
  await page.clock.runFor(1000);
  assert.equal(await kinds(), 'fast', 'not again within ten seconds');
  await page.clock.runFor(10000);
  await set(.5, false, -1, false, '', ''); await set(.5, true, -1, true, 'wireless', '');
  await page.clock.runFor(600);
  assert.equal(await kinds(), 'fast,wireless');
  await page.mouse.click(200, 200);
  assert.equal(await shown(), false, 'a tap closes it');
  assert.deepEqual(problems, []);
  await context.close();
});

test('reaching the limit or full plays the done animation, but not while dimmed or with effects turned down', async () => {
  for (const [settings, dim, expected] of [[{ chargeLimit: 80 }, false, true], [{ chargeLimit: 80 }, true, false], [{ chargeLimit: 80, reduceEffects: true }, false, false]]) {
    const { page, context } = await open({ time: DAY, settings });
    await page.evaluate(() => window.setBattery(.8, true, 1800, true, 'ac', ''));
    if (dim) await page.click('#dimBtn');
    await page.evaluate(() => window.setBattery(.8, false, -1, true, 'ac', ''));
    await page.clock.runFor(300);
    assert.equal(await page.isVisible('#plug'), expected, JSON.stringify([settings, dim]));
    await context.close();
  }
});

test('opening the dock while the phone is already charging plays the charger animation once', async () => {
  for (const [first, expected] of [[[.5, true, 1800, true, 'ac', 'fast'], 'fast'], [[.5, true, 1800, true, 'wireless', ''], 'wireless'],
    [[.5, false, -1, false, '', ''], ''], [[.8, false, -1, true, 'ac', ''], ''], [[1, true, -1, true, 'ac', ''], '']]) {
    const { page, context, problems } = await open({ time: DAY, greet: true });
    await page.evaluate(() => { window.__kinds = []; const f = DockLogic.plugFrame; DockLogic.plugFrame = (k, ...a) => { if (__kinds.at(-1) !== k) __kinds.push(k); return f(k, ...a); }; });
    await page.evaluate(a => window.setBattery(...a), first);
    await page.clock.runFor(1500);
    assert.equal(await page.isVisible('#plug'), expected !== '', JSON.stringify(first));
    await page.clock.runFor(4000);
    await page.evaluate(a => window.setBattery(...a), first);
    await page.clock.runFor(15000);
    assert.equal(await page.isVisible('#plug'), false);
    assert.equal(await page.evaluate(() => __kinds.join()), expected, 'once');
    assert.deepEqual(problems, []);
    await context.close();
  }
});
