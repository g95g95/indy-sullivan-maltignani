// node tests/sim.test.js  - gare complete senza grafica su tutte le piste
require('../game/sim.js'); const assert = require('assert'), fs = require('fs'), path = require('path'), S = globalThis.Sim;
const map = JSON.parse(fs.readFileSync(path.join(__dirname, '../map/map.json')));
const D = [.95, .85, .8, .72, .65].map((s, i) => ({ name: 'C' + i, skill: s, human: false }));
const fuori = (T, c) => { const i = T.nearest(c.x, c.y, c.idx), l = T.lat(c.x, c.y, i); return l < -T.wall || (l > T.wall && !(T.open(c.x, c.y) && c.y < T.map.pit.top)); };
function run(layout, seed, drivers = D, laps = 8, rules) {
  const r = new S.Race(map, { layout, seed, laps, drivers, count: 0, rules }); let out = 0, n = 0, ev = {};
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
{ // corsia dei box: niente limite di velocita', e in piazzola ci si ferma anche arrivando forte
  const r = new S.Race(map, { layout: 'casa', seed: 1, laps: 10, drivers: [{ name: 'a', human: true }], count: 0 }), c = r.cars[0], put = (x, y, v, a = 0) => { Object.assign(c, { x, y, a, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 0 }); c.idx = r.track.nearest(x, y); };
  let v = 0; put(-14, map.pit.lane, 8); r.setInput(0, { gas: 1 }); while (c.x < 12) { r.step(); assert(r.track.inPit(c.x, c.y)); v = Math.max(v, c.speed); } console.log('in corsia si arriva a', v.toFixed(1), 'm/s'); assert(v > 17, 'corsia ancora limitata');
  const b = r.boxes[0]; c.fuel = 30; c.pitCool = 0; put(b.x, b.y - 4, 18, Math.PI / 2); for (let i = 0; i < 30 && !c.pit; i++) r.step(); assert(c.pit, 'la piazzola non ferma chi arriva forte');
}
{ // impostazioni: sempre valide, quelle normali non cambiano niente, ognuna fa quello che dice
  assert.deepStrictEqual(S.rulesOf({ velocita: 1e9, guida: '150', fuoco: 33, danni: NaN, boh: 1, consumi: 0 }), { ...S.rulesOf(), consumi: 0 }); assert.equal(S.changed(S.rulesOf()).length, 0);
  const plain = run('casa', 7).r, same = run('casa', 7, D, 8, S.rulesOf()).r; assert.deepStrictEqual(plain.cars.map(c => c.x), same.cars.map(c => c.x));
  const solo = (rules, input, n) => { const r = new S.Race(map, { layout: 'casa', seed: 1, laps: 10, drivers: [{ name: 'a', human: true, kit: { turbo: S.rulesOf(rules).turbo } }], count: 0, rules }); r.setInput(0, input); for (let i = 0; i < n; i++) r.step(); return [r, r.cars[0]]; }, drag = (rules, n = 75) => solo(rules, { gas: 1 }, n)[1].speed;
  assert(drag({ velocita: 160 }) > drag({}) * 1.15 && drag({ velocita: 60 }) < drag({}) * .75, 'velocita'); assert(drag({ ripresa: 200 }, 20) > drag({}, 20) * 1.4, 'ripresa'); { const w = g => { const [r, c] = solo({ guida: g }, { gas: 1 }, 60); r.setInput(0, { steer: 1 }); for (let i = 0; i < 12; i++) r.step(); return c.w; }; assert(w(200) > w(100) * 1.2 && w(50) < w(100) * .85, 'guida'); }
  { const stop = f => { const [r, c] = solo({ freni: f }, { gas: 1 }, 60), x = c.x; r.setInput(0, { gas: 0, brake: 1 }); while (c.speed > .5) r.step(); return c.x - x; }; assert(stop(200) < stop(100) * .7 && stop(50) > stop(100) * 1.4, 'freni'); }
  const hit = (rules, f, h = 3) => { const [r, c] = solo(rules, {}, 1); r.t = 3; r.hurt(c, h, f); return c; }; assert(!hit({}, 6).fire && hit({ fuoco: 200 }, 6).fire > 0 && !hit({ fuoco: 0 }, 99, 90).fire && !hit({ fuoco: 50 }, 12).fire, 'incendi'); assert.equal(hit({ danni: 0 }, 6).dmg, 0); assert.equal(hit({ danni: 200 }, 6).dmg, 6);
  { const f = c => 100 - solo({ consumi: c }, { gas: 1 }, 75)[1].fuel; assert.equal(f(0), 0); assert(Math.abs(f(200) / f(100) - 2) < .01, 'consumi'); } assert.equal(solo({ turbo: 0 }, { gas: 1, turbo: 1 }, 30)[1].boost, 0); assert.equal(solo({ turbo: 20 }, { gas: 1, turbo: 1 }, 30)[1].turbos, 19);
  const T = [{ velocita: 160, guida: 50, freni: 50, ripresa: 200, fuoco: 200, danni: 200, consumi: 200, turbo: 20 }, { velocita: 160, ripresa: 200, guida: 200, freni: 200, turbo: 20 }, { velocita: 60, ripresa: 50, guida: 50, freni: 50, turbo: 0 }];
  T.forEach((rules, i) => { const l = Object.keys(map.layouts)[i % 3], { r, out } = run(l, 1, D, 8, rules); console.log('impostazioni estreme', i + 1, l, 'tempi', r.order[0].time.toFixed(1), '-', r.order[4].time && r.order[4].time.toFixed(1), 'fuori', (out * 100).toFixed(2) + '%'); assert(r.cars.every(c => c.done), 'non tutti al traguardo'); assert(out < .002, 'auto fuori pista'); });
  const dd = D.map((d, i) => ({ ...d, human: i === 0, kit: { turbo: 20, motore: 5 } })); for (const l of Object.keys(map.layouts)) { const r = new S.Race(map, { layout: l, seed: 3, laps: 50, drivers: dd, count: 0, rules: T[0] }); for (let i = 0; i < 60 * 40; i++) { r.setInput(0, { gas: 1, turbo: i % 90 < 5 ? 1 : 0, steer: i % 400 < 60 ? .4 : -.15 }); r.step(); r.cars[0].turbos = 20; assert(!fuori(r.track, r.cars[0]), 'al massimo si passa attraverso i muretti'); } } console.log('impostazioni: ok');
}
console.log('TUTTO OK');
