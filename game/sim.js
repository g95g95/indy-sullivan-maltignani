/* INDY SULLIVAN 500 - simulazione di gara, deterministica e senza grafica (gira anche in Node per i test).
   Unita': metri e secondi. x = est, y = nord. Angoli in radianti antiorari da +x. */
(function (root) {
  'use strict';
  const DT = 1 / 60, TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  const wrap = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ---- pista: spline chiusa della mezzeria, larghezza costante, muretti a distanza fissa, corsia box ---- */
  class Track {
    constructor(map, layout) {
      const P = map.layouts[layout].line, n = P.length, raw = []; this.map = map; this.layout = layout; this.hw = map.half_width; this.wall = this.hw + 1;
      for (let i = 0; i < n; i++) for (let k = 0; k < 40; k++) {
        const f = k / 40, [a, b, c, d] = [P[(i + n - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]];
        raw.push([0, 1].map(q => .5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f)));
      }
      const cum = [0]; for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
      this.len = cum[raw.length]; const N = this.N = Math.round(this.len * 2), mid = this.mid = []; let j = 0;
      for (let i = 0; i < N; i++) { const s = i / N * this.len; while (cum[j + 1] < s) j++; const f = (s - cum[j]) / (cum[j + 1] - cum[j]), a = raw[j], b = raw[(j + 1) % raw.length]; mid.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f)]); }
      const dirs = Q => Q.map((p, i) => { const q = Q[(i + 1) % N], r = Q[(i + N - 1) % N]; return Math.atan2(q[1] - r[1], q[0] - r[0]); }); const D = this.mdir = dirs(mid); this.nrm = D.map(a => [-Math.sin(a), Math.cos(a)]);
      const o = new Float64Array(N), lim = this.hw - 1.25, S = 7;                    // traiettoria: si tira il filo dentro la carreggiata
      for (let t = 0; t < 260; t++) for (let i = 0; i < N; i++) { const a = (i + N - S) % N, b = (i + S) % N, A = this.nrm; const x = (mid[a][0] + A[a][0] * o[a] + mid[b][0] + A[b][0] * o[b]) / 2 - mid[i][0], y = (mid[a][1] + A[a][1] * o[a] + mid[b][1] + A[b][1] * o[b]) / 2 - mid[i][1]; o[i] = clamp(o[i] * .4 + .6 * (x * A[i][0] + y * A[i][1]), -lim, lim); }
      this.off = o; this.pts = mid.map((p, i) => [p[0] + this.nrm[i][0] * o[i], p[1] + this.nrm[i][1] * o[i]]); this.dir = dirs(this.pts);
      this.curv = this.pts.map((p, i) => { const a = this.pts[(i + N - 5) % N], b = this.pts[(i + 5) % N]; return Math.abs(wrap(this.dir[(i + 4) % N] - this.dir[(i + N - 4) % N])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) * .8); });
      const B = map.pit, x = B.x[0] + .8, y = B.line + 1, t = B.top, q = B.x[0] + 5; this.walls = [[[x, y], [q, t]], [[q, t], [-q, t]], [[-q, t], [-x, y]]]; this.isle = [[B.island[0] + .3, B.line + .4], [B.island[1] - .3, B.line + .4]];
    }
    height(y) { const g = this.map.ground, t = clamp((y - g.y_low) / (g.y_high - g.y_low), 0, 1); return g.z_top * t * t * (3 - 2 * t); }
    slope(y) { const g = this.map.ground, w = g.y_high - g.y_low, t = clamp((y - g.y_low) / w, 0, 1); return g.z_top * 6 * t * (1 - t) / w; }
    nearest(x, y, hint) {
      let bi = 0, bd = 1e9; const N = this.N, M = this.mid;
      if (hint == null) { for (let i = 0; i < N; i++) { const p = M[i], d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; }
      for (let k = -9; k <= 12; k++) { const i = (hint + k + N) % N, p = M[i], d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; bi = i; } } return bi;
    }
    lat(x, y, i) { const p = this.mid[i], n = this.nrm[i]; return (x - p[0]) * n[0] + (y - p[1]) * n[1]; }
    /* lato box aperto: tra i due imbocchi il muretto interno non c'e' */
    open(x, y) { const B = this.map.pit; return y < B.top + .5 && Math.abs(x) < -B.x[0] - .8; }
    inPit(x, y) { const B = this.map.pit; return y > B.line + .5 && y < B.top && Math.abs(x) < -B.x[0] - 1; }
    surface(x, y, i) { return Math.abs(this.lat(x, y, i)) < this.hw || this.open(x, y) ? 'asfalto' : 'terra'; }
  }

  /* ---- potenziamenti dell'officina (idea e voci dall'arcade, prezzi nostri) ---- */
  const UPGRADES = [
    { id: 'gomme', name: 'Gomme', max: 5, cost: 40, info: 'più tenuta, durano di più' },
    { id: 'motore', name: 'Motore', max: 5, cost: 50, info: 'velocità e ripresa' },
    { id: 'freni', name: 'Freni', max: 5, cost: 30, info: 'staccate più corte' },
    { id: 'consumi', name: 'Consumi', max: 5, cost: 30, info: 'meno benzina a giro' },
    { id: 'meccanici', name: 'Meccanici', max: 5, cost: 30, info: 'soste ai box più rapide' },
    { id: 'turbo', name: 'Turbo +5', max: 99, cost: 10, info: 'cinque colpi in più' }
  ];
  const PRIZES = [150, 110, 80, 60, 40], POINTS = [10, 7, 5, 3, 1];
  const freshKit = () => ({ gomme: 0, motore: 0, freni: 0, consumi: 0, meccanici: 0, turbo: 8 });

  /* ---- impostazioni della gara: valgono per tutte le auto, da soli e in rete. 'std' e' il gioco com'e' stato tarato ---- */
  const RULES = [
    { id: 'velocita', name: 'Velocità', min: 60, max: 160, step: 10, std: 100, info: 'punta massima' },
    { id: 'ripresa', name: 'Ripresa', min: 50, max: 200, step: 25, std: 100, info: 'quanto spinge il motore' },
    { id: 'guida', name: 'Guidabilità', min: 50, max: 200, step: 25, std: 100, info: 'bassa: sbanda. Alta: sui binari' },
    { id: 'freni', name: 'Freni', min: 50, max: 200, step: 25, std: 100, info: 'potenza in staccata' },
    { id: 'fuoco', name: 'Incendi', min: 0, max: 200, step: 25, std: 100, info: 'facilità con cui prendono fuoco' },
    { id: 'danni', name: 'Danni', min: 0, max: 200, step: 25, std: 100, info: 'quanto fa male una botta' },
    { id: 'consumi', name: 'Consumi', min: 0, max: 200, step: 25, std: 100, info: 'benzina e gomme' },
    { id: 'turbo', name: 'Turbo', min: 0, max: 20, step: 2, std: 8, info: 'colpi alla partenza' }
  ];
  const allowed = (r, v) => Number.isInteger(v) && v >= r.min && v <= r.max && (v - r.min) % r.step === 0;
  const rulesOf = o => Object.fromEntries(RULES.map(r => [r.id, o && allowed(r, o[r.id]) ? o[r.id] : r.std]));    // sempre complete e valide, qualunque cosa arrivi
  const changed = o => RULES.filter(r => o[r.id] !== r.std);

  const HOT = 8.5, KO = 3.4, RAM = 2.4;                                                     // m/s d'urto che incendiano, secondi fermi dopo lo scoppio
  class Car {
    constructor(i, d) {
      Object.assign(this, { i, name: d.name, human: d.human, id: d.id, remote: !!d.remote, skill: d.skill || .8, kit: Object.assign(freshKit(), d.kit), x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0, fuel: 100, tyre: 100, dmg: 0, boost: 0, lap: 0, prog: 0, idx: 0, best: 0, last: 0, t0: 0, done: 0, pos: i + 1, pit: null, pitCool: 0, stuck: 0, skid: 0, wrong: 0, offs: 0, offT: 0, inp: { steer: 0, gas: 0, brake: 0, turbo: 0 }, hit: 0, wantPit: false, stops: 0, near: 0, fire: 0, burn: 0, ko: 0, fires: 0, kicked: 0, ram: null });
      this.turbos = this.kit.turbo;
    }
    get speed() { return Math.hypot(this.vx, this.vy); }
  }

  class Race {
    constructor(map, opt) {
      this.map = map; this.rules = rulesOf(opt.rules); const g = this.rules; this.mul = { top: g.velocita / 100, acc: g.ripresa / 100, turn: Math.sqrt(g.guida / 100), grip: g.guida / 100, brake: g.freni / 100, fire: g.fuoco / 100, dmg: g.danni / 100 }; this.track = new Track(map, opt.layout); this.laps = opt.laps || 8; this.rand = rng(opt.seed || 1); this.t = 0; this.count = opt.count == null ? 3.6 : opt.count; this.events = []; this.over = false; this.finished = 0; this.flag = false; this.net = !!opt.net;   // net: gara in rete, le auto remote le muove net/remote.js
      const tank = Math.min(this.laps * .74, 6.2); const use = g.consumi / 100; this.rate = { fuel: 100 / (tank * this.track.len) * use, tyre: 100 / (tank * 1.28 * this.track.len) * use };   // un pieno non basta mai; nei GP lunghi servono piu' soste
      this.cars = opt.drivers.map((d, i) => new Car(d.i == null ? i : d.i, d)); this.me = this.net ? this.cars.find(c => !c.remote) : null; this.boxes = map.pit.boxes.map(b => ({ x: b[0], y: b[1], car: null }))   /* ognuno ha la sua piazzola, del suo colore */;
      const T = this.track, order = opt.grid || this.cars.map((c, i) => i), s = map.start.x;
      order.forEach((ci, k) => { const c = this.cars[ci]; c.x = s - 3.4 - (k >> 1) * 5.2 - (k % 2) * 2.2; c.y = map.start.y + (k % 2 ? -1.45 : 1.45); c.idx = T.nearest(c.x, c.y); c.prog = c.idx > T.N / 2 ? c.idx - T.N : c.idx; c.lap = 0; c.offs = (k % 2 ? -1 : 1) * .8; });
      this.rank();
    }
    ev(type, o) { this.events.push(Object.assign({ type }, o)); }
    setInput(i, inp) { Object.assign(this.cars[i].inp, inp); }
    step() {
      const T = this.track; this.events.length = 0;
      if (this.count > 0) { const b = Math.ceil(this.count); this.count -= DT; const a = Math.ceil(this.count); if (a !== b && a <= 3) this.ev(a > 0 ? 'luce' : 'via', { n: a }); return; }
      this.t += DT;
      for (const c of this.cars) { if (c.remote) { root.Sim.remote.follow(this, c); continue; } if (!c.human || c.done) this.drive(c); this.physics(c); }
      this.collide(); for (const c of this.cars) if (!c.remote) { this.wallsOf(c); this.progress(c); } this.rank();
      if (!this.over && !this.net && this.cars.every(c => c.done || (!c.human && this.cars.filter(q => q.human).every(q => q.done) && this.cars.some(q => q.human)))) { this.over = true; this.ev('fine', {}); }
    }
    physics(c) {
      const T = this.track, k = c.kit, M = this.mul, I = c.inp, inPit = T.inPit(c.x, c.y); c.hit *= .9; c.pitCool -= DT;
      if (c.pit) return this.service(c); if (c.ko > 0) return this.wreck(c); if (c.fire) this.flames(c);
      let turn = clamp(I.steer, -1, 1), gas = clamp(I.gas, 0, 1), brake = clamp(I.brake, 0, 1); const dry = c.fuel <= 0, broken = c.dmg >= 100;
      const dirt = T.surface(c.x, c.y, c.idx) === 'terra' && !inPit, wear = .8 + .2 * c.tyre / 100, cs = Math.cos(c.a), sn = Math.sin(c.a); c.dirt = dirt;
      let vf = c.vx * cs + c.vy * sn, vl = -c.vx * sn + c.vy * cs; const v = Math.abs(vf);
      let top = (21 + k.motore * .8) * M.top - c.dmg * .04, acc = (15.5 + k.motore * 1.3) * M.acc;
      if (I.turbo && !c._t && c.turbos > 0 && c.boost <= 0 && !dry && !broken) { c.turbos--; c.boost = .95; this.ev('turbo', { c }); } c._t = I.turbo;
      if (c.boost > 0) { c.boost -= DT; top *= 1.34; acc *= 2.2; gas = 1; }
      if (c.fire) top *= .92; if (dry) { top = 5.5; acc = 6; } if (broken) top = Math.min(top, 7.5); if (dirt) top *= .74; if (!c.human && c.rub) top *= c.rub;
      if (gas) vf += acc * gas * Math.max(0, 1 - Math.max(0, vf) / top) * 1.25 * DT; if (vf > top) vf -= (vf - top) * 2.8 * DT;
      if (brake) { vf > .1 ? vf = Math.max(0, vf - (29 + k.freni * 5) * M.brake * brake * DT) : vf = Math.max(-5, vf - 11 * brake * DT); } else if (!gas) vf -= Math.sign(vf) * Math.min(v, (6 + k.freni * 1.4) * DT);
      vf -= 9.81 * .5 * T.slope(c.y) * sn * DT;                                    // in discesa verso sud si corre, in salita si fatica
      const agile = clamp(v / 5, 0, 1) * (vf < 0 ? -1 : 1) * (1 - .2 * clamp((v - 15) / 13, 0, 1)), rate = (3.3 + k.gomme * .1) * wear * M.turn;
      c.w += (turn * rate * agile - c.w) * Math.min(1, 13 * DT); c.a = wrap(c.a + c.w * DT);
      const grip = (6.6 + k.gomme * .75) * M.grip * (dirt ? .72 : 1) * wear * (c.boost > 0 ? .85 : 1); c.skid = Math.abs(vl); vl *= Math.exp(-grip * DT); vf -= Math.min(Math.abs(vf), Math.abs(vl) * 1.2 * DT) * Math.sign(vf);
      c.vx = cs * vf - sn * vl; c.vy = sn * vf + cs * vl; c.x += c.vx * DT; c.y += c.vy * DT;
      const d = Math.hypot(c.vx, c.vy) * DT;
      if (!c.done) { c.fuel = Math.max(0, c.fuel - this.rate.fuel * d * (c.boost > 0 ? 1.7 : 1) * (1 - k.consumi * .075)); c.tyre = Math.max(0, c.tyre - this.rate.tyre * (d + c.skid * .016) * (1 - k.gomme * .07)); if (c.fuel <= 0 && !dry) this.ev('secco', { c }); }
      const b = this.boxes[c.i]; if (b && !b.car && c.pitCool <= 0 && !c.done && (c.fuel < 88 || c.dmg > 12 || c.tyre < 80 || c.fire) && Math.hypot(b.x - c.x, (b.y - c.y) * 1.25) < 2.5) { b.car = c; c.pit = { box: b, t: 0 }; c.stops++; c.vx = c.vy = 0; this.ev('box', { c }); }
    }
    service(c) {                                                                   // sosta: il pilota puo' ripartire prima premendo TURBO
      const p = c.pit, m = 1 + c.kit.meccanici * .28, a = 0; p.t += DT; c.x += (p.box.x - c.x) * .14; c.y += (p.box.y - c.y) * .14; c.a = wrap(c.a + wrap(a - c.a) * .14); c.w = 0;
      if (c.fire && p.t > .9) { c.fire = 0; this.ev('spento', { c }); }
      if (p.t > .35 && !c.fire) { c.fuel = Math.min(100, c.fuel + 27 * m * DT); c.tyre = Math.min(100, c.tyre + 34 * m * DT); c.dmg = Math.max(0, c.dmg - 34 * m * DT); }
      const full = c.fuel >= 100 && c.tyre >= 100 && c.dmg <= 0, need = c.human ? 100 : c.pitGoal || 100;
      if (full || (!c.human && c.fuel >= need && c.dmg < 15) || (c.human && !c.done && c.inp.turbo && p.t > .8)) { p.box.car = null; c.pit = null; c.pitCool = 4; c.wantPit = false; c._t = 1; c.vx = 6; c.turbos += c.turbos < 3 && this.rules.turbo ? 2 : 0; this.ev('riparte', { c }); }
    }
    /* sosta interrotta: chi viene speronato in piazzola perde il posto e tiene solo quello che ha gia' caricato */
    evict(c, by, vx, vy) { c.pit.box.car = null; c.pit = null; c.pitCool = 1.6; c.vx = vx * .8; c.vy = vy * .8; c.w = (this.rand() - .5) * 6; c.kicked++; c.wantPit = !!c.fire || c.fuel < 45 || c.dmg > 60; this.ev('cacciato', { c, o: by, x: c.x, y: c.y }); }
    collide() {
      const C = this.cars, R = .86, D = .95;                                         // ogni auto = due cerchi, davanti e dietro
      for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
        const a = C[i], b = C[j]; if ((a.remote && b.remote) || a.stale || b.stale) continue; if (Math.abs(a.x - b.x) > 4 || Math.abs(a.y - b.y) > 4) continue;
        for (const p of [D, -D]) for (const q of [D, -D]) {
          const dx = b.x + Math.cos(b.a) * q - a.x - Math.cos(a.a) * p, dy = b.y + Math.sin(b.a) * q - a.y - Math.sin(a.a) * p, d = Math.hypot(dx, dy) || .01; if (d >= 2 * R) continue;
          const nx = dx / d, ny = dy / d, hv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (hv < -RAM && !!a.pit !== !!b.pit && !(a.pit ? a : b).remote) a.pit ? this.evict(a, b, -nx * -hv, -ny * -hv) : this.evict(b, a, nx * -hv, ny * -hv);
          const o = (2 * R - d), fa = a.pit ? 0 : b.pit ? 1 : .5, fb = 1 - fa; a.x -= nx * o * fa; a.y -= ny * o * fa; b.x += nx * o * fb; b.y += ny * o * fb;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (rv < 0) { const J = -rv * 1.25; if (!a.pit) { a.vx -= nx * J * fa; a.vy -= ny * J * fa; a.w += (nx * -Math.sin(a.a) + ny * Math.cos(a.a)) * p * -J * .1; } if (!b.pit) { b.vx += nx * J * fb; b.vy += ny * J * fb; b.w += (nx * -Math.sin(b.a) + ny * Math.cos(b.a)) * q * J * .1; } if (rv < -4.4) { const h = (-rv - 3.6) * 1.3; const fa = a.fire, fb = b.fire; this.hurt(a, h, -rv, fb); this.hurt(b, h, -rv, fa); this.ev('botta', { c: a, o: b, x: a.x + dx / 2, y: a.y + dy / 2, f: -rv }); } }
        }
      }
    }
    /* Fuoco: una botta forte (o l'ennesima su un'auto gia' malconcia) incendia. Da li' c'e' circa un giro per arrivare ai box;
       se non ci si arriva scoppia, un commissario la spegne e si riparte ammaccati. Nessuno viene eliminato. */
    hurt(c, h, f = 0, near = 0) {
      if (c.pit || c.done || c.ko > 0 || c.remote) return; const F = this.mul.fire; c.hit = 1; c.dmg = Math.min(99, c.dmg + h * this.mul.dmg);
      if (!c.fire && this.t > 2 && F && (f > (near ? 5 : HOT) / F || c.dmg > 58 / F)) { c.fire = this.track.len * .082; c.burn = (100 - Math.min(80, c.dmg)) / c.fire; c.fires++; this.ev('fuoco', { c }); }
    }
    flames(c) {
      if (c.done) { c.fire = Math.max(0, c.fire - 3 * DT); return; }
      c.fire = Math.max(1e-6, c.fire - DT); c.dmg = Math.min(99, c.dmg + c.burn * DT);
      if (c.fire <= 1e-6) { c.fire = 0; c.ko = KO; c.boost = 0; c.dmg = 100; c.w = (this.rand() - .5) * 14; this.ev('scoppio', { c, x: c.x, y: c.y }); }
    }
    wreck(c) {
      c.ko -= DT; const k = Math.exp(-2.6 * DT); c.vx *= k; c.vy *= k; c.w *= k; c.a = wrap(c.a + c.w * DT); c.x += c.vx * DT; c.y += c.vy * DT;
      if (c.ko <= 0) { c.ko = 0; c.dmg = 55; c.w = 0; c.vx = c.vy = 0; if (Math.abs(wrap(c.a - this.track.mdir[c.idx])) > .5) c.a = this.track.mdir[c.idx]; this.ev('soccorso', { c }); }
    }
    wallsOf(c) {
      if (c.pit) return; const T = this.track, R = .84, D = .95;
      const push = (p, nx, ny, o) => {                                             // nx,ny = verso la pista; o = quanto e' entrata nel muro
        c.x += nx * o; c.y += ny * o; const vn = c.vx * nx + c.vy * ny; if (vn >= 0) return; c.vx -= nx * vn * 1.3; c.vy -= ny * vn * 1.3; c.vx *= .985; c.vy *= .985; c.w += (-Math.sin(c.a) * nx + Math.cos(c.a) * ny) * p * -vn * .18;
        if (vn < -5) { this.hurt(c, (-vn - 3.8) * 2.2, -vn); this.ev('muro', { c, x: c.x + Math.cos(c.a) * p - nx * R, y: c.y + Math.sin(c.a) * p - ny * R, f: -vn / 2 }); }
      };
      for (const p of [D, -D]) {
        const at = () => [c.x + Math.cos(c.a) * p, c.y + Math.sin(c.a) * p]; let [x, y] = at(); const i = T.nearest(x, y, c.idx), l = T.lat(x, y, i), n = T.nrm[i], far = T.wall - R;
        if (l < -far) push(p, n[0], n[1], -far - l); else if (l > far && !T.open(x, y)) push(p, -n[0], -n[1], l - far);
        if (y > T.map.pit.line - 1.5 && y < T.map.pit.top + 2) for (const [a, b] of [...T.walls, T.isle]) { [x, y] = at(); const r = b === T.isle[1] ? R + .3 : R, ex = b[0] - a[0], ey = b[1] - a[1], t = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey), 0, 1), dx = x - a[0] - ex * t, dy = y - a[1] - ey * t, d = Math.hypot(dx, dy); if (d < r && d > 1e-6) push(p, dx / d, dy / d, r - d); }
      }
    }
    progress(c) {
      const T = this.track, N = T.N; let i = T.nearest(c.x, c.y, c.idx), d = i - c.idx; if (d > N / 2) d -= N; if (d < -N / 2) d += N;
      const p = T.mid[i]; if ((p[0] - c.x) ** 2 + (p[1] - c.y) ** 2 > 200) { i = T.nearest(c.x, c.y); d = i - c.idx; if (d > N / 2) d -= N; if (d < -N / 2) d += N; }
      c.idx = i; c.prog += d; c.wrong = Math.abs(wrap(c.a - T.mdir[i])) > 2.1 && c.speed > 3 ? c.wrong + DT : 0;
      const L = Math.floor(c.prog / N); if (L > c.lap && c.prog > 0) { c.lap = L; const t = this.t - c.t0; c.t0 = this.t; if (!c.done) { c.last = t; if (!c.best || t < c.best) { c.best = t; } this.ev('giro', { c, t }); if (L === this.laps - 1 && !this.flag) { this.flag = true; this.ev('ultimo', { c }); } if (L >= this.laps) this.finish(c, this.t); } }
    }
    /* in rete i tempi degli altri li da' il server e possono arrivare dopo il proprio: il posto si ricalcola */
    finish(c, time) { if (c.done) return; this.finished++; c.time = time; c.done = 1; this.cars.filter(q => q.done).sort((a, b) => a.time - b.time || (a === c) - (b === c)).forEach((q, i) => q.done = i + 1); this.ev('arrivo', { c }); }
    receive(cars) { root.Sim.remote.receive(this, cars); }
    drop(c) { this.cars = this.cars.filter(q => q !== c); for (const b of this.boxes) if (b.car === c) b.car = null; this.rank(); }
    rank() { const o = this.order = this.cars.slice().sort((a, b) => (a.done && b.done) ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.prog - a.prog); o.forEach((c, i) => c.pos = i + 1); return o; }

    /* ---- pilota automatico ---- */
    drive(c) {
      const T = this.track, N = T.N, I = c.inp, sk = c.skill, m = N / T.len; if (c.pit || c.ko > 0) return;
      c.offT -= DT; if (c.offT <= 0) { c.offT = 1 + this.rand() * 2.2; c.offs = (this.rand() - .5) * (3.4 - sk * 2); }
      const lapsLeft = this.laps - c.prog / N, need = lapsLeft * T.len * this.rate.fuel * (1 - c.kit.consumi * .075) * 1.05;
      if (!c.wantPit && !c.done && ((c.fuel < 24 + c.i * 3 && c.fuel < need) || ((c.dmg > 72 || c.fire) && lapsLeft > (c.fire ? .5 : 1.3)))) { c.wantPit = true; c.pitGoal = Math.min(100, need + 12); }
      const k0 = (c.idx + Math.round((3 + c.speed * .24) * m)) % N, da = T.dir[k0]; let off = c.offs;
      for (const o of this.cars) if (o !== c && !o.pit) {                           // scarta chi sta davanti ed e' piu' lento
        const dx = o.x - c.x, dy = o.y - c.y, f = dx * Math.cos(c.a) + dy * Math.sin(c.a), l = -dx * Math.sin(c.a) + dy * Math.cos(c.a); if (f > .5 && f < 7.5 && Math.abs(l) < 2.1 && o.speed < c.speed + 1.5) off += (l > 0 ? -2.3 : 2.3) * (1 - f / 10);
      }
      const lim = T.hw - 1.05, o = clamp(T.off[k0] + off, -lim, lim); let tx = T.mid[k0][0] + T.nrm[k0][0] * o, ty = T.mid[k0][1] + T.nrm[k0][1] * o, vmax = 99;
      const P = this.map.pit, b = this.boxes[c.i], inPit = T.inPit(c.x, c.y), M = this.mul, hold = Math.min(1, M.brake, M.grip), slow = (v, d) => Math.sqrt(v * v + 26 * hold * Math.max(0, d)), ahead = 4 + Math.max(0, c.speed - 9) * .15;   // niente limitatore ai box: la velocita' giusta in corsia se la sceglie il pilota
      if (c.wantPit && !c.done && c.y < P.top) {                                    // ai box: imbocco, corsia, piazzola
        if (!inPit && c.x < P.island[0] - 1 && c.x > -27 && c.y < -11) { tx = Math.max(-18, c.x + 3); ty = c.x < -20 ? -15 : -12; vmax = c.x < -23 ? 11 : 8; }
        else if (inPit && c.x < b.x + 1) { const dx = b.x - c.x; tx = dx > 7 ? c.x + ahead : b.x + .6; ty = dx > 7 ? P.lane + .2 : b.y; vmax = dx > 7 ? Math.min(c.x < P.island[0] ? 8.5 : 99, slow(8, dx - 7)) : 7; }
      }
      if (inPit && !(c.wantPit && c.x < b.x + 1)) { const d = P.island[1] - c.x; tx = c.x + (d > 0 ? ahead : 4); ty = d > 0 ? P.lane : -14.4; vmax = d > 0 ? slow(8.5, d - 1) : 8.5; }
      if (inPit && c.x > P.island[0]) for (const o of this.cars) if (o !== c && !o.pit && o.x > c.x + 1 && o.x < c.x + 14 && Math.abs(o.y - c.y) < 2.2) vmax = Math.min(vmax, slow(o.speed, o.x - c.x - 5));   // in corsia si tiene la distanza
      if (inPit && !c.fire) for (const o of this.cars) if (o !== c && o.pit && o.x > c.x + 1.5 && o.x < c.x + 9) {   // anche il computer, ogni tanto, va a rompere la sosta agli altri
        if (!c.ram || c.ram.p !== o.pit) c.ram = { p: o.pit, go: this.rand() < .08 + .2 * sk }; if (c.ram.go) { tx = o.x; ty = o.y; vmax = 9; } break;
      }
      const err = wrap(Math.atan2(ty - c.y, tx - c.x) - c.a); I.steer = clamp(err * 3.2, -1, 1);
      let k = 0, vc = 99; const hug = Math.min(M.grip, 1.5), see = 15 * Math.max(1, M.top * M.top / Math.min(1, M.brake)); for (let q = 0; q < see * m; q += 2) { k = T.curv[(c.idx + q) % N]; vc = Math.min(vc, Math.sqrt((30 + sk * 26 + c.kit.gomme * 4) * hug / Math.max(k, .02) + 2 * (20 + c.kit.freni * 2) * Math.min(M.brake, 1.5) * q / m * .8)); } vmax = Math.min(vmax, vc * (c.done ? .6 : 1));
      I.gas = c.speed < vmax ? 1 : 0; I.brake = c.speed > vmax + 1.2 ? .9 : 0; if (Math.abs(err) > 1.4 && c.speed > 8) { I.gas = 0; I.brake = .4; }
      let str = 0; for (let q = 0; q < 17 * m; q += 3) str = Math.max(str, T.curv[(c.idx + q) % N]);
      I.turbo = !c.done && !c.wantPit && c.turbos > 0 && str < .05 && Math.abs(err) < .16 && c.boost <= 0 && this.t > 1.2 && this.rand() < .012 + .02 * sk ? 1 : 0;
      const lead = Math.max(0, ...this.cars.filter(q => q.human && !q.done).map(q => q.prog)), gap = (c.prog - lead) / m; c.rub = this.cars.some(q => q.human) ? clamp(1 - gap * .0013, .94, 1.04) * (.86 + .14 * sk) : .86 + .14 * sk;   // elastico leggero, come in sala giochi
      if (c.speed < 1.4 && !c.pit && !c.ko) c.stuck += DT; else c.stuck = Math.max(0, c.stuck - DT * 2); if (c.stuck > 1) c.back = .9, c.stuck = 0; if (c.back > 0) { c.back -= DT; I.gas = 0; I.brake = 1; I.steer = -I.steer; }
    }
  }
  root.Sim = { DT, KO, Track, Race, RULES, allowed, rulesOf, changed, UPGRADES, PRIZES, POINTS, freshKit, rng, clamp, wrap };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = globalThis.Sim;
