// Makes the Google Play listing images from the real dock page, into store/:
//   icon-512.png               the 512 x 512 app icon
//   feature-graphic-1024x500.png
//   screenshots/*.png          phone screenshots (2:1 portrait, plus one landscape)
// Run from the repo root:  NODE_PATH=$(npm root -g) node tools/make-store-assets.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const PAGE = 'file://' + path.join(ROOT, 'web', 'index.html');
const FONTS = 'file://' + path.join(ROOT, 'web', 'fonts', 'fonts.css');
const OUT = path.join(ROOT, 'store');
fs.mkdirSync(path.join(OUT, 'screenshots'), { recursive: true });

// A fixed evening, before auto-dim starts, and made-up weather, so the pictures never show anyone's real city.
const WHEN = new Date(2026, 10, 30, 20, 48);
const weatherRoutes = async context => {
  await context.route(u => /geojs|open-meteo/.test(u.toString()), route => {
    const url = route.request().url();
    const body = /geojs/.test(url)
      ? { latitude: '38.72', longitude: '-9.14', city: 'Lisbon' }
      : { current: { temperature_2m: 21.4, weather_code: 0 }, daily: { time: [30, 1, 2, 3, 4, 5, 6].map((d, i) => (i ? '2026-12-0' : '2026-11-') + d), weather_code: [0, 2, 3, 61, 2, 1, 0], temperature_2m_max: [22, 24, 21, 18, 19, 20, 22], temperature_2m_min: [14, 17, 13, 11, 10, 11, 12], precipitation_probability_max: [5, 40], sunrise: ['2026-11-30T07:24', '2026-12-01T07:25'], sunset: ['2026-11-30T17:21', '2026-12-01T17:20'] } };
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
};

async function openDock(browser, { width, height, scale, settings = {}, page: pageIndex = 0, media = false }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: 'dark' });
  await weatherRoutes(context);
  await context.addInitScript(s => { try { localStorage.setItem('charge-dock-settings', JSON.stringify(s)); } catch (e) {} Math.random = () => 0.5; }, { autoDim: false, ...settings });
  const page = await context.newPage();
  await page.clock.install({ time: WHEN });
  await page.goto(PAGE);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    greeted = true;   // no opening animation in the pictures
    window.setBattery(0.82, true, 2280, true, 'ac', 'fast');
    window.setNextAlarm(new Date(2026, 10, 30 + 1, 6, 30).getTime());
    window.setBatteryDetails(31.2, 4210, 2);
  });
  await page.clock.runFor(2500);   // let the weather line arrive and the page settle
  if (media) await page.evaluate(() => window.setNowPlaying({ title: 'Evening Tides', artist: 'The Lanterns', playing: true, position: 74000, duration: 212000 }));   // a made-up song
  if (pageIndex) await page.click(`.dots [data-page="${pageIndex}"]`);
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect && a.effect.getTiming().iterations !== Infinity).map(a => a.finished)));
  await page.clock.runFor(400);
  return { page, context };
}

async function shot(browser, file, opts, after) {
  const { page, context } = await openDock(browser, opts);
  if (!after) { await page.clock.runFor(11000); await page.waitForTimeout(700); }   // the usual look: the buttons have faded out
  if (after) await after(page);
  const target = path.join(OUT, file);
  await page.screenshot({ path: target });
  await context.close();
  console.log('wrote', path.relative(ROOT, target));
  return target;
}

// The app icon as drawn by tools/make-icon.py: eleven white hour dots, a red dot at 12, a small colon in the middle.
const iconSvg = size => {
  const C = 54, R = 25, dot = (cx, cy, r, fill) => `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r}" fill="${fill}"/>`;
  const hours = [...Array(12).keys()].map(k => [C + R * Math.sin(k * Math.PI / 6), C - R * Math.cos(k * Math.PI / 6)]);
  const dots = hours.map(([x, y], k) => dot(x, y, k === 0 ? 4.5 : 3.25, k === 0 ? '#D71921' : '#F4F3F0')).join('')
    + dot(C, C - 6, 2.75, '#F4F3F0') + dot(C, C + 6, 2.75, '#F4F3F0');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="15 15 78 78"><rect x="0" y="0" width="108" height="108" fill="#000"/>${dots}</svg>`;
};

(async () => {
  const browser = await chromium.launch();

  // ---- icon ----
  {
    const context = await browser.newContext({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.setContent(`<body style="margin:0;background:#000">${iconSvg(512)}</body>`);
    await page.screenshot({ path: path.join(OUT, 'icon-512.png') });
    await context.close();
    console.log('wrote store/icon-512.png');
  }

  // ---- phone screenshots: 1080 x 2160 (2:1 is the tallest Play accepts) ----
  const portrait = { width: 360, height: 720, scale: 3 };
  await shot(browser, 'screenshots/1-clock-battery-alarm.png', portrait);
  await shot(browser, 'screenshots/2-tomorrow-now-playing.png', { ...portrait, page: 1, media: true, settings: { cards: ['battery', 'alarm', 'tomorrow', 'media', 'details', 'notifications', 'week'] } });
  await shot(browser, 'screenshots/3-this-week.png', { ...portrait, page: 2 });
  await shot(browser, 'screenshots/4-night-mode.png', { ...portrait, settings: { red: true } });
  await shot(browser, 'screenshots/5-night-mode-your-colour.png', { ...portrait, settings: { red: true, accent: '#3399ff' } });
  await shot(browser, 'screenshots/6-light-theme.png', { ...portrait, settings: { theme: 'light' } });
  await shot(browser, 'screenshots/7-settings.png', portrait, async page => { await page.click('#settingsBtn'); await page.clock.runFor(500); });
  const landscape = await shot(browser, 'screenshots/8-landscape-bedside.png', { width: 720, height: 360, scale: 3 });

  // ---- feature graphic: 1024 x 500 ----
  {
    const shotData = fs.readFileSync(landscape).toString('base64');
    const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${FONTS}">
<style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1024px; height: 500px; background: #050506; color: #f4f3f0; font-family: "Space Mono", monospace; display: grid; grid-template-columns: 1fr 520px; align-items: center; overflow: hidden; }
  .text { padding: 0 0 0 64px; }
  h1 { font-family: "Doto", monospace; font-weight: 700; font-variation-settings: "ROND" 100; font-size: 84px; line-height: .95; text-transform: uppercase; letter-spacing: -.01em; }
  h1 b { color: #d71921; }
  p { margin-top: 22px; color: #8c8b92; font-size: 20px; line-height: 1.45; max-width: 380px; }
  .phone { margin-right: 44px; border-radius: 28px; border: 2px solid #26262a; background: #000; padding: 10px; box-shadow: 0 30px 80px rgba(215, 25, 33, .18); }
  .phone img { display: block; width: 100%; border-radius: 20px; }
</style>
<div class="text"><h1>Charge<br><b>Dock</b></h1><p>A calm bedside dock for your phone: big clock, battery, next alarm and weather.</p></div>
<div class="phone"><img src="data:image/png;base64,${shotData}"></div>`;
    const tmp = path.join(os.tmpdir(), 'charge-dock-feature.html');
    fs.writeFileSync(tmp, html);
    const context = await browser.newContext({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto('file://' + tmp);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, 'feature-graphic-1024x500.png') });
    await context.close();
    console.log('wrote store/feature-graphic-1024x500.png');
  }

  await browser.close();
})();
