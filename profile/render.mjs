import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';

const require = createRequire(import.meta.url);
const here = p => fileURLToPath(new URL(p, import.meta.url));
const cfg = JSON.parse(await readFile(here('./config.json')));
const links = cfg.links.filter(([, href]) => href);
const fontFile = w => readFile(require.resolve(`@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2`));
const fonts = { 400: await fontFile(400), 700: await fontFile(700) };

const sample = !existsSync(here('./data/github.json'));
const data = sample ? sampleData() : JSON.parse(await readFile(here('./data/github.json')));

function sampleData() {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const start = new Date(); start.setUTCDate(start.getUTCDate() - 364 - start.getUTCDay());
  const weeks = [];
  let total = 0;
  for (let i = 0; i < 53 * 7; i++) {
    const d = new Date(start); d.setUTCDate(start.getUTCDate() + i);
    if (d > new Date()) break;
    const count = (i > 200 && i < 214) || rnd() > 0.55 ? 1 + Math.floor(rnd() * 8) : 0;
    total += count;
    if (i % 7 === 0) weeks.push([]);
    weeks.at(-1).push({ date: d.toISOString().slice(0, 10), count, level: Math.min(4, Math.ceil(count / 2)), weekday: i % 7 });
  }
  return { commits: 320, prs: 18, issues: 7, stars: 12, repos: 20, followers: 15, total, weeks,
    languages: [['Python', '#3572A5', 52], ['TypeScript', '#3178c6', 24], ['JavaScript', '#f1e05a', 14], ['C++', '#f34b7d', 7], ['CSS', '#663399', 3]]
      .map(([name, color, size]) => ({ name, color, size })) };
}

const themes = {
  light: { card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sub: '#7A5E5A', sq: cfg.accent.light, dark: false },
  dark: { card: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sub: '#A98F8B', sq: cfg.accent.dark, dark: true },
};

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const n = v => Math.round(v * 100) / 100;

/* One card: collects text (for font subsetting) and animation classes. */
function card(t, width, height, period = 12) {
  const used = { 400: '', 700: '' };
  const delays = new Map();
  const styles = [];
  const anim = (delay, kind = 'pop') => {
    const key = `${kind}${Math.round(delay * 20)}`;
    delays.set(key, { kind, delay: Math.round(delay * 20) / 20 });
    return key;
  };
  const rect = (x, y, w, h, fill, { r = 3, d, kind, extra = '' } = {}) =>
    `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${r}" fill="${fill}"${d == null ? '' : ` class="${anim(d, kind)}"`} ${extra}/>`;
  const text = (x, y, str, { size = 20, fill = t.text, weight = 400, anchor = 'start', d } = {}) => {
    used[weight] += str;
    return `<text x="${n(x)}" y="${n(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${d == null ? '' : ` class="${anim(d, 'fade')}"`}>${esc(str)}</text>`;
  };
  const finish = async (label, body, { isSample = false } = {}) => {
    if (isSample) body += text(width - 20, height - 12, 'Sample data', { size: 13, fill: t.sub, anchor: 'end' });
    let css = '';
    for (const w of [400, 700]) {
      if (!used[w]) continue;
      const font = await subsetFont(fonts[w], used[w], { targetFormat: 'woff2' });
      css += `@font-face{font-family:'JBM';font-weight:${w};src:url(data:font/woff2;base64,${font.toString('base64')}) format('woff2')}`;
    }
    css += `text{font-family:'JBM',monospace;white-space:pre}
rect,g,path,circle{transform-box:fill-box;transform-origin:center}
@keyframes pop{0%{opacity:0;transform:scale(.2)}5%{opacity:1;transform:scale(1.12)}7%,88%{opacity:1;transform:none}93%,100%{opacity:0;transform:scale(.2)}}
@keyframes fade{0%{opacity:0}6%,88%{opacity:1}93%,100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-60px)}6%,88%{opacity:1;transform:none}93%,100%{opacity:0}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}7%,88%{opacity:1;transform:none}93%,100%{opacity:0;transform:scaleX(0)}}
@keyframes grow{0%{transform:scaleY(0)}45%,88%{transform:none}93%,100%{transform:scaleY(0)}}`;
    for (const [key, { kind, delay }] of delays)
      css += `.${key}{animation:${kind} ${period}s ease-out ${delay}s infinite both}`;
    css += styles.join('');
    css += `@media (prefers-reduced-motion:reduce){*{animation:none!important}.sweep{opacity:0}}`;
    const bg = `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="18" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(label)}"><style>${css}</style>${bg}${body}</svg>`;
  };
  return { rect, text, finish, anim, styles };
}

function wrap(str, max) {
  const lines = [''];
  for (const word of str.split(' ')) {
    if ((lines.at(-1) + ' ' + word).trim().length > max && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
  }
  return lines;
}

function title(c, t, label) {
  return [0, 1, 2].map(i => c.rect(32 + i * 17, 30, 13, 13, t.sq[i + 2], { d: i * 0.1 })).join('') +
    c.text(92, 43, label, { size: 22, weight: 700 });
}

/* Logos: simple-icons where it has one, a simple line icon otherwise. */
function logo(name, x, y, size, colour) {
  const slug = { 'C++': 'cplusplus', 'Next.js': 'nextdotjs', 'Tailwind CSS': 'tailwindcss', 'scikit-learn': 'scikitlearn', Email: 'gmail' }[name]
    ?? name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const icon = icons['si' + slug[0].toUpperCase() + slug.slice(1)];
  if (icon) return `<path transform="translate(${x} ${y}) scale(${size / 24})" d="${icon.path}" fill="${colour}"/>`;
  const line = {
    aws: 'M6 16h11a4 4 0 0 0 .5-8A6 6 0 0 0 6 9a3.5 3.5 0 0 0 0 7zM5 20q7 3 14 0',
    linkedin: 'M4 4h16v16H4zM8 10v7M8 7v.5M12 17v-7M12 13q0-3 2.500-3t2.500 3v4',
    livedemo: 'M3 5h18v14H3zM10 9l5 3-5 3z',
  }[slug] ?? 'M8 7l-5 5 5 5M16 7l5 5-5 5';
  return `<path transform="translate(${x} ${y}) scale(${size / 24})" d="${line}" fill="none" stroke="${colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
}

const glyphs = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110', C: '01111 10000 10000 10000 10000 10000 01111',
  D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01111 10000 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001', I: '11111 00100 00100 00100 00100 00100 11111',
  J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', U: '10001 10001 10001 10001 10001 10001 01110',
  V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111', ' ': '00000 00000 00000 00000 00000 00000 00000',
};
const bitmap = word => {
  const rows = Array.from({ length: 7 }, () => '');
  [...word.toUpperCase()].forEach((ch, i) => (glyphs[ch] ?? glyphs[' ']).split(' ').forEach((r, y) => (rows[y] += (i ? '0' : '') + r)));
  return rows;
};

/* 40x40 grid from avatar.jpg, or initials if there is no photo. */
async function portrait() {
  if (existsSync(here('./avatar.jpg'))) {
    const { data: px } = await sharp(here('./avatar.jpg')).rotate()
      .resize(40, 40, { fit: 'cover', position: sharp.strategy.attention })
      .flatten({ background: '#fff' }).greyscale().normalise().raw().toBuffer({ resolveWithObject: true });
    return { photo: true, px: Array.from(px) };
  }
  const rows = bitmap(cfg.fullName.split(' ').map(w => w[0]).join('').slice(0, 2));
  const scale = 3, ox = Math.floor((40 - rows[0].length * scale) / 2), oy = Math.floor((40 - 7 * scale) / 2);
  const px = Array.from({ length: 1600 }, (_, i) => {
    const x = Math.floor((i % 40 - ox) / scale), y = Math.floor((Math.floor(i / 40) - oy) / scale);
    return rows[y]?.[x] === '1' ? 1 : 0;
  });
  return { photo: false, px };
}
const face = await portrait();

function shades7(t) {
  const mix = (a, b) => '#' + [1, 3, 5].map(i => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, '0')).join('');
  const [e, a, b, c, d] = t.sq;
  return [e, a, mix(a, b), b, mix(b, c), c, mix(c, d), d];
}

async function header(t) {
  const c = card(t, 1280, 420);
  let body = '';
  face.px.forEach((v, i) => {
    const x = i % 40, y = Math.floor(i / 40);
    let fill;
    if (!face.photo) fill = t.sq[v ? 3 : 0];
    else {
      // light background stays empty; shades flip between themes so it always reads as a face
      const s = Math.min(6, Math.floor(v / 232 * 7));
      fill = shades7(t)[v > 232 ? 0 : t.dark ? 1 + s : 7 - s];
    }
    body += c.rect(30 + x * 9, 30 + y * 9, 7.5, 7.5, fill, { r: 2, d: (x + y) * 0.025 });
  });
  const rows = bitmap(cfg.name);
  const cols = Math.max(41, rows[0].length + 4), step = 820 / cols, gx = 428, gy = 62;
  const off = Math.floor((cols - rows[0].length) / 2);
  let seed = 11;
  for (let y = 0; y < 11; y++) for (let x = 0; x < cols; x++) {
    seed = (seed * 48271) % 2147483647;
    const noise = [0, 0, 0, 0, 0, 0, 1, 1][seed % 8];
    const on = rows[y - 2]?.[x - off] === '1';
    body += c.rect(gx + x * step, gy + y * step, step - 4, step - 4, t.sq[noise], { d: x * 0.012 + y * 0.02 });
    if (on) body += c.rect(gx + x * step, gy + y * step, step - 4, step - 4, t.sq[t.dark ? 4 : 3], { d: 1.4 + (x - off) * 0.05 });
  }
  body += `<defs><linearGradient id="s"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`;
  body += `<rect class="sweep" x="${gx - 90}" y="${gy}" width="90" height="${n(11 * step)}" fill="url(#s)" opacity="0"/>`;
  c.styles.push('.sweep{animation:sweep 12s linear infinite}@keyframes sweep{0%,28%{opacity:0;transform:none}30%{opacity:1}48%{opacity:1;transform:translateX(820px)}50%,100%{opacity:0}}');
  body += c.text(428, 325, cfg.role, { size: 25, weight: 700, d: 2 });
  body += c.text(428, 358, cfg.location, { size: 20, fill: t.sub, d: 2.2 });
  body += c.text(428, 388, cfg.education, { size: 20, fill: t.sub, d: 2.4 });
  return c.finish(`${cfg.fullName}, ${cfg.role}. ${cfg.location}. ${cfg.education}`, body);
}

async function about(t) {
  const c = card(t, 1280, 100 + cfg.about.length * 46);
  let body = title(c, t, 'git log --graph');
  body += c.rect(40, 90, 4, (cfg.about.length - 1) * 46, t.sq[2], { r: 2, d: 0.2, kind: 'grow', extra: 'style="transform-origin:top"' });
  cfg.about.forEach(([msg, date], i) => {
    const y = 90 + i * 46, d = 0.4 + i * 0.45;
    body += c.rect(34, y - 8, 16, 16, t.sq[i ? 3 : 4], { d });
    body += c.text(72, y + 6, createHash('sha1').update(msg).digest('hex').slice(0, 7), { size: 18, fill: t.sub, d });
    let x = 170;
    if (i === 0) { body += c.text(x, y + 6, '(HEAD -> main)', { size: 18, weight: 700, fill: t.sq[t.dark ? 4 : 3], d }); x += 170; }
    body += c.text(x, y + 6, msg, { size: 19, d });
    body += c.text(1248, y + 6, date, { size: 17, fill: t.sub, anchor: 'end', d });
  });
  return c.finish('About: ' + cfg.about.map(a => a[0]).join('; '), body);
}

async function building(t) {
  const b = cfg.building;
  const c = card(t, 1280, 290);
  let body = title(c, t, 'Currently building');
  body += c.text(32, 100, b.title, { size: 30, weight: 700, d: 0.4 });
  body += c.text(32, 132, b.where, { size: 18, fill: t.sub, d: 0.6 });
  b.rows.forEach(([k, v], i) => {
    const y = 180 + i * 38, d = 1 + i * 0.4;
    body += c.rect(32, y - 14, 15, 15, t.sq[4 - i], { d });
    body += c.text(62, y, k, { size: 19, weight: 700, d }) + c.text(260, y, v, { size: 19, d });
  });
  return c.finish(`Currently building: ${b.title}. ${b.where}. ${b.rows.map(r => r.join(': ')).join('; ')}`, body);
}

async function highlights(t) {
  const c = card(t, 1280, 250);
  let body = title(c, t, 'Highlights');
  cfg.highlights.forEach(([big, mid, small], i) => {
    const x = 32 + i * 308, d = 0.3 + i * 0.35;
    body += c.rect(x, 70, 292, 150, t.sq[0], { r: 12, d });
    for (let k = 0; k <= i; k++) body += c.rect(x + 20 + k * 18, 88, 13, 13, t.sq[3], { d: d + 0.1 + k * 0.1 });
    body += c.text(x + 20, 142, big, { size: 34, weight: 700, d });
    body += c.text(x + 20, 175, mid, { size: 18, weight: 700, d });
    body += c.text(x + 20, 201, small, { size: 17, fill: t.sub, d });
  });
  return c.finish('Highlights: ' + cfg.highlights.map(h => h.join(', ')).join('; '), body);
}

async function publication(t) {
  const p = cfg.publication;
  const c = card(t, 1280, 240);
  let body = title(c, t, 'Publication');
  wrap(p.title, 58).forEach((l, i) => (body += c.text(32, 98 + i * 34, l, { size: 26, weight: 700, d: 0.4 + i * 0.2 })));
  body += c.text(32, 176, p.venue, { size: 19, weight: 700, fill: t.sq[t.dark ? 4 : 3], d: 0.9 });
  body += c.text(32, 210, p.summary, { size: 18, fill: t.sub, d: 1.1 });
  ['1111111', '1011101', '1011101', '0111110', '0011100', '0001000', '0111110'].forEach((row, y) =>
    [...row].forEach((v, x) => (body += c.rect(1070 + x * 24, 40 + y * 24, 20, 20, t.sq[v === '1' ? 3 : 0], { d: 0.3 + (6 - y) * 0.15 + x * 0.03 }))));
  return c.finish(`Publication: ${p.title}. ${p.venue}. ${p.summary}`, body);
}

async function stack(t) {
  const c = card(t, 1280, 85 + Math.ceil(cfg.stack.length / 8) * 150);
  let body = title(c, t, 'Stack');
  cfg.stack.forEach((name, i) => {
    const x = 32 + (i % 8) * 153, y = 75 + Math.floor(i / 8) * 150;
    body += `<g class="${c.anim(0.2 + i * 0.12, 'flip')}">` + c.rect(x, y, 141, 138, t.sq[0], { r: 12 }) +
      logo(name, x + 46, y + 26, 48, t.sq[t.dark ? 4 : 3]) +
      c.text(x + 70.5, y + 114, name, { size: 15, anchor: 'middle', weight: 700 }) + '</g>';
  });
  return c.finish('Stack: ' + cfg.stack.join(', '), body);
}

async function stats(t) {
  const c = card(t, 630, 440);
  let body = title(c, t, 'Stats');
  const items = [['commits*', data.commits], ['PRs', data.prs], ['issues', data.issues], ['stars', data.stars], ['repos', data.repos]];
  const top = Math.log(Math.max(...items.map(i => i[1]), 1) + 1);
  items.forEach(([label, v], i) => {
    const x = 50 + i * 112, blocks = v ? Math.max(1, Math.round(Math.log(v + 1) / top * 10)) : 0;
    for (let k = 0; k < blocks; k++)
      body += c.rect(x, 350 - k * 24, 80, 20, t.sq[1 + Math.min(3, Math.floor(k / 3))], { d: 0.2 + i * 0.3 + k * 0.1, kind: 'drop' });
    body += c.text(x + 40, 358 - blocks * 24, String(v), { size: 24, weight: 700, anchor: 'middle', d: 0.4 + i * 0.3 + blocks * 0.1 });
    body += c.text(x + 40, 394, label, { size: 17, fill: t.sub, anchor: 'middle' });
  });
  body += c.text(32, 428, '*commits in the past year', { size: 13, fill: t.sub });
  return c.finish('Stats: ' + items.map(([l, v]) => `${v} ${l}`).join(', '), body, { isSample: sample });
}

async function languages(t) {
  const c = card(t, 630, 440);
  let body = title(c, t, 'Languages');
  const all = data.languages.filter(l => !cfg.hideLanguages.includes(l.name));
  const sum = all.reduce((a, l) => a + l.size, 0) || 1;
  const list = all.slice(0, 5).map(l => ({ ...l }));
  const rest = all.slice(5).reduce((a, l) => a + l.size, 0);
  if (rest) list.push({ name: 'Other', color: '#8b949e', size: rest });
  // largest remainder, so the squares always add to 100
  list.forEach(l => { l.exact = l.size / sum * 100; l.n = Math.floor(l.exact); });
  if (all.length) [...list].sort((a, b) => (b.exact - b.n) - (a.exact - a.n))
    .slice(0, 100 - list.reduce((a, l) => a + l.n, 0)).forEach(l => l.n++);
  const cells = list.flatMap(l => Array(l.n).fill(l.color ?? '#8b949e'));
  for (let i = 0; i < 100; i++)
    body += c.rect(32 + (i % 10) * 33, 70 + Math.floor(i / 10) * 33, 28, 28, cells[i] ?? t.sq[0], { r: 5, d: 0.2 + i * 0.04 });
  list.forEach((l, i) => {
    const y = 90 + i * 40;
    body += c.rect(385, y - 14, 15, 15, l.color ?? '#8b949e', { d: 0.5 + i * 0.4 });
    body += c.text(410, y, l.name.slice(0, 14), { size: 16, d: 0.5 + i * 0.4 });
    body += c.text(600, y, l.exact < 1 ? '<1%' : `${l.n}%`, { size: 16, weight: 700, anchor: 'end', d: 0.5 + i * 0.4 });
  });
  return c.finish('Languages: ' + list.map(l => `${l.name} ${l.n}%`).join(', '), body, { isSample: sample });
}

const day = s => new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
function streaks(days) {
  let best = [], run = [];
  for (const d of days) {
    run = d.count ? [...run, d] : [];
    if (run.length > best.length) best = run;
  }
  const current = [];
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count) current.unshift(days[i]);
    else if (i !== days.length - 1) break; // an empty today does not end the streak yet
  }
  return { best, current };
}

async function streak(t) {
  const c = card(t, 1280, 260, 14);
  let body = title(c, t, 'Streak');
  const { best, current } = streaks(data.weeks.flat());
  const inBest = new Map(best.map((d, i) => [d.date, i]));
  data.weeks.forEach((week, x) => week.forEach(d => {
    const px = 32 + x * 17, py = 90 + d.weekday * 19;
    body += c.rect(px, py, 14, 15, t.sq[d.level], { d: x * 0.03 + d.weekday * 0.03 });
    if (inBest.has(d.date)) body += c.rect(px, py, 14, 15, t.sq[t.dark ? 4 : 3], { d: 2.2 + inBest.get(d.date) * Math.min(0.2, 4 / best.length), extra: `stroke="${t.text}" stroke-width="1.5"` });
  }));
  const range = s => (s.length ? `${day(s[0].date)} – ${day(s.at(-1).date)}` : 'none yet');
  [[data.total, 'contributions', 'past year'], [current.length, 'current streak', range(current)], [best.length, 'longest streak', range(best)]]
    .forEach(([v, label, sub], i) => {
      const y = 62 + i * 66, d = 0.6 + i * 0.4;
      body += c.text(1010, y, String(v), { size: 28, weight: 700, d });
      body += c.text(1096, y - 9, label, { size: 15, d }) + c.text(1096, y + 11, sub, { size: 14, fill: t.sub, d });
    });
  return c.finish(`${data.total} contributions in the past year, current streak ${current.length} days, longest ${best.length} days`, body, { isSample: sample });
}

async function heading(t) {
  const c = card(t, 1280, 74);
  return c.finish('Selected projects', title(c, t, 'Selected projects'));
}

async function project(t, p) {
  const c = card(t, 630, 250);
  let body = title(c, t, p.name);
  wrap(p.text, 48).slice(0, 3).forEach((l, i) => (body += c.text(32, 90 + i * 29, l, { size: 19, d: 0.4 + i * 0.25 })));
  const colour = ({ Python: '#3572A5', TypeScript: '#3178c6', JavaScript: '#f1e05a', 'C++': '#f34b7d' })[p.language] ?? t.sq[3];
  body += c.rect(32, 189, 15, 15, colour, { d: 1.1 }) + c.text(56, 202, p.language, { size: 17, weight: 700, d: 1.1 });
  let x = 56 + p.language.length * 10.2 + 24;
  p.tags.forEach((tag, i) => {
    const w = tag.length * 9 + 22;
    body += c.rect(x, 181, w, 31, t.sq[0], { r: 7, d: 1.3 + i * 0.2 }) + c.text(x + w / 2, 202, tag, { size: 15, anchor: 'middle', d: 1.3 + i * 0.2 });
    x += w + 10;
  });
  return c.finish(`${p.name}: ${p.text}`, body);
}

async function link(t, name) {
  const c = card(t, 300, 84);
  const x = 150 - (name.length * 12 + 42) / 2;
  const body = `<g class="${c.anim(0.2, 'flip')}">` + logo(name, x, 24, 30, t.sq[t.dark ? 4 : 3]) + c.text(x + 42, 46, name, { size: 20, weight: 700 }) + '</g>' +
    Array.from({ length: 12 }, (_, i) => c.rect(73 + i * 13, 65, 9, 6, t.sq[1 + (i % 4)], { r: 2, d: 0.4 + i * 0.08 })).join('');
  return c.finish(name, body);
}

async function footer(t) {
  const c = card(t, 1280, 190);
  let body = c.text(640, 48, cfg.openTo, { size: 20, weight: 700, anchor: 'middle' });
  body += c.text(160, 100, '$ git push origin main', { size: 20, d: 0.2 });
  for (let i = 0; i < 40; i++) body += c.rect(160 + i * 24, 116, 20, 20, t.sq[1 + Math.floor(i / 10)], { d: 0.8 + i * 0.08 });
  body += c.text(160, 166, 'Everything up-to-date', { size: 18, fill: t.sub, d: 4.2 });
  return c.finish(`${cfg.openTo} git push origin main: everything up-to-date`, body);
}

const file = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cards = {
  header, highlights, about, building, publication, stack, stats, languages, streak, projects: heading,
  ...Object.fromEntries(cfg.projects.map(p => [`project-${file(p.name)}`, t => project(t, p)])),
  ...Object.fromEntries(links.map(([name]) => [`link-${file(name)}`, t => link(t, name)])),
  footer,
};
await mkdir(here('./cards/'), { recursive: true });
const alts = {};
for (const [name, draw] of Object.entries(cards)) for (const mode of ['light', 'dark']) {
  const svg = await draw(themes[mode]);
  alts[name] = svg.match(/aria-label="([^"]*)"/)[1];
  await writeFile(here(`./cards/${name}-${mode}.svg`), svg);
}

const pic = (name, width) => `<picture><source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg"><img src="./profile/cards/${name}-light.svg" width="${width}" alt="${alts[name]}"></picture>`;
const a = (href, inner) => `<a href="${esc(href)}">${inner}</a>`;
const row = items => `<p align="center">\n${items.join('\n')}\n</p>`;
const projects = cfg.projects.map(p => a(p.link, pic(`project-${file(p.name)}`, '49%')));
const readme = [
  `<!-- Generated by profile/render.mjs. Edit profile/config.json, not this file. -->`,
  pic('header', '100%'), pic('highlights', '100%'), pic('about', '100%'), pic('building', '100%'),
  a(cfg.publication.link, pic('publication', '100%')), pic('stack', '100%'),
  row([pic('stats', '49%'), pic('languages', '49%')]),
  pic('streak', '100%'), pic('projects', '100%'),
  ...projects.flatMap((_, i) => (i % 2 ? [] : [row(projects.slice(i, i + 2))])),
  row(links.map(([name, href]) => a(href, pic(`link-${file(name)}`, '23%')))),
  pic('footer', '100%'),
].join('\n\n') + '\n';
await writeFile(here('../README.md'), readme);
console.log(`Drew ${Object.keys(cards).length * 2} cards${sample ? ' (sample data)' : ''}${face.photo ? '' : ' (no avatar.jpg, using initials)'}.`);
