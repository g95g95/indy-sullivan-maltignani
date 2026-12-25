// node tests/sim.test.js  - gare complete senza grafica su tutte le piste
require('../game/sim.js'); const assert = require('assert'), fs = require('fs'), path = require('path'), S = globalThis.Sim;
const map = JSON.parse(fs.readFileSync(path.join(__dirname, '../map/map.json')));
const D = [.95, .85, .8, .72, .65].map((s, i) => ({ name: 'C' + i, skill: s, human: false })), inside = (p, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > p[1]) !== (P[j][1] > p[1]) && p[0] < (P[j][0] - P[i][0]) * (p[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
function run(layout, reverse, seed, drivers = D, laps = 8, ctl) {
  const r = new S.Race(map, { layout, reverse, seed, laps, drivers, count: 0 }); let out = 0, n = 0, ev = {};
  while (!r.cars.every(c => c.done) && r.t < 400) { if (ctl) ctl(r); r.step(); r.events.forEach(e => ev[e.type] = (ev[e.type] || 0) + 1); for (const c of r.cars) { assert(Number.isFinite(c.x + c.y + c.vx + c.a)); n++; if (!inside([c.x, c.y], r.track.outer) || inside([c.x, c.y], r.track.inner)) out++; } }
  return { r, out: out / n, ev };
}
for (const [l, v] of [['corto', false], ['giardino', false], ['corto', true], ['giardino', true]]) for (const seed of [1, 2, 3]) {
  const { r, out, ev } = run(l, v, seed); const o = r.order;
  console.log(l.padEnd(9), v ? 'inv ' : 'norm', 'seed', seed, 'len', r.track.len.toFixed(0) + 'm', 'tempo', o[0].time?.toFixed(1), '-', o[4].time?.toFixed(1), 'giro', o[0].best.toFixed(2), 'soste', r.cars.map(c => c.stops).join(''), 'danni', r.cars.map(c => c.dmg | 0).join(','), 'fuori', (out * 100).toFixed(2) + '%', JSON.stringify(ev));
  assert(r.cars.every(c => c.done), 'non tutti al traguardo'); assert(out < .002, 'auto fuori pista'); assert(r.cars.every(c => c.stops >= 1 && c.stops <= 3), 'soste anomale');
}
{ const a = run('corto', false, 7).r, b = run('corto', false, 7).r; assert.strictEqual(a.t, b.t); assert.deepStrictEqual(a.cars.map(c => c.x), b.cars.map(c => c.x)); console.log('deterministico: ok'); }
{ const kit = Object.assign(S.freshKit(), { gomme: 5, motore: 5, freni: 5, consumi: 5, meccanici: 5, turbo: 20 }); let w = 0; for (let s = 1; s < 7; s++) { const dd = D.map((d, i) => ({ ...d, skill: .75, kit: i === 4 ? kit : undefined })); if (run('corto', false, s, dd).r.cars[4].done === 1) w++; } console.log('auto elaborata vince', w, '/ 6'); assert(w >= 5); }
{ // a tavoletta contro il muro: mai fuori dalla pista, il motore prende fuoco
  const dd = D.map((d, i) => ({ ...d, human: i === 0 })); const r = new S.Race(map, { layout: 'corto', seed: 3, laps: 8, drivers: dd, count: 0 }); let burn = 0; for (let i = 0; i < 60 * 60; i++) { r.setInput(0, { gas: 1, turbo: i % 90 < 5 ? 1 : 0, steer: i % 400 < 60 ? .4 : -.15 }); r.step(); if (r.events.some(e => e.type === 'fuoco' && e.c === r.cars[0])) burn++; const c = r.cars[0]; assert(inside([c.x, c.y], r.track.outer), 'giocatore fuori'); } console.log('guida folle: danni', r.cars[0].dmg | 0, 'fuochi', burn); }
console.log('TUTTO OK');
