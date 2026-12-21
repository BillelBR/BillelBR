// Positiv Tanks: turns the public GitHub contribution graph into a self-playing 2D tank game (animated SVG).
// Usage: node scripts/tanks.mjs <github-user> <out.svg> [local-contributions.html]
import fs from 'node:fs';

const user = process.argv[2] || 'BillelBR';
const out = process.argv[3] || 'assets/tanks.svg';
const local = process.argv[4];

const html = local
  ? fs.readFileSync(local, 'utf8')
  : await (await fetch(`https://github.com/users/${user}/contributions`, { headers: { 'user-agent': 'positiv-tanks' } })).text();

// ── read the graph: one <td> per day, id contribution-day-component-<row>-<col>
const cells = [];
for (const m of html.matchAll(/<td\b[^>]*>/g)) {
  const t = m[0];
  const id = t.match(/contribution-day-component-(\d+)-(\d+)/);
  const lv = t.match(/data-level="(\d)"/);
  const dt = t.match(/data-date="([\d-]+)"/);
  if (id && lv && dt) cells.push({ row: +id[1], col: +id[2], level: +lv[1], date: dt[1] });
}
if (!cells.length) throw new Error('No contribution cells found');
const cols = Math.max(...cells.map(c => c.col)) + 1;

// ── layout
const CELL = 13, GAP = 3, STEP = CELL + GAP;
const W = 900, H = 292;
const GX = Math.round((W - (cols * STEP - GAP)) / 2), GY = 78;
const gridBottom = GY + 7 * STEP - GAP;
const LANE = 262;                        // tank ground line (tank origin: bottom centre)
const MUZZLE = LANE - 36;
const colX = c => GX + c * STEP + CELL / 2;
const rowY = r => GY + r * STEP;
const COLORS = ['#2a2525', '#59602a', '#8d963f', '#c2cc57', '#f0f879'];

// ── plan the match: tank sweeps left → right, firing at the lowest live cell of each column
const SPEED = 260, BULLET = 900, RELOAD = 0.4;
let t = 0.9;
let tankX = colX(0);
const track = [{ t: 0, x: tankX }, { t, x: tankX }];
const shots = [];                         // {fire, hit, x, ty, cell}
for (let c = 0; c < cols; c++) {
  const live = cells.filter(k => k.col === c && k.level > 0).sort((a, b) => b.row - a.row);
  if (!live.length) continue;
  const x = colX(c);
  t += Math.abs(x - tankX) / SPEED; tankX = x;
  track.push({ t, x });
  for (const k of live) {
    const ty = rowY(k.row) + CELL;
    const fire = t, hit = fire + (MUZZLE - ty) / BULLET;
    shots.push({ fire, hit, x, ty, cell: k });
    t += RELOAD;
  }
  track.push({ t: t - RELOAD + 0.05, x });
  t = t - RELOAD + 0.05;
}
const lastHit = shots.length ? Math.max(...shots.map(s => s.hit)) : t;
const back = Math.max(t, lastHit) + 0.25;
track.push({ t: back + Math.abs(tankX - colX(0)) / (SPEED * 2.2), x: colX(0) });
const clearAt = back + 0.4;
const regrow0 = clearAt + 2.0, regrow1 = regrow0 + 0.9;
const T = regrow1 + 1.2;
const f = s => +(s / T).toFixed(5);       // seconds → fraction of the loop
const n = v => +v.toFixed(2);
const killed = new Map(shots.map(s => [s.cell, s.hit]));

// ── months row
const months = [];
let lastMonth = '';
for (const k of cells.filter(k => k.row === 0)) {
  const mo = k.date.slice(5, 7);
  if (mo !== lastMonth) { months.push({ col: k.col, name: new Date(k.date + 'T00:00:00Z').toLocaleString('en', { month: 'short', timeZone: 'UTC' }) }); lastMonth = mo; }
}

// ── svg
const o = [];
o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Positiv Tanks: a tank plays itself across the contribution graph">`);
o.push(`<style>text{font-family:'JetBrains Mono',Consolas,'SFMono-Regular',monospace}.h{font-size:12px;letter-spacing:2px}.m{font-size:10px;fill:#8e8e8e}</style>`);
o.push(`<defs><radialGradient id="gl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#5915ff" stop-opacity=".35"/><stop offset="1" stop-color="#5915ff" stop-opacity="0"/></radialGradient></defs>`);
o.push(`<rect width="${W}" height="${H}" rx="18" fill="#211d1d"/><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="17.5" fill="none" stroke="#f2f2ed" stroke-opacity=".12"/>`);
o.push(`<ellipse cx="${W / 2}" cy="${LANE}" rx="420" ry="60" fill="url(#gl)"/>`);
o.push(`<text class="h" x="28" y="36" fill="#f0f879">POSITIV TANKS</text><text class="m" x="${W - 28}" y="36" text-anchor="end">self-playing · built from my contribution graph</text>`);
for (const m of months) o.push(`<text class="m" x="${GX + m.col * STEP}" y="${GY - 8}">${m.name}</text>`);

// cells: empty ones are static, live ones are shot and grow back
for (const k of cells) {
  const x = GX + k.col * STEP, y = rowY(k.row);
  const base = `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="3" fill="${COLORS[k.level]}"`;
  if (k.level === 0 || !killed.has(k)) { o.push(base + '/>'); continue; }
  o.push(`<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="3" fill="${COLORS[0]}"/>`);
  const h = killed.get(k);
  o.push(`${base}><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" values="1;1;0;0;1;1" keyTimes="0;${f(h)};${f(h + 0.04)};${f(regrow0)};${f(regrow1)};1"/></rect>`);
}

// ground
o.push(`<line x1="28" x2="${W - 28}" y1="${LANE + 1}" y2="${LANE + 1}" stroke="#f2f2ed" stroke-opacity=".18" stroke-dasharray="2 6"/>`);

// bullets + explosions
for (const s of shots) {
  const a = f(s.fire), b = f(s.hit);
  o.push(`<circle cx="${n(s.x)}" r="3" fill="#fe572a" opacity="0"><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" calcMode="discrete" values="0;1;0;0" keyTimes="0;${a};${b};1"/><animate attributeName="cy" dur="${n(T)}s" repeatCount="indefinite" values="${MUZZLE};${MUZZLE};${n(s.ty)};${n(s.ty)}" keyTimes="0;${a};${b};1"/></circle>`);
  const cy = n(s.ty - CELL / 2), e = f(s.hit + 0.32);
  o.push(`<circle cx="${n(s.x)}" cy="${cy}" r="2" fill="none" stroke="#fe572a" stroke-width="2" opacity="0"><animate attributeName="r" dur="${n(T)}s" repeatCount="indefinite" values="2;2;13;13" keyTimes="0;${b};${e};1"/><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" values="0;0;.95;0;0" keyTimes="0;${b};${f(s.hit + 0.02)};${e};1"/></circle>`);
}

// the tank (origin: bottom centre)
const keyT = track.map(p => f(p.t)), vals = track.map(p => `${n(p.x)} ${LANE}`);
keyT.push(1); vals.push(vals[vals.length - 1]);
o.push(`<g><animateTransform attributeName="transform" type="translate" dur="${n(T)}s" repeatCount="indefinite" values="${vals.join(';')}" keyTimes="${keyT.join(';')}"/>
<g transform="scale(1.25)">
<rect x="-15" y="-20" width="7" height="20" rx="2" fill="#3a3434"/><rect x="8" y="-20" width="7" height="20" rx="2" fill="#3a3434"/>
<rect x="-11" y="-18" width="22" height="16" rx="4" fill="#f0f879"/>
<rect x="-2.5" y="-30" width="5" height="16" rx="1.5" fill="#f2f2ed"/>
<circle cy="-11" r="7.5" fill="#5915ff" stroke="#211d1d" stroke-width="1.5"/><circle cy="-11" r="2.2" fill="#f0f879"/></g></g>`);

// stage clear
o.push(`<text class="h" x="${W / 2}" y="${LANE - 62}" text-anchor="middle" fill="#f0f879" font-size="15" opacity="0"><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" values="0;0;1;1;0;0" keyTimes="0;${f(clearAt)};${f(clearAt + 0.2)};${f(regrow0 - 0.2)};${f(regrow0)};1"/>STAGE CLEAR</text>`);
o.push('</svg>');

fs.mkdirSync(out.includes('/') ? out.replace(/\/[^/]*$/, '') : '.', { recursive: true });
fs.writeFileSync(out, o.join('\n'));
console.log(`cols ${cols}, live cells ${shots.length}, loop ${T.toFixed(1)}s, ${(o.join('').length / 1024).toFixed(0)} KB -> ${out}`);
