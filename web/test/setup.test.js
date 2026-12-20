// The app's setup page (web/setup.html): the styled replacement for the plain Android screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const URL = 'file://' + path.resolve(__dirname, '..', 'setup.html');
let browser;
test.before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }); });
test.after(async () => { await browser.close(); });

const host = () => {
  window.__calls = [];
  window.SetupHost = {
    openDock() { window.__calls.push('openDock'); },
    openScreenSaverSettings() { window.__calls.push('openScreenSaverSettings'); },
    getKeepOnLockScreen() { return !!window.__keepLock; },
    setKeepOnLockScreen(on) { window.__keepLock = on; window.__calls.push('keepLock:' + on); },
    openNotificationAccess() { window.__calls.push('openNotificationAccess'); },
  };
};

async function open({ width = 412, height = 915, init, settings, colorScheme = 'dark' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme });
  const page = await context.newPage();
  page.setDefaultTimeout(2000);
  const problems = [], external = [];
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('request', r => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:')) external.push(u); });
  if (init) await context.addInitScript(init);
  if (settings !== undefined) await context.addInitScript(v => { try { localStorage.setItem('charge-dock-settings', v); } catch (e) {} }, typeof settings === 'string' ? settings : JSON.stringify(settings));
  await page.goto(URL);
  await page.evaluate(() => document.fonts.ready);
  return { page, context, problems, external };
}

test('loads offline with no errors and the dot-matrix title', async () => {
  const { page, context, problems, external } = await open();
  assert.deepEqual(external, []);
  assert.deepEqual(problems, []);
  assert.equal(await page.textContent('#title'), 'Charge Dock');
  const doto = await page.evaluate(() => document.fonts.load('700 20px Doto').then(f => f.length));
  assert.ok(doto > 0, 'Doto is bundled');
  assert.match(await page.evaluate(() => getComputedStyle(document.getElementById('title')).fontFamily), /Doto/);
  await context.close();
});

test('the buttons ask the app to open the dock and the screen saver settings', async () => {
  const { page, context } = await open({ init: host });
  await page.click('#openDock');
  await page.click('#screenSaver');
  assert.deepEqual(await page.evaluate(() => window.__calls), ['openDock', 'openScreenSaverSettings']);
  await context.close();
});

test('buttons do nothing and raise no error when there is no app around', async () => {
  const { page, context, problems } = await open();
  await page.click('#openDock'); await page.click('#screenSaver');
  assert.deepEqual(problems, []);
  await context.close();
});

for (const [w, h] of [[360, 640], [412, 915], [915, 412], [800, 360]]) {
  test(`fits ${w}x${h}: no sideways overflow, big touch targets`, async () => {
    const { page, context } = await open({ width: w, height: h });
    const r = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth, iw: innerWidth,
      heights: ['openDock', 'screenSaver'].map(id => document.getElementById(id).getBoundingClientRect().height),
    }));
    assert.ok(r.sw <= r.iw, `no sideways overflow (${r.sw} > ${r.iw})`);
    for (const hgt of r.heights) assert.ok(hgt >= 48, `touch target ${hgt}px`);
    await context.close();
  });
}

test('the Open dock button is visible without scrolling on a small phone', async () => {
  const { page, context } = await open({ width: 360, height: 640 });
  const box = await page.locator('#openDock').boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 640, `button at ${Math.round(box.y)}..${Math.round(box.y + box.height)}`);
  await context.close();
});

test('in a plain browser the notification access card is not shown', async () => {
  const { page, context } = await open();
  assert.equal(await page.isVisible('#chargeCard'), false);
  await context.close();
});

test('the Open dock button and the setup card are spaced like the rest of the page', async () => {
  const { page, context } = await open({ width: 412, height: 915 });
  const r = await page.evaluate(() => {
    const q = sel => document.querySelector(sel).getBoundingClientRect();
    return { gap: q('#startCard').top - q('#openDock').bottom, wrap: parseFloat(getComputedStyle(document.querySelector('.wrap')).rowGap) };
  });
  assert.ok(Math.abs(r.gap - r.wrap) <= 1, `gap ${r.gap} vs page gap ${r.wrap}`);
  await context.close();
});

for (const [w, h] of [[412, 915], [360, 640]]) {
  test(`the title keeps clear space above it even if the app reports no status bar inset (${w}x${h})`, async () => {
    const { page, context } = await open({ width: w, height: h });
    const top = await page.evaluate(() => document.getElementById('title').getBoundingClientRect().top);
    assert.ok(top >= 40, `title starts ${top.toFixed(1)}px from the top (needs at least 40)`);
    await context.close();
  });
}

// ---- the front page follows the same theme as the dock ----
const theme = page => page.evaluate(() => document.documentElement.dataset.theme);
const bg = page => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const accent = page => page.evaluate(() => document.documentElement.style.getPropertyValue('--accent').trim());

test('the front page follows the phone by default: dark on a dark phone, light on a light phone', async () => {
  let o = await open({ colorScheme: 'dark' });
  assert.equal(await theme(o.page), 'dark');
  assert.equal(await bg(o.page), 'rgb(5, 5, 6)');
  await o.context.close();
  o = await open({ colorScheme: 'light' });
  assert.equal(await theme(o.page), 'light');
  assert.equal(await bg(o.page), 'rgb(242, 242, 244)');
  await o.context.close();
});

test('the front page uses the theme chosen in the dock settings', async () => {
  let o = await open({ colorScheme: 'dark', settings: { theme: 'light' } });
  assert.equal(await theme(o.page), 'light');
  await o.context.close();
  o = await open({ colorScheme: 'light', settings: { theme: 'dark' } });
  assert.equal(await theme(o.page), 'dark');
  await o.context.close();
});

test('the front page uses the accent colour chosen in the dock settings, with readable button text', async () => {
  const { page, context } = await open({ settings: { accent: '#4aa3ff' } });
  assert.equal(await accent(page), '#4aa3ff');
  const look = await page.evaluate(() => { const s = getComputedStyle(document.getElementById('openDock')); return [s.backgroundColor, s.color]; });
  assert.deepEqual(look, ['rgb(74, 163, 255)', 'rgb(0, 0, 0)'], 'black text on a light blue button');
  await context.close();
});

test('the app can report the phone theme, and that beats the browser media query', async () => {
  const { page, context } = await open({ colorScheme: 'dark' });
  await page.evaluate(() => window.setSystemTheme(false));
  assert.equal(await theme(page), 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(300);
  assert.equal(await theme(page), 'light');
  await context.close();
});

test('the front page tells the app which theme it is showing, so the status bar can match', async () => {
  const { page, context } = await open({ colorScheme: 'light', init: () => { window.__themes = []; window.SetupHost = { setTheme(dark) { window.__themes.push(dark); } }; } });
  assert.deepEqual(await page.evaluate(() => window.__themes), [false]);
  await page.evaluate(() => window.setSystemTheme(true));
  assert.deepEqual(await page.evaluate(() => window.__themes), [false, true]);
  await context.close();
});

test('corrupt saved settings fall back to the device theme without errors', async () => {
  for (const settings of ['{not json', 'null', '{"theme":"neon","accent":"red"}']) {
    const { page, context, problems } = await open({ settings, colorScheme: 'light' });
    assert.deepEqual(problems, [], settings);
    assert.equal(await theme(page), 'light');
    assert.equal(await accent(page), '#d71921');
    await context.close();
  }
});

test('the light front page keeps its text readable', async () => {
  const { page, context } = await open({ colorScheme: 'light' });
  const c = await page.evaluate(() => [getComputedStyle(document.getElementById('title')).color, getComputedStyle(document.querySelector('.card')).backgroundColor]);
  assert.deepEqual(c, ['rgb(16, 16, 18)', 'rgb(255, 255, 255)']);
  await context.close();
});

// ---- keep the dock over the lock screen ----
test('the lock screen card is hidden in a plain browser and shown inside the app', async () => {
  let o = await open();
  assert.equal(await o.page.isVisible('#lockCard'), false);
  await o.context.close();
  o = await open({ init: host });
  assert.equal(await o.page.isVisible('#lockCard'), true);
  assert.equal(await o.page.getAttribute('#keepLock', 'aria-checked'), 'false', 'off by default');
  await o.context.close();
});

test('the lock screen switch tells the app and shows the new state', async () => {
  const { page, context } = await open({ init: host });
  await page.click('#keepLock');
  assert.equal(await page.getAttribute('#keepLock', 'aria-checked'), 'true');
  await page.click('#keepLock');
  assert.equal(await page.getAttribute('#keepLock', 'aria-checked'), 'false');
  assert.deepEqual(await page.evaluate(() => window.__calls), ['keepLock:true', 'keepLock:false']);
  await context.close();
});

test('the lock screen switch starts in the state the app has saved', async () => {
  const { page, context } = await open({ init: () => {
    window.__calls = [];
    window.SetupHost = { openDock() {}, openScreenSaverSettings() {}, getKeepOnLockScreen() { return true; }, setKeepOnLockScreen(on) { window.__calls.push('keepLock:' + on); } };
  } });
  assert.equal(await page.getAttribute('#keepLock', 'aria-checked'), 'true');
  await context.close();
});

test('the lock screen card says the phone stays locked', async () => {
  const { page, context } = await open({ init: host });
  assert.match(await page.textContent('#lockCard'), /stays locked/i);
  assert.match(await page.textContent('#lockCard'), /over the lock screen/i);
  await context.close();
});

for (const [w, h] of [[360, 640], [412, 915], [915, 412]]) {
  test(`the lock screen card fits and has a big enough switch at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, init: host });
    const r = await page.evaluate(() => {
      const card = document.getElementById('lockCard').getBoundingClientRect(), sw = document.getElementById('keepLock').getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, iw: innerWidth, inside: sw.left >= card.left && sw.right <= card.right, w: sw.width, h: sw.height };
    });
    assert.ok(r.sw <= r.iw, 'no sideways overflow');
    assert.equal(r.inside, true, 'the switch is inside the card');
    assert.ok(r.w >= 44 && r.h >= 26, `switch is ${r.w}x${r.h}`);
    await context.close();
  });
}

test('the cards on the front page keep an even gap', async () => {
  const { page, context } = await open({ width: 412, height: 915, init: host });
  const gaps = await page.evaluate(() => {
    const q = s => document.querySelector(s).getBoundingClientRect();
    return [q('#startCard').top - q('#openDock').bottom, q('#lockCard').top - q('#startCard').bottom, q('#chargeCard').top - q('#lockCard').bottom];
  });
  assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1, `gaps differ: ${gaps}`);
  await context.close();
});

// ---- the front page looks like an Android screen ----
test('the front page uses the system font, with only the app name in the dot-matrix type', async () => {
  const { page, context } = await open({ init: host });
  const fonts = await page.evaluate(() => Object.fromEntries(['title', 'openDock', 'screenSaver', 'keepLock'].map(id => [id, getComputedStyle(document.getElementById(id)).fontFamily])));
  assert.match(fonts.title, /Doto/);
  for (const id of ['openDock', 'screenSaver', 'keepLock']) assert.doesNotMatch(fonts[id], /Space Mono|Doto/, `${id}: ${fonts[id]}`);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#startCard h2')).textTransform), 'none');
  await context.close();
});

test('the buttons are big, round Material-style buttons', async () => {
  const { page, context } = await open({ init: host });
  const r = await page.evaluate(() => ['openDock', 'screenSaver'].map(id => { const e = document.getElementById(id), b = e.getBoundingClientRect(); return { id, h: b.height, radius: parseFloat(getComputedStyle(e).borderTopLeftRadius) }; }));
  for (const b of r) { assert.ok(b.h >= 56, `${b.id} is ${b.h}px tall`); assert.ok(b.radius >= 24, `${b.id} corner radius ${b.radius}px`); }
  await context.close();
});

test('the lock screen switch is a Material 3 switch: bigger thumb and a filled track when on', async () => {
  const { page, context } = await open({ init: host });
  const look = () => page.evaluate(() => { const e = document.getElementById('keepLock'), t = getComputedStyle(e, '::after'); return { thumb: parseFloat(t.width), bg: getComputedStyle(e).backgroundColor, w: e.getBoundingClientRect().width }; });
  const off = await look();
  await page.click('#keepLock');
  await page.waitForTimeout(350);
  const on = await look();
  assert.ok(on.thumb > off.thumb, 'thumb grows');
  assert.notEqual(on.bg, off.bg, 'track fills');
  assert.ok(off.w >= 52, `switch is ${off.w}px wide`);
  await context.close();
});

test('pressing a front page button gives a small tick through the app', async () => {
  const { page, context } = await open({ init: () => {
    window.__ticks = 0;
    window.SetupHost = { openDock() {}, openScreenSaverSettings() {}, getKeepOnLockScreen() { return false; }, setKeepOnLockScreen() {}, haptic() { window.__ticks++; } };
  } });
  await page.click('#openDock'); await page.click('#screenSaver'); await page.click('#keepLock');
  assert.equal(await page.evaluate(() => window.__ticks), 3);
  await context.close();
});

// ---- notification access, for pressing the phone's own "Charge to full this time" button ----
test('inside the app the Charge to 100% card is shown, off until the app says access is on', async () => {
  const { page, context } = await open({ init: host });
  assert.equal(await page.isVisible('#chargeCard'), true);
  const status = () => page.evaluate(() => ({ text: document.getElementById('chargeStatus').textContent, state: document.getElementById('chargeStatus').dataset.state }));
  assert.equal((await status()).state, 'unknown');
  await page.evaluate(() => window.setNotificationAccess(true));
  assert.deepEqual(await status(), { text: 'On', state: 'on' });
  await page.evaluate(() => window.setNotificationAccess(false));
  assert.deepEqual(await status(), { text: 'Off', state: 'off' });
  await context.close();
});

test('the Notification access button opens Android\'s page for it', async () => {
  const { page, context } = await open({ init: host });
  await page.click('#notifAccess');
  assert.deepEqual(await page.evaluate(() => window.__calls), ['openNotificationAccess']);
  await context.close();
});

test('the card explains plainly what the access is for and what the app will not do', async () => {
  const { page, context } = await open({ init: host });
  const text = await page.evaluate(() => document.getElementById('chargeCard').innerText.replace(/\s+/g, ' '));
  assert.match(text, /Charge to full this time/);
  assert.match(text, /labels of notification buttons/);
  assert.match(text, /never reads your messages or notification text/);
  assert.match(text, /stores and sends nothing/);
  assert.match(text, /Without access/);
  await context.close();
});

for (const [w, h] of [[360, 640], [412, 915], [915, 412]]) {
  test(`the notification access card fits and its button is big enough at ${w}x${h}`, async () => {
    const { page, context } = await open({ width: w, height: h, init: host });
    const r = await page.evaluate(() => { const c = document.getElementById('chargeCard').getBoundingClientRect(), b = document.getElementById('notifAccess').getBoundingClientRect(), s = document.getElementById('chargeStatus').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, iw: innerWidth, btnInside: b.left >= c.left && b.right <= c.right, statusInside: s.right <= c.right, h: b.height }; });
    assert.ok(r.sw <= r.iw, 'no sideways overflow');
    assert.equal(r.btnInside, true);
    assert.equal(r.statusInside, true);
    assert.ok(r.h >= 48, `button is ${r.h}px tall`);
    await context.close();
  });
}
