// node tests/net.test.js - gare in rete su una rete simulata: ogni "browser" simula la sua auto e vede le altre in ritardo
const assert = require('assert'), fs = require('fs'), path = require('path'); for (const f of ['sim', 'net/protocol', 'net/remote']) require('../game/' + f + '.js');
const S = globalThis.Sim, W = globalThis.NET.wire, map = JSON.parse(fs.readFileSync(path.join(__dirname, '../map/map.json')));
{ // formato: andata e ritorno
  const c = { t: -1234, x: -31.5, y: 27.25, a: -3.1, vx: -28.4, vy: 12.2, w: -5.5, prog: -37, lap: 14, fuel: 51, tyre: 3, dmg: 99, turbos: 200, boost: .003, fire: .04, ko: 3.4, pit: 0, steer: -.5, gas: 1, brake: 0, done: 2, kicked: 7 }, e = W.decode(W.encodeState(c, 70000)); assert.equal(e.ack, 70000 & 0xffff);
  for (const k of ['x', 'y', 'a', 'vx', 'vy', 'w', 'steer', 'ko']) assert(Math.abs(e.car[k] - c[k]) < .02, k + ' ' + e.car[k]); for (const k of ['fuel', 'tyre', 'dmg']) assert(Math.abs(e.car[k] - c[k]) < .3, k); assert.deepEqual([e.car.t, e.car.prog, e.car.lap, e.car.turbos, e.car.pit, e.car.kicked, e.car.gas, e.car.brake, e.car.done], [-1234, -37, 14, 200, 0, 3, true, false, true]);
  assert(e.car.boost > 0 && e.car.fire > 0, 'un residuo piccolo non diventa zero'); assert.equal(W.decode(W.encodeState({ ...c, pit: -1 }, 0)).car.pit, -1); assert.equal(W.decode(new ArrayBuffer(7)), null); const s = W.decode(W.encodeSnap(65537, [[3, new Uint8Array(W.encodeState(c, 0)).slice(3)]])); assert.deepEqual([s.seq, s.cars[0][0], s.cars[0][1].t], [1, 3, -1234]); console.log('formato: ok');
}
/* n browser, ritardo di sola andata (utente -> server -> utente) in secondi, passi da DT su un orologio comune */
function world(layout, n, { seed = 1, laps = 5, lag = .12, jitter = .03, human = false, rules } = {}) {
  const rnd = S.rng(seed * 77), races = [...Array(n)].map((_, me) => new S.Race(map, { layout, laps, seed: seed * 10 + me, count: 0, net: true, rules, drivers: [...Array(n)].map((_, i) => ({ i, id: i, name: 'P' + i, human, skill: .95 - i * .05, remote: i !== me })) }));
  const w = { races, queue: [], step: 0, cut: new Set(), ev: races.map(() => []), last: new Map() };
  w.tick = () => {
    w.step++; const now = w.step * S.DT; races.forEach((r, i) => { r.step(); for (const e of r.events) w.ev[i].push({ type: e.type, c: e.c && e.c.i, t: r.t }); });
    if (w.step % 2 === 0) races.forEach((r, i) => { if (w.cut.has(i)) return; const car = W.decode(W.encodeState({ ...W.stateOf(r.me), t: r.t * 1000 }, 0)).car; races.forEach((q, j) => { if (j === i) return; const key = i + '>' + j, at = Math.max(w.last.get(key) || 0, now + lag + (rnd() - .5) * 2 * jitter); w.last.set(key, at); w.queue.push({ at, j, i, car }); }); });
    w.queue = w.queue.filter(m => { if (m.at > now) return true; races[m.j].receive([[m.i, m.car]]); return false; });
  };
  return w;
}
const pct = (a, q) => a.sort((x, y) => x - y)[Math.min(a.length - 1, a.length * q | 0)], view = (w, j, i) => w.races[j].cars.find(c => c.i === i), truth = (w, i) => w.races[i].me;
for (const layout of ['casa', 'gelso', 'cancello']) { // precisione: dove vedo gli altri contro dove sono davvero
  const err = [], hop = []; for (const seed of [1, 2]) { const w = world(layout, 5, { seed }), prev = new Map(); while (!w.races.every(r => r.me.done) && w.step < 60 * 260) { w.tick(); for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) if (i !== j) { const c = view(w, j, i), t = truth(w, i), k = j * 5 + i, p = prev.get(k); assert(Number.isFinite(c.x + c.y + c.a + c.vx)); err.push(Math.hypot(c.x - t.x, c.y - t.y)); if (p) hop.push(Math.hypot(c.x - p[0], c.y - p[1])); prev.set(k, [c.x, c.y]); } }
    for (let i = 0; i < 40; i++) w.tick(); assert(w.races.every(r => r.me.done), 'non tutti al traguardo'); for (const [j, r] of w.races.entries()) for (const c of r.cars) if (c.remote) { const t = truth(w, c.i); assert(Math.abs(c.prog - t.prog) < 25, 'progressione'); assert.equal(c.lap >= 5, true, 'giri'); } }
  const m = [pct(err, .5), pct(err, .95), pct(err, .99)], h = pct(hop, .999); console.log(layout.padEnd(9), 'errore m 50/95/99%', m.map(v => v.toFixed(2)).join(' / '), ' passo massimo', h.toFixed(2)); assert(m[0] < .45 && m[1] < 2 && h < 1.2, 'previsione imprecisa');
}
for (const [name, rules, most] of [['veloci', { velocita: 160, ripresa: 200, guida: 200, freni: 200 }, .8], ['lente', { velocita: 60, ripresa: 50, guida: 50, freni: 50 }, .45]]) { // la previsione segue le impostazioni della gara
  const err = [], w = world('casa', 3, { rules }); while (!w.races.every(r => r.me.done) && w.step < 60 * 200) { w.tick(); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (i !== j) { const c = view(w, j, i), t = truth(w, i); err.push(Math.hypot(c.x - t.x, c.y - t.y)); } }
  assert(w.races.every(r => r.me.done), 'non tutti al traguardo'); const m = [pct(err, .5), pct(err, .95)]; console.log('auto ' + name + ': errore m 50/95%', m.map(v => v.toFixed(2)).join(' / ')); assert(m[0] < most && m[1] < 2.4, 'previsione imprecisa');
}
const put = (w, i, x, y, a, v, o = {}) => { for (const r of w.races) { const c = r.cars.find(q => q.i === i); Object.assign(c, { x, y, a, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 0, pitCool: 9 }, c.remote ? {} : o); c.idx = r.track.nearest(x, y); c.prog = c.idx; c.net = null; } };
{ // tamponamento: ognuno muove la sua, alla fine sono separate e chi sta davanti e' stato spinto
  const w = world('casa', 2, { human: true, jitter: 0 }); put(w, 0, -8, -16.4, 0, 16); put(w, 1, 0, -16.4, 0, 6); let deep = 0; for (let i = 0; i < 90; i++) { w.races[0].setInput(0, { gas: 1 }); w.tick(); const a = truth(w, 0), b = truth(w, 1); deep = Math.max(deep, 3.6 - Math.hypot(a.x - b.x, a.y - b.y)); }
  const a = truth(w, 0), b = truth(w, 1); console.log('tamponamento: davanti', b.x.toFixed(1), 'dietro', a.x.toFixed(1), 'compenetrazione', deep.toFixed(2)); assert(b.x > a.x + 2.8, 'le auto si sono attraversate'); assert(b.x > 3, 'chi sta davanti non e\' stato spinto'); assert(w.ev[0].some(e => e.type === 'botta') && w.ev[1].some(e => e.type === 'botta'), 'botta vista da uno solo'); assert(a.dmg > 0 && b.dmg > 0);
}
{ // sosta speronata: decide chi e' in piazzola, l'altro lo viene a sapere; una toccata leggera non basta
  for (const [v, want] of [[8, 1], [1.2, 0]]) { const w = world('casa', 2, { human: true, jitter: 0 }), b = map.pit.boxes[1]; w.races.forEach(r => r.t = 3); put(w, 0, -15, -17, 0, 0); put(w, 1, b[0], b[1], 0, 0, { fuel: 30, pitCool: 0 }); for (let i = 0; i < 40; i++) w.tick(); assert(truth(w, 1).pit && view(w, 0, 1).pit, 'in sosta su tutti e due gli schermi');
    put(w, 0, b[0], b[1] - 3.2, Math.PI / 2, v); for (let i = 0; i < 45; i++) w.tick(); assert.equal(truth(w, 1).kicked, want, 'sosta interrotta a ' + v); assert.equal(view(w, 0, 1).kicked, want); assert.equal(!!view(w, 0, 1).pit, !want); assert.equal(w.ev[0].filter(e => e.type === 'cacciato').length, want); } console.log('sosta speronata: ok');
}
{ // fuoco e scoppio si vedono una volta sola anche dagli altri
  const w = world('casa', 2, { human: true }); w.races.forEach(r => r.t = 3); w.races[0].hurt(truth(w, 0), 20, 12); for (let i = 0; i < 60 * 20; i++) w.tick(); const n = t => w.ev[1].filter(e => e.type === t && e.c === 0).length; assert.deepEqual([n('fuoco'), n('scoppio'), n('soccorso')], [1, 1, 1]); w.races[1].hurt(view(w, 1, 0), 50, 50); assert(view(w, 1, 0).dmg < 60, 'i danni di un altro non li decido io'); console.log('fuoco visto dagli altri: ok');
}
{ // linea caduta: l'auto rallenta, diventa un fantasma, poi torna al suo posto
  const w = world('gelso', 2, { seed: 3 }); for (let i = 0; i < 300; i++) w.tick(); w.cut.add(0); for (let i = 0; i < 180; i++) w.tick(); const c = view(w, 1, 0); assert(c.stale && c.speed < 2, 'muta da 3 s: ' + c.speed); w.cut.delete(0); for (let i = 0; i < 60; i++) w.tick(); assert(!c.stale && Math.hypot(c.x - truth(w, 0).x, c.y - truth(w, 0).y) < 2.5, 'non e\' tornata'); console.log('linea caduta: ok');
}
{ // arrivi: il posto segue i tempi, anche se la notizia arriva dopo; chi esce lascia la piazzola
  const r = world('casa', 3).races[0], [me, a, b] = r.cars; r.finish(me, 50.2); assert.equal(me.done, 1); r.finish(a, 50.1); assert.deepEqual([me.done, a.done], [2, 1]); r.finish(a, 1); assert.equal(a.time, 50.1); r.rank(); assert.deepEqual(r.order.map(c => c.i), [1, 0, 2]); r.boxes[2].car = b; r.drop(b); assert(!r.boxes[2].car && r.cars.length === 2); console.log('arrivi: ok');
}
console.log('RETE OK');
