(function (root) {
  // True between startHour (inclusive) and endHour (exclusive), also across midnight.
  function isNight(date, startHour = 22, endHour = 7) {
    const h = date.getHours();
    return startHour > endHour ? (h >= startHour || h < endHour) : (h >= startHour && h < endHour);
  }

  const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']; // index = Date#getDay()
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Seven days for the week that contains `now`. weekStart: 1 = Monday first (default), 0 = Sunday first.
  const isoDay = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function weekStrip(now, weekStart = 1) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const first = new Date(today);
    first.setDate(today.getDate() - ((today.getDay() - weekStart + 7) % 7));
    return DAY_LETTERS.map((_, i) => {
      const d = new Date(first);
      d.setDate(first.getDate() + i);
      const state = d.getTime() === today.getTime() ? 'today' : (d < today ? 'past' : 'future');
      return { iso: isoDay(d), letter: DAY_LETTERS[d.getDay()], name: DAY_NAMES[d.getDay()], day: d.getDate(), state };
    });
  }

  // { hh, mm, suffix } for the big clock. 24-hour pads the hour; 12-hour does not and adds AM/PM.
  function formatTime(date, hour12) {
    const pad = n => String(n).padStart(2, '0');
    const h = date.getHours(), mm = pad(date.getMinutes());
    if (!hour12) return { hh: pad(h), mm, suffix: '' };
    return { hh: String(h % 12 === 0 ? 12 : h % 12), mm, suffix: h < 12 ? 'AM' : 'PM' };
  }

  // level: 0..1, or -1 / NaN when unknown. secsToFull: seconds, or -1 when unknown.
  // pluggedIn: true when a charger is connected, even if the battery is not taking charge (a phone holding at its
  // charge limit). It defaults to `charging`, so the older three-argument call behaves as before.
  // The phone decides whether it is charging rapidly or slowly (the app passes 'fast', 'slow', 'normal' or ''), and the
  // dock uses the same words as the phone's own lock screen.
  const SOURCES = { ac: 'Charger', usb: 'USB', wireless: 'Wireless', dock: 'Dock' };

  // The charge limit (a phone that stops at 80%). Android does not tell apps the limit, so the dock either takes the number
  // you set in Settings or learns it: when the phone is plugged in but not charging, below full, it is holding at its limit.
  // The setting is 0 (Auto: use what it learned), 50 to 95 in steps of 5, or 100 (None: no limit).
  const LIMIT_STEPS = [0, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100];
  const limitLabel = setting => (setting === 0 ? 'Auto' : setting >= 100 ? 'None' : setting + '%');
  const effectiveLimit = (setting, learned) => {
    if (setting >= 100) return null;
    if (setting >= 50 && setting <= 95) return setting;
    return Number.isInteger(learned) && learned >= 50 && learned <= 94 ? learned : null;   // a hold at 95 or more is the end of a charge, not a limit
  };
  // What the dock has learned the limit to be, after a battery reading. Holding below full while plugged in teaches it;
  // charging clearly past it unteaches it (you lifted the limit, or the pause was only for tonight).
  const learnLimit = (learned, level, charging, pluggedIn) => {
    if (!Number.isFinite(level) || level < 0) return learned;
    const pct = Math.round(Math.min(level, 1) * 100);
    if (pluggedIn && !charging && pct >= 50 && pct < 95) return pct;
    if (charging && Number.isInteger(learned) && pct > learned + 1) return null;
    return learned;
  };

  function batteryText(level, charging, secsToFull, pluggedIn = charging, source = '', speed = '', limit = null) {
    const known = Number.isFinite(level) && level >= 0;
    const pct = known ? Math.round(Math.min(level, 1) * 100) + '%' : '--%';
    if (!charging && pluggedIn) {
      if (known && level >= 1) return { pct, big: 'Full', sub: 'Fully charged' };
      return { pct, big: 'Paused', sub: known ? 'Holding at ' + pct : 'Charging is paused' };
    }
    if (!charging) return { pct, big: '', sub: '' };   // on battery: just the percentage, no words
    const big = speed === 'fast' ? 'Charging rapidly' : speed === 'slow' ? 'Charging slowly' : 'Charging';
    const via = SOURCES[source] ? SOURCES[source] + ' \u00b7 ' : '';   // e.g. "USB · "
    if (!known) return { pct, big, sub: via + 'Level unknown' };
    if (level >= 1) return { pct, big: 'Full', sub: 'Fully charged' };
    // With a limit it will stop short of full, so the time to full would mislead: say where it stops instead.
    if (Number.isFinite(limit) && limit < 100 && level * 100 < limit) return { pct, big, sub: via + 'To ' + limit + '%' };
    if (Number.isFinite(secsToFull) && secsToFull > 0) {
      return { pct, big, sub: via + 'Full in about ' + Math.round(secsToFull / 60) + ' min' };
    }
    return { pct, big, sub: via + 'Time to full unknown' };
  }

  // ---- colour helpers (hex strings are '#rrggbb') ----
  const HEX = /^#[0-9a-f]{6}$/i;
  const parseHex = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const toHex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

  // WCAG relative luminance, 0 (black) to 1 (white).
  function luminance(hex) {
    const [r, g, b] = parseHex(hex).map(c => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // h 0..360, s and l 0..100 to '#rrggbb'.
  function hslToHex(h, s, l) {
    const S = s / 100, L = l / 100, k = n => (n + h / 30) % 12, a = S * Math.min(L, 1 - L);
    const f = n => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return toHex(f(0) * 255, f(8) * 255, f(4) * 255);
  }

  // '#rrggbb' to { h 0..360, s 0..100, l 0..100 }, rounded.
  function hexToHsl(hex) {
    const [r, g, b] = parseHex(hex).map(c => c / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  // Night mode: every surface and text colour is the user's accent colour, very dark for the backgrounds and brighter for
  // the text. A pale or grey accent gives a grey night mode; a strong one gives a strongly tinted one.
  function nightPalette(accent) {
    const { h, s } = hexToHsl(typeof accent === 'string' && HEX.test(accent) ? accent : DEFAULT_ACCENT);
    const k = Math.max(0.15, Math.min(1, s / 80));   // how colourful the accent is
    const c = (sat, light) => hslToHex(h, Math.min(100, sat * k), light);
    return { bg: c(60, 1.5), surface: c(56, 5), surface2: c(57, 8.5), line: c(50, 12), fg: c(80, 55), muted: c(60, 30), accent: c(100, 65) };
  }

  // Is the room dark enough to dim for? Two thresholds, so a reading hovering around one value does not flicker:
  // it turns dark below 5 lux (a bedroom with the lights off) and only turns light again above 20 lux.
  const DARK_BELOW = 5, LIGHT_ABOVE = 20;
  function roomIsDark(wasDark, lux) {
    if (!Number.isFinite(lux) || lux < 0) return !!wasDark;
    if (lux < DARK_BELOW) return true;
    if (lux > LIGHT_ABOVE) return false;
    return !!wasDark;
  }

  // Turns pasted or typed text ('#3399FF', '3399ff', '#39f') into '#rrggbb', or null if it is not a hex colour.
  function parseHexInput(text) {
    if (typeof text !== 'string') return null;
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
    if (!m) return null;
    const h = m[1].toLowerCase();
    return '#' + (h.length === 3 ? h.split('').map(c => c + c).join('') : h);
  }

  // An accent has to stay visible on the tiles. On the dark theme a too-dark colour is lightened;
  // on the light theme a too-pale colour is darkened.
  function visibleAccent(hex, theme = 'dark') {
    if (typeof hex !== 'string' || !HEX.test(hex)) return DEFAULT_ACCENT;
    const rgb = parseHex(hex);
    let out = hex.toLowerCase();
    if (theme === 'light') {
      for (let t = 0.05; luminance(out) > 0.27 && t <= 1.0001; t += 0.05) out = toHex(...rgb.map(c => c * (1 - t)));
    } else {
      for (let t = 0.05; luminance(out) < 0.12 && t <= 1.0001; t += 0.05) out = toHex(...rgb.map(c => c + (255 - c) * t));
    }
    return out;
  }

  // Text colour (black or white) that reads best on top of the accent.
  function onAccent(hex) {
    const L = luminance(hex);
    return 1.05 / (L + 0.05) > (L + 0.05) / 0.05 ? '#ffffff' : '#000000';
  }

  // An hour of the day (0..23) as '22:00', or '10:00 PM' in 12-hour mode.
  function formatHour(hour, hour12) {
    if (!hour12) return String(hour).padStart(2, '0') + ':00';
    return (hour % 12 === 0 ? 12 : hour % 12) + ':00 ' + (hour < 12 ? 'AM' : 'PM');
  }

  // Agents with a classic flash ability, drawn in a stylized way (not exact). Each is one gentle pulse:
  // an orb flies in along `points` ([x%, y%, scale], ending at the centre) during the windup, then the screen
  // goes white for `hold` ms with a rim in the agent's `tint`, then fades over `fade` ms.
  const FLASHES = [
    { id: 'phoenix', agent: 'Phoenix', ability: 'Curveball',     tint: '#ff7a1a', windup: 700, hold: 400, fade: 1600, field: '#84452c', ray: '#ff9d4d', core: '#fff1c4',
      points: [[6, 92], [14, 55], [28, 32], [42, 30], [50, 50]] },                  // curves in
    { id: 'breach',  agent: 'Breach',  ability: 'Flashpoint',    tint: '#ffb21e', windup: 350, hold: 350, fade: 1400, field: '#74503c', ray: '#ffb84f', core: '#fff3ae',
      points: [[50, 50, 0.2], [50, 50, 2]] },                                       // charges up in place
    { id: 'yoru',    agent: 'Yoru',    ability: 'Blindside',     tint: '#4a7dff', windup: 900, hold: 450, fade: 1800, field: '#2a4590', ray: '#86b6ff', core: '#f1f7ff',
      points: [[94, 86], [66, 18], [34, 72], [50, 50]] },                           // bounces off the walls
    { id: 'skye',    agent: 'Skye',    ability: 'Guiding Light', tint: '#4be08a', windup: 550, hold: 400, fade: 1500, field: '#2b7350', ray: '#a2ec86', core: '#fbffc4',
      points: [[-4, 35], [15, 52], [32, 28], [50, 50]] },                           // glides in
    { id: 'kayo',    agent: 'KAY/O',   ability: 'FLASH/drive',   tint: '#2fd0ff', windup: 500, hold: 450, fade: 1700, field: '#2f6a67', ray: '#93e8d6', core: '#fff7a6',
      points: [[50, 108], [50, 50]] },                                              // thrown straight up
    { id: 'hush',    agent: 'Hush',    ability: 'Flashbulb',     tint: '#f02fc0', windup: 850, hold: 400, fade: 1500, field: '#6e1f5e', ray: '#ff78d8', core: '#ffeafb',
      points: [[96, 70], [80, 52], [68, 36], [56, 22], [30, 26], [34, 44], [50, 50]] },   // thrown one way, then steered back sharply
  ];

  // ---- the dot-matrix animations for plugging in and for being done ----
  const PLUG_MS = 3000;
  const SPRITES = {
    fast: ['000011110', '000111100', '000111000', '001111000', '001110000', '011111110', '011111100', '000111000', '000110000', '001110000', '001100000', '011000000', '010000000'],
    ac: ['00100000100', '00100000100', '00100000100', '11111111111', '11111111111', '11111111111', '11111111111', '01111111110', '00111111100', '00011111000', '00000100000', '00000100000', '00000100000'],
    usb: ['00000100000', '00001110000', '00011111000', '00000100000', '00000100111', '01000100111', '11100100111', '01000100010', '01000100010', '00100100100', '00010101000', '00001110000', '00000100000', '00001110000', '00001110000'],
    done: ['0000000000011', '0000000000111', '0000000001110', '1100000011100', '1110000111000', '0111001110000', '0011111100000', '0001111000000', '0000110000000'],
  };
  // Which animation goes with a charger. Speed only matters for a wall charger: that is where fast charging shows.
  const plugKind = (source, speed) => (source === 'wireless' ? 'wireless' : source === 'usb' ? 'usb' : speed === 'fast' ? 'fast' : 'ac');
  // What a new battery reading means, compared with the one before: 'plug', 'done' (full, or stopped at the limit) or ''.
  function chargeEvent(before, now, limit) {
    const known = r => r && Number.isFinite(r.level) && r.level >= 0;
    if (!known(before) || !known(now) || !now.pluggedIn) return '';
    if (!before.pluggedIn) return now.level >= 1 ? '' : 'plug';
    if (now.level >= 1) return before.level < 1 ? 'done' : '';
    return before.charging && !now.charging && Number.isFinite(limit) && now.level * 100 >= limit - 1 ? 'done' : '';
  }
  // One frame on a grid of cols x rows, t from 0 to 1: how bright each dot is (0 is unlit) and whether it has the accent
  // colour. First the charger's own picture, then the battery level rising like liquid behind the number.
  function plugFrame(kind, t, cols, rows, level) {
    const on = new Float32Array(cols * rows), hot = new Uint8Array(cols * rows), cx = (cols - 1) / 2, cy = (rows - 1) / 2;
    const ease = x => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3), far = Math.hypot(cx, cy);
    const put = (x, y, v, accent) => {
      if (x < 0 || y < 0 || x >= cols || y >= rows || v <= 0) return;
      const i = y * cols + x;
      if (!accent || v > on[i]) { on[i] = Math.min(v, 1); hot[i] = accent ? 1 : 0; }
    };
    const each = fn => { for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) fn(x, y, Math.hypot(x - cx, y - cy)); };
    const first = Math.min(1, (.56 - t) / .06), second = Math.min(1, (t - .52) / .06);
    if (first > 0) {
      const p = t / .56;
      if (kind === 'fast') {                                  // streaks shooting up on both sides of a bolt
        for (let x = 0; x < cols; x++) {
          if (Math.abs(x - cx) < 6) continue;
          const seed = Math.abs(Math.sin(x * 12.9898) * 43758.5453) % 1, head = rows * (1.1 - ((p * 2.4 + seed) % 1) * 1.6);
          for (let k = 0; k < 8; k++) put(x, Math.round(head) + k, (1 - k / 8) * first * Math.min(1, p * 5), true);
        }
      } else if (kind === 'usb') {                            // small packets climbing in lanes
        for (let x = Math.round(cx) % 4; x < cols; x += 4) {
          if (Math.abs(x - cx) < 7) continue;
          for (let y = 0; y < rows; y++) if (((y + Math.floor(p * 26) + x * 3) % 9) < 2) put(x, y, .8 * first * Math.min(1, p * 5), true);
        }
      } else if (kind === 'wireless') {                       // ripples from the middle
        each((x, y, d) => { if (d < p * far * 1.7) put(x, y, Math.max(0, Math.cos((d - p * 26) * .8)) * (1 - d / (far * 1.25)) * first, true); });
        each((x, y, d) => { if (d < 2.3) put(x, y, first); });
      } else {                                                // one wave, when the plug goes home or the tick is finished
        const w = (p - (kind === 'done' ? .4 : .45)) / .5;
        if (w > 0) each((x, y, d) => {
          const spoke = kind === 'done' ? Math.pow(Math.abs(Math.cos(Math.atan2(y - cy, x - cx) * 6)), 3) : 1;
          put(x, y, (1 - Math.abs(d - 6 - w * far) / 3) * spoke * first, true);
        });
      }
      const pic = SPRITES[kind];
      if (pic) {
        const ox = Math.round(cx - (pic[0].length - 1) / 2), drop = kind === 'ac' ? Math.round((1 - ease(p / .45)) * (cy + 8)) : 0;
        const oy = Math.round(cy - (pic.length - 1) / 2) + drop;
        pic.forEach((row, y) => [...row].forEach((c, x) => {
          const show = kind === 'done' ? x / row.length < p / .4 : kind === 'usb' ? 1 - y / pic.length < p / .4 : kind === 'fast' ? y / pic.length < p / .2 : true;
          if (c === '1' && show) put(ox + x, oy + y, first);
        }));
      }
    }
    if (second > 0) {
      const up = ease((t - .52) / .3), lv = Math.min(Math.max(level, 0), 1);
      for (let x = 0; x < cols; x++) {
        const top = rows - rows * lv * up + Math.sin(x * .45 + t * 30) * .9 * (lv < 1 ? 1 : 0);
        for (let y = Math.max(0, Math.ceil(top)); y < rows; y++) put(x, y, (y - top < 1.2 ? 1 : .38) * second, true);
      }
      const text = String(Math.round(lv * 100)), one = dotRows(text), size = one[0].length * 2 <= cols - 4 ? 2 : 1;
      const ox = Math.round(cx - (one[0].length * size - 1) / 2), oy = Math.round(cy - (7 * size - 1) / 2);
      for (let y = -1; y <= 7 * size; y++) for (let x = -1; x <= one[0].length * size; x++) {   // a clear border, so the number reads over the liquid
        const i = (oy + y) * cols + ox + x;
        if (oy + y >= 0 && oy + y < rows && ox + x >= 0 && ox + x < cols) on[i] = 0;
      }
      for (let y = 0; y < 7 * size; y++) for (let x = 0; x < one[0].length * size; x++) if (one[Math.floor(y / size)][Math.floor(x / size)] === '1') put(ox + x, oy + y, second);
    }
    return { on, hot };
  }

  // The star of light left behind when a flash bursts: thin rays of uneven length, always the same ones, as an SVG path
  // around 0,0 (longest ray: 100).
  function starRays(count = 34) {
    let d = '';
    for (let i = 0; i < count; i++) {
      const a = (i + .35 * Math.sin(i * 7.3)) / count * 2 * Math.PI, len = 26 + 74 * Math.pow(Math.abs(Math.sin(i * 2.4 + 1)), 1.6), w = .006 + .013 * Math.pow(Math.abs(Math.sin(i * 5.1)), 2);
      const at = (angle, r) => (Math.cos(angle) * r).toFixed(2) + ' ' + (Math.sin(angle) * r).toFixed(2);
      d += 'M0 0L' + at(a - w, len * .55) + 'L' + at(a, len) + 'L' + at(a + w, len * .55) + 'Z';
    }
    return d;
  }

  // Counts per app for the Notifications card. Only app names and counts: never message text.
  function summarizeNotifications(items, maxRows = 3) {
    const cap = n => (n > 99 ? '99+' : String(n));
    const clean = (Array.isArray(items) ? items : [])
      .filter(i => i && typeof i.app === 'string' && i.app.trim() && Number.isFinite(i.count) && Math.floor(i.count) > 0)
      .map(i => ({ app: i.app.trim(), count: Math.floor(i.count) }))
      .sort((a, b) => b.count - a.count || a.app.localeCompare(b.app));
    const total = clean.reduce((sum, i) => sum + i.count, 0);
    return {
      total, totalLabel: cap(total),
      rows: clean.slice(0, maxRows).map(i => ({ ...i, label: cap(i.count) })),
      more: Math.max(0, clean.length - maxRows),
    };
  }

  // ---- cards: the order is the user's; pages are built from it ----
  const CARDS = ['battery', 'alarm', 'notifications', 'details', 'tomorrow', 'media', 'week'];
  const FULL_PAGE = ['week'];   // these take a page to themselves; the others share, two to a page

  // Any stored value to a complete order: unknown and repeated cards dropped, missing ones put back after the card that
  // comes before them by default (so a card added in a later version turns up in a sensible place).
  function normalizeCards(raw) {
    const order = (Array.isArray(raw) ? raw : []).filter((id, i, all) => CARDS.includes(id) && all.indexOf(id) === i);
    CARDS.forEach((id, i) => {
      if (order.includes(id)) return;
      order.splice(i === 0 ? 0 : order.indexOf(CARDS[i - 1]) + 1, 0, id);
    });
    return order;
  }

  // The order, minus cards with nothing to show, as pages: [['battery', 'alarm'], ['details'], ['week']].
  function pagesOf(order, isShown = () => true) {
    const pages = [];
    let open = null;                       // a page with one card and room for another
    for (const id of order.filter(isShown)) {
      if (FULL_PAGE.includes(id)) { pages.push([id]); open = null; }
      else if (open) { open.push(id); open = null; }
      else { open = [id]; pages.push(open); }
    }
    return pages;
  }

  // The dragged card takes the target's place and the ones between shift along.
  function moveCard(order, id, targetId) {
    const from = order.indexOf(id), to = order.indexOf(targetId);
    if (from < 0 || to < 0 || from === to) return order;
    const next = order.slice();
    next.splice(from, 1);
    next.splice(to, 0, id);
    return next;
  }

  // ---- weather (Open-Meteo, no account needed) ----
  const IP_LOCATION_URL = 'https://get.geojs.io/v1/ip/geo.json';   // rough location from the internet connection
  const WEATHER_TEXT = [
    [[0], 'Clear'], [[1], 'Mostly clear'], [[2], 'Partly cloudy'], [[3], 'Overcast'], [[45, 48], 'Fog'],
    [[51, 53, 55, 56, 57], 'Drizzle'], [[61, 63, 65, 66, 67], 'Rain'], [[71, 73, 75, 77], 'Snow'],
    [[80, 81, 82], 'Showers'], [[85, 86], 'Snow showers'], [[95, 96, 99], 'Thunderstorm'],
  ];
  const weatherText = code => { const hit = WEATHER_TEXT.find(([codes]) => codes.includes(code)); return hit ? hit[1] : 'Weather'; };

  // '18°' (rounded, in C or F), or '' when there is no number.
  function formatTemperature(celsius, unit) {
    if (!Number.isFinite(celsius)) return '';
    const r = Math.round(unit === 'F' ? celsius * 9 / 5 + 32 : celsius);
    return (r === 0 ? 0 : r) + '\u00b0';
  }

  const inRange = (v, max) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;
  const forecastUrl = (lat, lon) => 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&current=temperature_2m,apparent_temperature,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&forecast_days=7&timezone=auto';
  const geocodeUrl = name => 'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(name) + '&count=1&language=en&format=json';

  // Tomorrow is the second day of the daily lists. Anything missing or odd means no tomorrow, never a half-filled one.
  const clock = s => { const m = /T(\d{2}):(\d{2})/.exec(typeof s === 'string' ? s : ''); return m ? { h: +m[1], m: +m[2] } : null; };
  function parseDay(daily, i) {
    if (!daily) return null;
    const of = list => (Array.isArray(list) ? list[i] : undefined);
    const maxC = of(daily.temperature_2m_max), minC = of(daily.temperature_2m_min), code = of(daily.weather_code), rain = of(daily.precipitation_probability_max);
    if (!Number.isFinite(maxC) || !Number.isFinite(minC) || !Number.isFinite(code)) return null;
    return { maxC, minC, code, rain: Number.isFinite(rain) ? Math.max(0, Math.min(100, Math.round(rain))) : null, sunrise: clock(of(daily.sunrise)), sunset: clock(of(daily.sunset)) };
  }
  function parseForecast(json) {
    const c = json && json.current;
    if (!(c && Number.isFinite(c.temperature_2m) && Number.isFinite(c.weather_code))) return null;
    const out = { tempC: c.temperature_2m, code: c.weather_code };
    const today = parseDay(json.daily, 0), tomorrow = parseDay(json.daily, 1);
    if (Number.isFinite(c.apparent_temperature)) out.feelsC = c.apparent_temperature;
    const days = parseDays(json.daily);
    return { ...out, ...(today && { today }), ...(tomorrow && { tomorrow }), ...(days && { days }) };
  }
  // The coming days by date, for This week: { '2026-11-18': { maxC, minC, code } }. Days with gaps are left out.
  function parseDays(daily) {
    if (!daily || !Array.isArray(daily.time)) return null;
    const at = (list, i) => (Array.isArray(list) ? list[i] : undefined), days = {};
    daily.time.forEach((date, i) => {
      const maxC = at(daily.temperature_2m_max, i), minC = at(daily.temperature_2m_min, i), code = at(daily.weather_code, i);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && [maxC, minC, code].every(Number.isFinite)) days[date] = { maxC, minC, code };
    });
    return Object.keys(days).length ? days : null;
  }
  // Which small picture goes with a weather code.
  function weatherIcon(code) {
    if (code <= 1) return 'sun';
    if (code === 2) return 'part';
    if (code === 3) return 'cloud';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 95) return 'storm';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    return code >= 51 ? 'rain' : 'cloud';
  }

  // ---- things that happen before the alarm ----
  const WAKE_MINUTES = 20, WAKE_HOLD = 10;
  // The wake light: 0 until 20 minutes before the alarm, rising to 1 at the alarm, and staying there for 10 minutes.
  function wakeLevel(alarmMs, nowMs) {
    if (!Number.isFinite(alarmMs)) return 0;
    const mins = (nowMs - alarmMs) / 60000;
    if (mins < -WAKE_MINUTES || mins >= WAKE_HOLD) return 0;
    return Math.min(1, 1 + mins / WAKE_MINUTES);
  }
  // When to lift the charge limit so the phone is full by the alarm. The last stretch is slow, so allow 2.5 minutes for each
  // percent and 15 to spare: from 80% that is 65 minutes before.
  function topUpAt(alarmMs, level) {
    if (!Number.isFinite(alarmMs) || !Number.isFinite(level) || level < 0 || level >= 1) return null;
    return alarmMs - (Math.round((1 - level) * 100) * 2.5 + 15) * 60000;
  }


  // The Weather card: the temperature now, big; the sky and what it feels like; then lines for today and tomorrow (high / low),
  // rain tomorrow if it is likely, and sunrise and sunset (tomorrow's, once today's sunset has passed). next marks the sun line
  // that comes first from now: the only one shown when there is little room.
  function weatherCard(w, unit, hour12, now) {
    if (!w || !Number.isFinite(w.tempC) || !w.tomorrow) return null;
    const deg = c => formatTemperature(c, unit), range = d => deg(d.maxC) + ' / ' + deg(d.minC);
    const at = x => { const f = formatTime(new Date(2000, 0, 1, x.h, x.m), hour12); return f.hh + ':' + f.mm + (f.suffix ? ' ' + f.suffix : ''); };
    const later = x => x && x.h * 60 + x.m > now.getHours() * 60 + now.getMinutes(), t = w.today, m = w.tomorrow;
    const sun = t && later(t.sunset) ? t : m, setNext = sun === t && !later(t.sunrise);
    const feels = Number.isFinite(w.feelsC) && Math.abs(w.feelsC - w.tempC) >= 2 ? 'feels ' + deg(w.feelsC) : '';      // only when it differs enough to matter
    return {
      big: deg(w.tempC),
      sub: [weatherText(w.code), feels].filter(Boolean).join(' \u00b7 '),
      lines: [t && { text: 'Today ' + range(t) }, { text: 'Tomorrow ' + range(m) },
        Number.isFinite(m.rain) && m.rain >= 30 && { text: 'Rain tomorrow ' + m.rain + '%' },
        sun.sunrise && { text: 'Sunrise ' + at(sun.sunrise), sun: true, next: !setNext }, sun.sunset && { text: 'Sunset ' + at(sun.sunset), sun: true, next: setNext }].filter(Boolean),
    };
  }
  function parseGeocode(json) {
    const r = json && Array.isArray(json.results) ? json.results[0] : null;
    const name = r && typeof r.name === 'string' ? r.name.trim() : '';
    return name && inRange(r.latitude, 90) && inRange(r.longitude, 180) ? { name, lat: r.latitude, lon: r.longitude } : null;
  }
  function parseIpLocation(json) {
    if (!json) return null;
    const lat = parseFloat(json.latitude), lon = parseFloat(json.longitude);
    return inRange(lat, 90) && inRange(lon, 180) ? { name: typeof json.city === 'string' ? json.city.trim() : '', lat, lon } : null;
  }

  // The line on the clock tile, e.g. '18° · Clear · Delhi'. Empty unless there is real weather: nothing is shown offline.
  function weatherLine(weather, unit) {
    if (!weather || !Number.isFinite(weather.tempC)) return '';
    return [formatTemperature(weather.tempC, unit), weatherText(weather.code), weather.name].filter(Boolean).join(' \u00b7 ');
  }

  // ---- next alarm (the phone's real alarm clock, reported by the app) ----
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // { none: true } when there is no upcoming alarm, else its time (in the 12 or 24-hour style), how long until it
  // rings ('in 9h', 'in 2d 9h') and, only when it is more than a day away, the weekday.
  function alarmSummary(triggerMs, nowMs, hour12) {
    if (!Number.isFinite(triggerMs) || !Number.isFinite(nowMs) || triggerMs <= nowMs) return { none: true };
    const at = new Date(triggerMs), t = formatTime(at, hour12);
    const mins = Math.ceil((triggerMs - nowMs) / 60000);
    const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
    const when = mins < 60 ? 'in ' + mins + 'm'
      : d === 0 ? 'in ' + h + 'h' + (m ? ' ' + m + 'm' : '')
      : 'in ' + d + 'd' + (h ? ' ' + h + 'h' : '');
    const startOf = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const daysAway = Math.round((startOf(at) - startOf(new Date(nowMs))) / 86400000);
    return { none: false, hh: t.hh, mm: t.mm, suffix: t.suffix, when, day: daysAway > 1 ? DAY_SHORT[at.getDay()] : '' };
  }

  // ---- battery details: temperature, voltage and health from the phone's battery reading ----
  const HEALTH = { 2: 'Good', 3: 'Hot', 4: 'Dead', 5: 'Overvoltage', 6: 'Fault', 7: 'Cold' };
  const healthText = code => HEALTH[code] || '';
  function batteryDetailsText(tempC, millivolts, health, unit) {
    const big = Number.isFinite(tempC) ? formatTemperature(tempC, unit) : '\u2013';
    const parts = [Number.isFinite(millivolts) ? (millivolts / 1000).toFixed(2) + ' V' : '', healthText(health)].filter(Boolean);
    return { big, sub: parts.length ? parts.join(' \u00b7 ') : (big === '\u2013' ? 'Not available' : '') };
  }

  // The hidden effect: hold the battery tile for holdMs, then the ring charges up over chargeMs.
  const EGG = { holdMs: 2000, chargeMs: 1800 };

  // The percentage shown while the ring charges up: from the real level to 100 over chargeMs.
  function chargePercent(level, elapsedMs, chargeMs) {
    const start = Number.isFinite(level) && level >= 0 ? Math.min(level, 1) * 100 : 0;
    const t = Math.min(Math.max(elapsedMs / chargeMs, 0), 1);
    return Math.round(start + (100 - start) * t);
  }

  // The sound of a flash, made on the spot from tones and noise (no recordings): a wind-up of its own for each one, then a
  // bang and a ringing that fades with the white. Works with any AudioContext; returns how long it lasts in seconds.
  function flashSound(ctx, f, volume = 1) {
    const t0 = ctx.currentTime + .02, up = f.windup / 1000, bang = t0 + up, tail = (f.hold + f.fade) / 1000;
    const out = ctx.createGain(); out.gain.value = .5 * volume; out.connect(ctx.destination);
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 1.5), ctx.sampleRate), data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const env = (at, len, peak, attack = .01) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + Math.min(attack, len * .9)); g.gain.exponentialRampToValueAtTime(.0001, at + len);
      g.connect(out); return g;
    };
    const tone = (type, from, to, at, len, peak, attack) => {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + len);
      o.connect(env(at, len, peak, attack)); o.start(at); o.stop(at + len);
    };
    const hiss = (type, from, to, at, len, peak, attack, q = 1) => {
      const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(); s.buffer = noise; s.loop = true;
      b.type = type; b.Q.value = q; b.frequency.setValueAtTime(from, at); b.frequency.exponentialRampToValueAtTime(to, at + len);
      s.connect(b); b.connect(env(at, len, peak, attack)); s.start(at); s.stop(at + len);
    };
    ({
      phoenix: () => { hiss('bandpass', 300, 2200, t0, up, .7, up * .8); tone('sawtooth', 70, 160, t0, up, .12, up * .7); },            // a roar of fire
      breach: () => { tone('sawtooth', 45, 130, t0, up, .4, up * .8); hiss('lowpass', 120, 900, t0, up, .6, up * .8); },                 // the ground shaking
      yoru: () => { [0, .33, .66].forEach((p, i) => tone('triangle', 900 + i * 260, 500 + i * 200, t0 + up * p, .16, .4)); },             // three bounces
      skye: () => { [0, .4].forEach(p => tone('sine', 900, 2100, t0 + up * p, up * .38, .35, .05)); hiss('highpass', 2500, 5000, t0, up, .1, up * .6); },   // a bird's call
      kayo: () => { [0, .3, .54, .72, .86].forEach(p => tone('square', 1250, 1250, t0 + up * p, .045, .18)); },                         // beeps speeding up
      hush: () => { hiss('bandpass', 5200, 3800, t0, .04, .5, .002, 6); tone('sine', 520, 460, t0, up * .5, .3, .06); tone('sine', 460, 1500, t0 + up * .48, up * .4, .35, .03); tone('triangle', 2600, 2500, t0 + up * .48, .07, .25, .003); },   // a pin click, then a glass hum that bends as it is steered, then a held breath
    }[f.id] || (() => {}))();
    hiss('highpass', 3000, 6000, bang, .07, .6, .001);          // the crack
    hiss('lowpass', 7000, 250, bang, .5, .9, .004);
    tone('sine', 150, 42, bang, .4, .7, .004);
    tone('sine', 3100, 3000, bang, tail, .13, .02);              // ringing ears: two close notes that beat against each other
    tone('sine', 3112, 3009, bang + .03, tail - .03, .09, .02);
    return up + tail;
  }

  // rand is a number in [0, 1). Never returns lastAgent, so the same flash does not come twice in a row.
  function pickFlash(rand, lastAgent) {
    const pool = FLASHES.filter(f => f.agent !== lastAgent);
    const r = Math.min(Math.max(Number.isFinite(rand) ? rand : 0, 0), 0.999999);
    return pool[Math.floor(r * pool.length)];
  }

  const FONTS = ['dot', 'mono', 'sans'];
  const THEMES = ['dark', 'light', 'system'];
  const ACCENTS = ['#d71921', '#ffb25b', '#5be28c', '#4aa3ff', '#f4f3f0'];
  const DEFAULT_ACCENT = '#d71921';
  const DEFAULT_SETTINGS = {
    font: 'dot', theme: 'system', accent: '#d71921', hour12: false, autoDim: true, lightDim: true,
    chargeLimit: 0, dimStart: 22, dimEnd: 7, dimLevel: 30, weekStart: 1, red: false, reduceEffects: false, hideButtons: true, wakeLight: false, fullByAlarm: false, unit: 'C', weatherCity: null,
    cards: CARDS,
  };

  const validCity = c => (c && typeof c.name === 'string' && c.name.trim() && c.name.trim().length <= 60 && inRange(c.lat, 90) && inRange(c.lon, 180)
    ? { name: c.name.trim(), lat: c.lat, lon: c.lon } : null);

  // Turns anything read from storage into a complete, valid settings object.
  function normalizeSettings(raw) {
    const d = DEFAULT_SETTINGS;
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const bool = (v, def) => (typeof v === 'boolean' ? v : def);
    const hour = (v, def) => (Number.isInteger(v) && v >= 0 && v <= 23 ? v : def);
    const level = Number.isFinite(r.dimLevel) ? Math.min(80, Math.max(10, Math.round(r.dimLevel))) : d.dimLevel;
    return {
      font: FONTS.includes(r.font) ? r.font : d.font,
      theme: THEMES.includes(r.theme) ? r.theme : d.theme,
      accent: typeof r.accent === 'string' && HEX.test(r.accent) ? r.accent.toLowerCase() : d.accent,
      hour12: bool(r.hour12, d.hour12),
      autoDim: bool(r.autoDim, d.autoDim),
      lightDim: bool(r.lightDim, d.lightDim),
      chargeLimit: LIMIT_STEPS.includes(r.chargeLimit) ? r.chargeLimit : d.chargeLimit,
      dimStart: hour(r.dimStart, d.dimStart),
      dimEnd: hour(r.dimEnd, d.dimEnd),
      dimLevel: level,
      weekStart: r.weekStart === 0 || r.weekStart === 1 ? r.weekStart : d.weekStart,
      red: bool(r.red, d.red),
      reduceEffects: bool(r.reduceEffects, d.reduceEffects),
      hideButtons: bool(r.hideButtons, d.hideButtons),
      wakeLight: bool(r.wakeLight, d.wakeLight),
      fullByAlarm: bool(r.fullByAlarm, d.fullByAlarm),
      unit: r.unit === 'F' ? 'F' : 'C',
      weatherCity: validCity(r.weatherCity),
      cards: normalizeCards(r.cards),
    };
  }

  // The palette actually shown. A dimmed screen is always dark: a light one would light up the room.
  function resolveTheme(theme, systemDark, dimmed) {
    if (dimmed) return 'dark';
    if (theme === 'system') return systemDark ? 'dark' : 'light';
    return theme === 'light' ? 'light' : 'dark';
  }

  // ---- dot matrix: numbers drawn as lit dots among unlit ones ----
  // Each character is 7 rows, top to bottom; the 1s are lit. The dot before a character's right edge is its spacing.
  const GLYPHS = {
    '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'], '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
    '\u00b0': ['010', '101', '010', '000', '000', '000', '000'], ':': ['0', '0', '1', '0', '1', '0', '0'],
  };
  // The rows for a text ('31\u00b0'), one unlit column between characters, or null if a character has no dots (then it stays text).
  function dotRows(text) {
    const chars = [...String(text).trim().replace(/\u2013/g, '-')];
    if (!chars.length || chars.some(c => !GLYPHS[c])) return null;
    return [0, 1, 2, 3, 4, 5, 6].map(y => chars.map(c => GLYPHS[c][y]).join('0'));
  }
  // The round battery meter: 25 x 25 dots cut to a circle. Each dot is { x, y, kind }: 'off', 'edge' (unlit rim), 'digit',
  // 'level' (lit rim, clockwise from the top), 'tip' (its last few dots, which pulse while charging), 'todo' (still to charge, up to
  // the limit) or 'limit' (the tick where the phone stops).
  const METER = 25;
  function meterDots(level, limit, charging) {
    const known = Number.isFinite(level) && level >= 0, lv = known ? Math.min(level, 1) : 0, mid = (METER - 1) / 2;
    const rows = dotRows(known ? String(Math.round(lv * 100)) : '--'), ox = Math.round((METER - rows[0].length) / 2), oy = 9;
    const out = [], end = lv * 360;
    for (let y = 0; y < METER; y++) for (let x = 0; x < METER; x++) {
      const dx = x - mid, dy = y - mid, d = Math.hypot(dx, dy);
      if (d > mid + .45) continue;
      let kind = 'off';
      if (d > 10.55) {
        const angle = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
        kind = angle < end || lv === 1 ? (charging && lv < 1 && angle > end - 13 ? 'tip' : 'level') : 'edge';
        if (Number.isFinite(limit) && lv < limit / 100) {
          if (kind === 'edge' && angle < limit * 3.6) kind = 'todo';
        }
      }
      if (d > 9.4 && Number.isFinite(limit) && lv < limit / 100) {      // the dots on the line from the middle to the limit: a thin tick
        const a = limit * 3.6 * Math.PI / 180;
        if (Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) < .5 && dx * Math.sin(a) - dy * Math.cos(a) > 0) kind = 'limit';
      }
      if (rows[y - oy] && rows[y - oy][x - ox] === '1') kind = 'digit';
      out.push({ x, y, kind });
    }
    return out;
  }

  const api = { dotRows, meterDots, METER, weatherIcon, wakeLevel, topUpAt, summarizeNotifications, CARDS, FULL_PAGE, normalizeCards, pagesOf, moveCard, isNight, weekStrip, batteryText, formatTime, normalizeSettings, DEFAULT_SETTINGS, FONTS, ACCENTS, hslToHex, hexToHsl, luminance, visibleAccent, onAccent, parseHexInput, resolveTheme, nightPalette, roomIsDark, LIMIT_STEPS, limitLabel, effectiveLimit, learnLimit, formatHour, THEMES, FLASHES, pickFlash, flashSound, starRays, PLUG_MS, plugKind, chargeEvent, plugFrame, EGG, chargePercent, weatherText, formatTemperature, parseForecast, weatherCard, parseGeocode, parseIpLocation, forecastUrl, geocodeUrl, weatherLine, IP_LOCATION_URL, alarmSummary, batteryDetailsText, healthText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DockLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
