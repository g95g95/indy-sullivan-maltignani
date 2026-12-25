/* INDY SULLIVAN 500 - simulazione di gara, deterministica e senza grafica (gira anche in Node per i test).
   Unita': metri e secondi. x = est, y = nord. Angoli in radianti antiorari da +x. */
(function (root) {
  'use strict';
  const DT = 1 / 60, TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  const wrap = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ---- pista: spline chiusa della traiettoria, muri, superfici ---- */
  class Track {
    constructor(map, layout, reverse) {
      const L = map.layouts[layout]; this.map = map; this.layout = layout; this.reverse = !!reverse; this.inner = L.inner; this.outer = L.outer;
      let P = L.line.slice(); if (reverse) P = [P[0]].concat(P.slice(1).reverse());
      const n = P.length, raw = [];
      for (let i = 0; i < n; i++) for (let k = 0; k < 24; k++) {
        const f = k / 24, [a, b, c, d] = [P[(i + n - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]];
        raw.push([0, 1].map(q => .5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f)));
      }
      const cum = [0]; for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
      this.len = cum[raw.length]; const N = this.N = Math.round(this.len * 4); this.pts = []; let j = 0;
      for (let i = 0; i < N; i++) { const s = i / N * this.len; while (cum[j + 1] < s) j++; const f = (s - cum[j]) / (cum[j + 1] - cum[j]), a = raw[j], b = raw[(j + 1) % raw.length]; this.pts.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f)]); }
      this.dir = this.pts.map((p, i) => { const q = this.pts[(i + 2) % N], r = this.pts[(i + N - 2) % N]; return Math.atan2(q[1] - r[1], q[0] - r[0]); });
      this.curv = this.pts.map((p, i) => Math.abs(wrap(this.dir[(i + 5) % N] - this.dir[(i + N - 5) % N])) / (10 * this.len / N));
      const seg = (poly, side) => poly.map((a, i) => ({ a, b: poly[(i + 1) % poly.length], side }));
      this.walls = seg(this.inner, 1).concat(seg(this.outer, -1));
    }
    height(y) { const g = this.map.ground, t = clamp((y - g.y_low) / (g.y_high - g.y_low), 0, 1); return g.z_top * t * t * (3 - 2 * t); }
    slope(y) { const g = this.map.ground, w = g.y_high - g.y_low, t = clamp((y - g.y_low) / w, 0, 1); return g.z_top * 6 * t * (1 - t) / w; }
    nearest(x, y, hint) {
      let bi = 0, bd = 1e9; const N = this.N;
      if (hint == null) { for (let i = 0; i < N; i++) { const p = this.pts[i], d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; }
      for (let k = -14; k <= 20; k++) { const i = (hint + k + N) % N, p = this.pts[i], d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; bi = i; } } return bi;
    }
    /* travertino: aderenza piena; ghiaia: si scoda; prato: scivola */
    surface(x, y) { if (y > 3.6 && y < 12 && x > -10.5 && x < 11) return 'pietra'; if (y > 12.2 || (y > 9 && this.layout === 'giardino' && x > 11)) return 'erba'; return 'ghiaia'; }
    inPit(x, y) { const p = this.map.pit; return x > p.x[0] && x < p.x[1] && y > p.y[0] && y < p.y[1] + 1; }
  }
  const SURF = { pietra: { grip: 1.12, roll: 1 }, ghiaia: { grip: 1, roll: 1 }, erba: { grip: .86, roll: .95 } };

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

  class Car {
    constructor(i, d) {
      Object.assign(this, { i, name: d.name, human: d.human, skill: d.skill || .8, kit: Object.assign(freshKit(), d.kit), x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0, fuel: 100, tyre: 100, dmg: 0, boost: 0, lap: 0, prog: 0, idx: 0, best: 0, last: 0, t0: 0, done: 0, pos: i + 1, pit: null, pitCool: 0, stuck: 0, skid: 0, wrong: 0, offs: 0, offT: 0, inp: { steer: 0, gas: 0, brake: 0, turbo: 0 }, hit: 0, wantPit: false, stops: 0, near: 0 });
      this.turbos = this.kit.turbo;
    }
    get speed() { return Math.hypot(this.vx, this.vy); }
  }

  class Race {
    constructor(map, opt) {
      this.map = map; this.track = new Track(map, opt.layout, opt.reverse); this.laps = opt.laps || 8; this.rand = rng(opt.seed || 1); this.t = 0; this.count = opt.count == null ? 3.6 : opt.count; this.events = []; this.over = false; this.finished = 0; this.flag = false;
      this.rate = { fuel: 100 / (this.laps * this.track.len * .74), tyre: 100 / (this.laps * this.track.len * .95) };   // un pieno non basta: serve almeno una sosta
      this.cars = opt.drivers.map((d, i) => new Car(i, d)); this.boxes = map.pit.boxes.map(b => ({ x: b[0], y: b[1], car: null }));
      const T = this.track, order = opt.grid || this.cars.map((c, i) => i), s = map.start.x, r = opt.reverse ? -1 : 1;
      order.forEach((ci, k) => { const c = this.cars[ci]; c.x = s + r * (-2.35 - (k >> 1) * 2.7 - (k % 2) * 1.1); c.y = k % 2 ? -11.8 : -9.1; c.a = opt.reverse ? Math.PI : 0; c.idx = T.nearest(c.x, c.y); c.prog = c.idx > T.N / 2 ? c.idx - T.N : c.idx; c.lap = 0; c.offs = (k % 2 ? -1 : 1) * .6; });
      this.rank();
    }
    ev(type, o) { this.events.push(Object.assign({ type }, o)); }
    setInput(i, inp) { Object.assign(this.cars[i].inp, inp); }
    step() {
      const T = this.track; this.events.length = 0;
      if (this.count > 0) { const b = Math.ceil(this.count); this.count -= DT; const a = Math.ceil(this.count); if (a !== b && a <= 3) this.ev(a > 0 ? 'luce' : 'via', { n: a }); return; }
      this.t += DT;
      for (const c of this.cars) { if (!c.human || c.done) this.drive(c); this.physics(c); }
      this.collide(); for (const c of this.cars) { this.wallsOf(c); this.progress(c); } this.rank();
      if (!this.over && this.cars.every(c => c.done || (!c.human && this.cars.filter(q => q.human).every(q => q.done) && this.cars.some(q => q.human)))) { this.over = true; this.ev('fine', {}); }
    }
    physics(c) {
      const T = this.track, k = c.kit, I = c.inp, inPit = T.inPit(c.x, c.y); c.hit *= .9; c.pitCool -= DT;
      if (c.pit) return this.service(c);
      let turn = clamp(I.steer, -1, 1), gas = clamp(I.gas, 0, 1), brake = clamp(I.brake, 0, 1); const dry = c.fuel <= 0, broken = c.dmg >= 100;
      const S = SURF[T.surface(c.x, c.y)], wear = .78 + .22 * c.tyre / 100, cs = Math.cos(c.a), sn = Math.sin(c.a);
      let vf = c.vx * cs + c.vy * sn, vl = -c.vx * sn + c.vy * cs; const v = Math.abs(vf);
      let top = 11.2 + k.motore * .42 - c.dmg * .022, acc = 8.2 + k.motore * .7;
      if (I.turbo && !c._t && c.turbos > 0 && c.boost <= 0 && !dry && !broken) { c.turbos--; c.boost = .95; this.ev('turbo', { c }); } c._t = I.turbo;
      if (c.boost > 0) { c.boost -= DT; top *= 1.36; acc *= 2.3; gas = 1; }
      if (dry) { top = 3; acc = 3; } if (broken) { top = Math.min(top, 4.2); } if (inPit) top = Math.min(top, 5);
      top *= S.roll; if (!c.human && c.rub) { top *= c.rub; }
      if (gas) vf += acc * gas * Math.max(0, 1 - Math.max(0, vf) / top) * 1.25 * DT; if (vf > top) vf -= (vf - top) * 2.6 * DT;
      if (brake) { vf > .1 ? vf = Math.max(0, vf - (15 + k.freni * 3) * brake * DT) : vf = Math.max(-3, vf - 6 * brake * DT); } else if (!gas) vf -= Math.sign(vf) * Math.min(v, (3.2 + k.freni * .8) * DT);
      vf -= 9.81 * .32 * T.slope(c.y) * sn * DT;                                   // in discesa verso sud si corre, in salita si fatica
      const agile = clamp(v / 2.6, 0, 1) * (vf < 0 ? -1 : 1) * (1 - .22 * clamp((v - 8) / 7, 0, 1)); const rate = (3.35 + k.gomme * .11) * wear;
      c.w += (turn * rate * agile - c.w) * Math.min(1, 13 * DT); c.a = wrap(c.a + c.w * DT);
      const grip = (6.4 + k.gomme * .75) * S.grip * wear * (c.boost > 0 ? .85 : 1); c.skid = Math.abs(vl); vl *= Math.exp(-grip * DT); vf -= Math.min(Math.abs(vf), Math.abs(vl) * .22 * DT * 6) * Math.sign(vf);
      const c2 = Math.cos(c.a), s2 = Math.sin(c.a), nx = cs * vf - sn * vl, ny = sn * vf + cs * vl; c.vx = nx; c.vy = ny; c._c = c2; c._s = s2; c.x += c.vx * DT; c.y += c.vy * DT;
      const d = Math.hypot(c.vx, c.vy) * DT;
      if (!c.done) { c.fuel = Math.max(0, c.fuel - this.rate.fuel * d * (c.boost > 0 ? 1.7 : 1) * (1 - k.consumi * .075)); c.tyre = Math.max(0, c.tyre - this.rate.tyre * (d + c.skid * .016) * (1 - k.gomme * .07)); if (c.fuel <= 0 && !dry) this.ev('secco', { c }); }
      if (T.inPit(c.x, c.y) && c.pitCool <= 0 && !c.done && c.speed < 6.5 && (c.fuel < 88 || c.dmg > 12 || c.tyre < 80)) { let b = null, bd = 1.7; for (const q of this.boxes) if (!q.car) { const e = Math.hypot(q.x - c.x, q.y - c.y); if (e < bd) { bd = e; b = q; } } if (b) { b.car = c; c.pit = { box: b, t: 0, need: 0 }; c.stops++; c.vx = c.vy = 0; this.ev('box', { c }); } }
    }
    service(c) {                                                                   // sosta: il pilota puo' ripartire prima premendo TURBO
      const p = c.pit, m = 1 + c.kit.meccanici * .28, a = this.track.reverse ? Math.PI : 0; p.t += DT; c.x += (p.box.x - c.x) * .14; c.y += (p.box.y - c.y) * .14; c.a = wrap(c.a + wrap(a - c.a) * .14); c.w = 0;
      if (p.t > .35) { c.fuel = Math.min(100, c.fuel + 27 * m * DT); c.tyre = Math.min(100, c.tyre + 34 * m * DT); c.dmg = Math.max(0, c.dmg - 34 * m * DT); }
      const full = c.fuel >= 100 && c.tyre >= 100 && c.dmg <= 0, need = c.human ? 100 : c.pitGoal || 100;
      if (full || (!c.human && c.fuel >= need && c.dmg < 15) || (c.human && !c.done && c.inp.turbo && p.t > .8)) { p.box.car = null; c.pit = null; c.pitCool = 3.5; c.wantPit = false; c._t = 1; c.vx = Math.cos(a) * 3; c.turbos += c.turbos < 3 ? 2 : 0; this.ev('riparte', { c }); }
    }
    collide() {
      const C = this.cars, R = .5, D = .56;                                         // ogni auto = due cerchi, davanti e dietro
      for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
        const a = C[i], b = C[j]; if (Math.abs(a.x - b.x) > 2.4 || Math.abs(a.y - b.y) > 2.4) continue;
        for (const p of [D, -D]) for (const q of [D, -D]) {
          const dx = b.x + Math.cos(b.a) * q - a.x - Math.cos(a.a) * p, dy = b.y + Math.sin(b.a) * q - a.y - Math.sin(a.a) * p, d = Math.hypot(dx, dy) || .01; if (d >= 2 * R) continue;
          const nx = dx / d, ny = dy / d, o = (2 * R - d), fa = a.pit ? 0 : b.pit ? 1 : .5, fb = 1 - fa; a.x -= nx * o * fa; a.y -= ny * o * fa; b.x += nx * o * fb; b.y += ny * o * fb;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (rv < 0) { const J = -rv * 1.25; if (!a.pit) { a.vx -= nx * J * fa; a.vy -= ny * J * fa; a.w += (nx * -Math.sin(a.a) + ny * Math.cos(a.a)) * p * -J * .22; } if (!b.pit) { b.vx += nx * J * fb; b.vy += ny * J * fb; b.w += (nx * -Math.sin(b.a) + ny * Math.cos(b.a)) * q * J * .22; } if (rv < -2.2) { const h = (-rv - 1.8) * 1.7; this.hurt(a, h); this.hurt(b, h); this.ev('botta', { c: a, o: b, x: a.x + dx / 2, y: a.y + dy / 2, f: -rv }); } }
        }
      }
    }
    hurt(c, h) { if (c.pit || c.done) return; const b = c.dmg; c.dmg = Math.min(100, c.dmg + h); c.hit = 1; if (b < 100 && c.dmg >= 100) this.ev('fuoco', { c }); }
    wallsOf(c) {
      if (c.pit) return; const R = .46, D = .56;
      for (const s of this.track.walls) {
        const ex = s.b[0] - s.a[0], ey = s.b[1] - s.a[1], L2 = ex * ex + ey * ey;
        if (c.x < Math.min(s.a[0], s.b[0]) - 1.4 || c.x > Math.max(s.a[0], s.b[0]) + 1.4 || c.y < Math.min(s.a[1], s.b[1]) - 1.4 || c.y > Math.max(s.a[1], s.b[1]) + 1.4) continue;
        const L = Math.sqrt(L2), nxs = ey / L * s.side, nys = -ex / L * s.side;     // normale verso la pista (poligoni antiorari)
        for (const p of [D, -D]) {
          const px = c.x + Math.cos(c.a) * p, py = c.y + Math.sin(c.a) * p, t = clamp(((px - s.a[0]) * ex + (py - s.a[1]) * ey) / L2, 0, 1), qx = s.a[0] + ex * t, qy = s.a[1] + ey * t; let nx = px - qx, ny = py - qy, d = Math.hypot(nx, ny); const inside = (px - s.a[0]) * nxs + (py - s.a[1]) * nys;
          let o; if (inside < 0 && inside > -1.2 && t > 0 && t < 1) { nx = nxs; ny = nys; o = R - inside; } else if (d < R && d > 1e-6) { nx /= d; ny /= d; o = R - d; } else continue;
          c.x += nx * o; c.y += ny * o; const vn = c.vx * nx + c.vy * ny; if (vn < 0) { c.vx -= nx * vn * 1.32; c.vy -= ny * vn * 1.32; c.vx *= .985; c.vy *= .985; const tx = -Math.sin(c.a) * p, ty = Math.cos(c.a) * p; c.w += (tx * nx + ty * ny) * -vn * .55; if (vn < -2.4) { this.hurt(c, (-vn - 1.8) * 3.2); this.ev('muro', { c, x: qx, y: qy, f: -vn }); } }
        }
      }
    }
    progress(c) {
      const T = this.track, N = T.N; let i = T.nearest(c.x, c.y, c.idx), d = i - c.idx; if (d > N / 2) d -= N; if (d < -N / 2) d += N;
      const p = T.pts[i]; if ((p[0] - c.x) ** 2 + (p[1] - c.y) ** 2 > 60) { i = T.nearest(c.x, c.y); d = i - c.idx; if (d > N / 2) d -= N; if (d < -N / 2) d += N; }
      c.idx = i; c.prog += d; c.wrong = Math.abs(wrap(c.a - T.dir[i])) > 2.1 && c.speed > 1.5 ? c.wrong + DT : 0;
      const L = Math.floor(c.prog / N); if (L > c.lap && c.prog > 0) { c.lap = L; const t = this.t - c.t0; c.t0 = this.t; if (!c.done) { c.last = t; if (!c.best || t < c.best) { c.best = t; } this.ev('giro', { c, t }); if (L === this.laps - 1 && !this.flag) { this.flag = true; this.ev('ultimo', { c }); } if (L >= this.laps) { c.done = ++this.finished; c.time = this.t; this.ev('arrivo', { c }); } } }
    }
    rank() { const o = this.order = this.cars.slice().sort((a, b) => (a.done && b.done) ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.prog - a.prog); o.forEach((c, i) => c.pos = i + 1); return o; }

    /* ---- pilota automatico ---- */
    drive(c) {
      const T = this.track, N = T.N, I = c.inp, sk = c.skill, m = N / T.len; if (c.pit) return;
      c.offT -= DT; if (c.offT <= 0) { c.offT = 1 + this.rand() * 2.2; c.offs = (this.rand() - .5) * (2.6 - sk * 1.5); c.jit = this.rand(); }
      const lapsLeft = this.laps - c.prog / N, need = lapsLeft * T.len * this.rate.fuel * (1 - c.kit.consumi * .075) * 1.05;
      if (!c.wantPit && !c.done && ((c.fuel < 24 + c.i * 3 && c.fuel < need) || (c.dmg > 72 && lapsLeft > 1.3))) { c.wantPit = true; c.pitGoal = Math.min(100, need + 12); }
      let look = (1.9 + c.speed * .30) * m, tg = T.pts[(c.idx + Math.round(look)) % N], da = T.dir[(c.idx + Math.round(look)) % N], off = c.offs;
      for (const o of this.cars) if (o !== c && !o.pit) {                           // scarta chi sta davanti ed e' piu' lento
        const dx = o.x - c.x, dy = o.y - c.y, f = dx * Math.cos(c.a) + dy * Math.sin(c.a), l = -dx * Math.sin(c.a) + dy * Math.cos(c.a); if (f > .3 && f < 4.6 && Math.abs(l) < 1.35 && o.speed < c.speed + .8) off += (l > 0 ? -1.5 : 1.5) * (1 - f / 6);
      }
      off = clamp(off, -1.9, 1.9); let tx = tg[0] - Math.sin(da) * off, ty = tg[1] + Math.cos(da) * off, vmax = 99;
      const P = this.map.pit, r = T.reverse ? -1 : 1, free = this.boxes.filter(b => !b.car), ent = r > 0 ? P.x[0] : P.x[1];
      if (c.wantPit && !c.done && c.y < -4 && free.length) { const dist = (ent - c.x) * r; if (dist < 6.5 && (P.x[r > 0 ? 1 : 0] - c.x) * r > .8) { const b = free.reduce((a, q) => Math.abs(q.x - c.x) < Math.abs(a.x - c.x) ? q : a); if (dist > 1.4) { tx = ent - r * .2; ty = -8.0; vmax = 5.6; } else { tx = b.x + r * .4; ty = b.y; vmax = 4; } } }
      if (c.pitCool > 0 && c.y > -8.4 && c.y < -4 && Math.abs(c.x + 1) < 5) { tx = c.x + r * 2.2; ty = -9.8; }
      const err = wrap(Math.atan2(ty - c.y, tx - c.x) - c.a); I.steer = clamp(err * 3.2, -1, 1);
      let k = 0; for (let q = 0; q < 6 * m; q += 2) k = Math.max(k, T.curv[(c.idx + q) % N]); const vc = Math.sqrt((13.5 + sk * 11 + c.kit.gomme * 1.6) / Math.max(k, .02)); vmax = Math.min(vmax, vc * (c.done ? .6 : 1));
      I.gas = c.speed < vmax ? 1 : 0; I.brake = c.speed > vmax + 1.6 ? .8 : 0; if (Math.abs(err) > 1.4 && c.speed > 4) { I.gas = 0; I.brake = .4; }
      let str = 0; for (let q = 0; q < 8 * m; q += 3) str = Math.max(str, T.curv[(c.idx + q) % N]);
      I.turbo = !c.done && !c.wantPit && c.turbos > 0 && str < .075 && Math.abs(err) < .16 && c.boost <= 0 && this.t > 1.2 && this.rand() < .012 + .02 * sk ? 1 : 0;
      const lead = Math.max(0, ...this.cars.filter(q => q.human && !q.done).map(q => q.prog)), gap = (c.prog - lead) / m; c.rub = this.cars.some(q => q.human) ? clamp(1 - gap * .0022, .94, 1.04) * (.86 + .14 * sk) : .86 + .14 * sk;   // elastico leggero, come in sala giochi
      if (c.speed < .7 && !c.pit) c.stuck += DT; else c.stuck = Math.max(0, c.stuck - DT * 2); if (c.stuck > 1) c.back = .9, c.stuck = 0; if (c.back > 0) { c.back -= DT; I.gas = 0; I.brake = 1; I.steer = -I.steer; }
    }
  }
  root.Sim = { DT, Track, Race, UPGRADES, PRIZES, POINTS, freshKit, rng, clamp, wrap };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = globalThis.Sim;
