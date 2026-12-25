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
  assert(r.cars.every(c => c.done), 'non tutti al traguardo'); assert(out < .002, 'auto fuori pista'); assert(r.cars.every(c => c.stops >= 1 && c.stops <= 4), 'soste anomale');
}
for (const [laps, min] of [[5, 1], [10, 1], [15, 2]]) { let n = 0; for (let s = 1; s <= 4; s++) { const { r } = run('casa', s, D, laps); assert(r.cars.every(c => c.lap >= laps || c.done > 0), 'giri'); n += r.cars.reduce((a, c) => a + c.stops, 0) / 20; } console.log('GP da', laps, 'giri: soste medie', n.toFixed(1)); assert(n >= min); }
{ // fuoco: s'incendia con una botta forte, scoppia se non va ai box, poi riparte; ai box si spegne
  const mk = () => { const r = new S.Race(map, { layout: 'casa', seed: 1, laps: 10, drivers: [{ name: 'a', human: true }], count: 0 }); r.t = 3; return r; }, go = (r, n, f) => { const e = []; for (let i = 0; i < n; i++) { r.step(); r.events.forEach(q => e.push(q.type)); if (f && f()) break; } return e; };
  let r = mk(), c = r.cars[0]; r.hurt(c, 3, 6); assert(!c.fire, 'una toccata non incendia'); r.hurt(c, 8, 12); assert(c.fire > 0); let e = go(r, 60 * 25); assert(e.includes('scoppio') && e.includes('soccorso')); assert(!c.fire && !c.ko && c.dmg < 60); r.setInput(0, { gas: 1 }); go(r, 60); assert(c.speed > 5, 'deve ripartire');
  r = mk(); c = r.cars[0]; r.hurt(c, 8, 12); const b = r.boxes[0]; c.x = b.x - 1; c.y = b.y; c.idx = r.track.nearest(c.x, c.y); e = go(r, 60 * 12, () => !c.pit && c.stops && !c.fire); assert(e.includes('spento') && !e.includes('scoppio') && c.dmg < 1, 'ai box si spegne'); console.log('fuoco: ok');
}
{ // soste interrotte: umano contro computer e computer contro umano; una toccata leggera non basta
  for (const [who, v, want] of [[0, 8, true], [1, 8, true], [0, 1.5, false]]) {
    const r = new S.Race(map, { layout: 'casa', seed: 2, laps: 10, drivers: [{ name: 'a', human: true }, { name: 'b', skill: .8 }], count: 0 }), v0 = r.cars[1 - who], a = r.cars[who], b = r.boxes[1 - who]; r.t = 3; v0.fuel = 30; v0.x = b.x; v0.y = b.y; v0.idx = r.track.nearest(v0.x, v0.y); a.x = -30; for (let i = 0; i < 50; i++) { a.x = -15; a.y = -20 + 3; a.vx = a.vy = 0; r.step(); } assert(v0.pit, 'in sosta'); const f = v0.fuel;
    a.x = b.x; a.y = b.y - 2.6; a.a = Math.PI / 2; a.vx = 0; a.vy = v; a.idx = r.track.nearest(a.x, a.y); a.pitCool = 9; let ev = false; for (let i = 0; i < 40 && !ev; i++) { if (a.human) r.setInput(0, {}); r.step(); ev = r.events.some(e => e.type === 'cacciato' && e.c === v0 && e.o === a); } assert.equal(ev, want, 'sosta interrotta ' + who + ' ' + v); if (want) { assert(!v0.pit && !b.car && v0.fuel < 90 && v0.fuel >= f); } }
  let n = 0; for (let s = 1; s <= 6; s++) n += run('casa', s, D, 15).r.cars.reduce((a, c) => a + c.kicked, 0); console.log('soste interrotte dal computer in 6 GP da 15 giri:', n); assert(n > 0);
}
{ const a = run('casa', 7).r, b = run('casa', 7).r; assert.strictEqual(a.t, b.t); assert.deepStrictEqual(a.cars.map(c => c.x), b.cars.map(c => c.x)); console.log('deterministico: ok'); }
{ const kit = Object.assign(S.freshKit(), { gomme: 5, motore: 5, freni: 5, consumi: 5, meccanici: 5, turbo: 20 }); let w = 0; for (let s = 1; s < 7; s++) { const dd = D.map((d, i) => ({ ...d, skill: .75, kit: i === 4 ? kit : undefined })); if (run('gelso', s, dd).r.cars[4].done === 1) w++; } console.log('auto elaborata vince', w, '/ 6'); assert(w >= 5); }
for (const l of Object.keys(map.layouts)) { // a tavoletta contro il muro: mai oltre i muretti
  const dd = D.map((d, i) => ({ ...d, human: i === 0 })); const r = new S.Race(map, { layout: l, seed: 3, laps: 8, drivers: dd, count: 0 }); let burn = 0; for (let i = 0; i < 60 * 60; i++) { r.setInput(0, { gas: 1, turbo: i % 90 < 5 ? 1 : 0, steer: i % 400 < 60 ? .4 : -.15 }); r.step(); if (r.events.some(e => e.type === 'fuoco' && e.c === r.cars[0])) burn++; assert(!fuori(r.track, r.cars[0]), 'giocatore fuori'); } console.log('guida folle', l, 'danni', r.cars[0].dmg | 0, 'fuochi', burn); }
console.log('TUTTO OK');
