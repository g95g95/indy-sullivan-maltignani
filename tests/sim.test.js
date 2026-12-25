// node tests/sim.test.js  - gare complete senza grafica su tutte le piste
require('../game/sim.js'); const assert = require('assert'), fs = require('fs'), path = require('path'), S = globalThis.Sim;
const map = JSON.parse(fs.readFileSync(path.join(__dirname, '../map/map.json')));
const D = [.95, .85, .8, .72, .65].map((s, i) => ({ name: 'C' + i, skill: s, human: false }));
const fuori = (T, c) => { const i = T.nearest(c.x, c.y, c.idx), l = T.lat(c.x, c.y, i); return l < -T.wall || (l > T.wall && !(T.open(c.x, c.y) && c.y < T.map.pit.top)); };
function run(layout, seed, drivers = D, laps = 8) {
  const r = new S.Race(map, { layout, seed, laps, drivers, count: 0 }); let out = 0, n = 0, ev = {};
  while (!r.cars.every(c => c.done) && r.t < 400) { r.step(); r.events.forEach(e => ev[e.type] = (ev[e.type] || 0) + 1); for (const c of r.cars) { assert(Number.isFinite(c.x + c.y + c.vx + c.a)); n++; if (fuori(r.track, c)) out++; } }
  return { r, out: out / n, ev };
}
for (const l of Object.keys(map.layouts)) for (const seed of [1, 2, 3, 4]) {
  const { r, out, ev } = run(l, seed); const o = r.order;
  console.log(l.padEnd(9), 'seed', seed, 'len', r.track.len.toFixed(0) + 'm', 'tempo', o[0].time?.toFixed(1), '-', o[4].time?.toFixed(1), 'giro', o[0].best.toFixed(2), 'soste', r.cars.map(c => c.stops).join(''), 'danni', r.cars.map(c => c.dmg | 0).join(','), 'fuori', (out * 100).toFixed(2) + '%', JSON.stringify(ev));
  assert(r.cars.every(c => c.done), 'non tutti al traguardo'); assert(out < .002, 'auto fuori pista'); assert(r.cars.every(c => c.stops >= 1 && c.stops <= 3), 'soste anomale');
}
{ const a = run('casa', 7).r, b = run('casa', 7).r; assert.strictEqual(a.t, b.t); assert.deepStrictEqual(a.cars.map(c => c.x), b.cars.map(c => c.x)); console.log('deterministico: ok'); }
{ const kit = Object.assign(S.freshKit(), { gomme: 5, motore: 5, freni: 5, consumi: 5, meccanici: 5, turbo: 20 }); let w = 0; for (let s = 1; s < 7; s++) { const dd = D.map((d, i) => ({ ...d, skill: .75, kit: i === 4 ? kit : undefined })); if (run('gelso', s, dd).r.cars[4].done === 1) w++; } console.log('auto elaborata vince', w, '/ 6'); assert(w >= 5); }
for (const l of Object.keys(map.layouts)) { // a tavoletta contro il muro: mai oltre i muretti
  const dd = D.map((d, i) => ({ ...d, human: i === 0 })); const r = new S.Race(map, { layout: l, seed: 3, laps: 8, drivers: dd, count: 0 }); let burn = 0; for (let i = 0; i < 60 * 60; i++) { r.setInput(0, { gas: 1, turbo: i % 90 < 5 ? 1 : 0, steer: i % 400 < 60 ? .4 : -.15 }); r.step(); if (r.events.some(e => e.type === 'fuoco' && e.c === r.cars[0])) burn++; assert(!fuori(r.track, r.cars[0]), 'giocatore fuori'); } console.log('guida folle', l, 'danni', r.cars[0].dmg | 0, 'fuochi', burn); }
console.log('TUTTO OK');
