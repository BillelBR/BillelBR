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
const W = 900, H = 350;
const GX = Math.round((W - (cols * STEP - GAP)) / 2), GY = 120;
const gridBottom = GY + 7 * STEP - GAP;
const LANE = 322;                        // tank ground line (tank origin: bottom centre)
const MUZZLE = LANE - 36;
const ENEMY_Y = 62, ENEMY_MUZ = ENEMY_Y + 40, ENEMY_BOT = ENEMY_Y + 44;   // enemy tank hangs from its lane at ENEMY_Y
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
const done = Math.max(t, lastHit) + 0.25;
const MID = W / 2;
const arrive = done + Math.abs(tankX - MID) / (SPEED * 1.6);
track.push({ t: arrive, x: MID });

// boss fight: the enemy parks above the middle, three hits
const bossFire = [arrive + 0.25, arrive + 0.8, arrive + 1.35];
const bossHit = bossFire.map(ft => ft + (MUZZLE - ENEMY_BOT) / BULLET);
const dead = bossHit[2];
track.push({ t: bossFire[2] + 0.1, x: MID });
track.push({ t: dead + 0.4 + Math.abs(MID - colX(0)) / (SPEED * 2.2), x: colX(0) });
const clearAt = dead + 0.5;
const regrow0 = clearAt + 2.0, regrow1 = regrow0 + 0.9;
const T = regrow1 + 1.2;
const f = s => +(s / T).toFixed(5);       // seconds to fraction of the loop
const n = v => +v.toFixed(2);
const posAt = tt => {                      // where our tank is at time tt
  for (let i = 1; i < track.length; i++) {
    if (tt <= track[i].t) { const p = track[i - 1], q = track[i]; return q.t === p.t ? q.x : p.x + (q.x - p.x) * (tt - p.t) / (q.t - p.t); }
  }
  return track[track.length - 1].x;
};

// enemy tank: patrols the top lane, parks above the middle before the boss fight
const ewp = [{ t: 0, x: 150 }];
let ex = 150, et = 0, edir = 1;
while (et + 2.6 < arrive - 0.5) { et += 2.6; ex = edir > 0 ? W - 150 : 150; edir = -edir; ewp.push({ t: et, x: ex }); }
ewp.push({ t: arrive, x: MID });
const enemyAt = tt => {
  for (let i = 1; i < ewp.length; i++) if (tt <= ewp[i].t) { const p = ewp[i - 1], q = ewp[i]; return p.x + (q.x - p.x) * (tt - p.t) / (q.t - p.t); }
  return MID;
};
// enemy shells: slow, aimed close to where our tank will be, always a near miss
const SHELL = 250, shells = [];
for (let tf = 1.6, k = 0; tf < arrive - 1.2; tf += 2.4, k++) {
  const d = (LANE - 6 - ENEMY_MUZ) / SHELL;
  let tx = posAt(tf + d) + (k % 2 ? 62 : -62);
  tx = Math.min(W - 40, Math.max(40, tx));
  shells.push({ fire: tf, land: tf + d, x0: enemyAt(tf), x1: tx });
}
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

// boss shots (ours) and the explosion of the enemy
bossFire.forEach((ft, i) => {
  const a = f(ft), b = f(bossHit[i]), e = f(bossHit[i] + 0.3);
  o.push(`<circle cx="${MID}" r="3" fill="#fe572a" opacity="0"><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" calcMode="discrete" values="0;1;0;0" keyTimes="0;${a};${b};1"/><animate attributeName="cy" dur="${n(T)}s" repeatCount="indefinite" values="${MUZZLE};${MUZZLE};${ENEMY_BOT};${ENEMY_BOT}" keyTimes="0;${a};${b};1"/></circle>`);
  const big = i === 2;
  o.push(`<circle cx="${MID}" cy="${ENEMY_BOT - 8}" r="2" fill="none" stroke="${big ? '#f0f879' : '#fe572a'}" stroke-width="2.5" opacity="0"><animate attributeName="r" dur="${n(T)}s" repeatCount="indefinite" values="2;2;${big ? 46 : 20};${big ? 46 : 20}" keyTimes="0;${b};${big ? f(bossHit[i] + 0.6) : e};1"/><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" values="0;0;1;0;0" keyTimes="0;${b};${f(bossHit[i] + 0.02)};${big ? f(bossHit[i] + 0.6) : e};1"/></circle>`);
});

// enemy shells: they fly down and burst on the ground, never hitting our tank
for (const sh of shells) {
  const a = f(sh.fire), b = f(sh.land), e = f(sh.land + 0.4), gy = LANE - 6;
  o.push(`<circle r="4" fill="#f2f2ed" stroke="#fe572a" stroke-width="2" opacity="0"><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" calcMode="discrete" values="0;1;0;0" keyTimes="0;${a};${b};1"/><animate attributeName="cx" dur="${n(T)}s" repeatCount="indefinite" values="${n(sh.x0)};${n(sh.x0)};${n(sh.x1)};${n(sh.x1)}" keyTimes="0;${a};${b};1"/><animate attributeName="cy" dur="${n(T)}s" repeatCount="indefinite" values="${ENEMY_MUZ};${ENEMY_MUZ};${gy};${gy}" keyTimes="0;${a};${b};1"/></circle>`);
  o.push(`<circle cx="${n(sh.x1)}" cy="${gy}" r="2" fill="none" stroke="#fe572a" stroke-width="2.5" opacity="0"><animate attributeName="r" dur="${n(T)}s" repeatCount="indefinite" values="2;2;22;22" keyTimes="0;${b};${e};1"/><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" values="0;0;1;0;0" keyTimes="0;${b};${f(sh.land + 0.02)};${e};1"/></circle>`);
}

// the enemy tank: hangs under its lane and faces down
{
  const ek = ewp.map(p => f(p.t)), ev = ewp.map(p => `${n(p.x)} ${ENEMY_Y}`);
  ek.push(1); ev.push(ev[ev.length - 1]);
  o.push(`<line x1="28" x2="${W - 28}" y1="${ENEMY_Y - 2}" y2="${ENEMY_Y - 2}" stroke="#f2f2ed" stroke-opacity=".18" stroke-dasharray="2 6"/>`);
  o.push(`<g><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" values="1;1;0;0;1;1" keyTimes="0;${f(dead)};${f(dead + 0.05)};${f(regrow0)};${f(regrow1)};1"/><g><animateTransform attributeName="transform" type="translate" dur="${n(T)}s" repeatCount="indefinite" values="${ev.join(';')}" keyTimes="${ek.join(';')}"/>
<g transform="scale(1.25) rotate(180) translate(0 -2)">
<rect x="-15" y="-20" width="7" height="20" rx="2" fill="#3a3434"/><rect x="8" y="-20" width="7" height="20" rx="2" fill="#3a3434"/>
<rect x="-11" y="-18" width="22" height="16" rx="4" fill="#fe572a"/>
<rect x="-2.5" y="-30" width="5" height="16" rx="1.5" fill="#f2f2ed"/>
<circle cy="-11" r="7.5" fill="#211d1d" stroke="#f2f2ed" stroke-width="1.5"/><circle cy="-11" r="2.2" fill="#fe572a"/></g></g></g>`);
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
o.push(`<text class="h" x="${W / 2}" y="${(GY + 7 * STEP + LANE) / 2 - 6}" text-anchor="middle" fill="#f0f879" font-size="15" opacity="0"><animate attributeName="opacity" dur="${n(T)}s" repeatCount="indefinite" values="0;0;1;1;0;0" keyTimes="0;${f(clearAt)};${f(clearAt + 0.2)};${f(regrow0 - 0.2)};${f(regrow0)};1"/>STAGE CLEAR</text>`);
o.push('</svg>');

fs.mkdirSync(out.includes('/') ? out.replace(/\/[^/]*$/, '') : '.', { recursive: true });
fs.writeFileSync(out, o.join('\n'));
console.log(`cols ${cols}, live cells ${shots.length}, loop ${T.toFixed(1)}s, ${(o.join('').length / 1024).toFixed(0)} KB -> ${out}`);
