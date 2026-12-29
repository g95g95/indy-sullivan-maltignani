/* INDY SULLIVAN 500 - le auto degli altri giocatori in una gara in rete.
   Ogni browser simula solo la propria auto. Lo stato di un'altra arriva gia' vecchio: qui la si porta al presente
   continuando il suo moto, e la correzione di ogni pacchetto si spalma su un decimo di secondo.
   Negli urti ognuno decide per se': danni, fuoco e soste perse li dichiara solo il proprietario dell'auto. */
(function (root) {
  'use strict';
  const { DT, clamp, wrap } = root.Sim;
  const AHEAD = .5,                                                                // s: oltre, un'auto muta rallenta
    FADE = .3,                                                                     // s: costante di quel rallentamento
    TURN = .16,                                                                    // s: quanto ci si fida della rotazione ricevuta; poi l'auto segue la pista
    PUSH = .25,                                                                    // s: quanto ci si fida di gas e freno ricevuti
    BLEND = .1,                                                                    // s: costante della correzione
    SNAP = 8,                                                                      // m: oltre non e' una correzione, si salta
    STALE = 1,                                                                     // s di silenzio: l'auto diventa un fantasma, senza urti
    ECHO = .05;                                                                    // s: un pacchetto cosi' piu' recente dell'urto lo contiene gia'
  const mod = (v, n) => ((v % n) + n) % n;

  /* dove si trova al tempo T l'auto dello stato e; mul: le impostazioni della gara (Race.mul) */
  function predict(track, e, T, mul) {
    const N = track.N; let i = track.nearest(e.x, e.y, mod(e.prog, N)), { x, y, a, vx, vy } = e; const age = Math.max(0, T - e.t / 1000);
    if (e.pit >= 0) return { x, y, a, vx: 0, vy: 0, i };
    const span = Math.min(age, AHEAD + FADE * 4), n = Math.ceil(span / .034), h = span / n;
    for (let k = 0; k < n; k++) {
      const t = (k + .5) * h; let v = Math.hypot(vx, vy); if (v < .05) break;
      const trust = Math.exp(-t / TURN), away = wrap(track.mdir[(i + Math.round(v * .5)) % N] - a), fwd = Math.cos(wrap(Math.atan2(vy, vx) - a)) > 0;
      const w = e.ko ? e.w * Math.exp(-2.6 * t) : e.w * trust + (fwd && v > 4 && Math.abs(away) < 1.6 ? clamp(away * 4, -3.3 * mul.turn, 3.3 * mul.turn) * (1 - trust) : 0);
      const acc = e.ko ? -2.6 * v : t > PUSH ? 0 : e.brake && fwd ? -25 * mul.brake : e.gas && fwd ? 19 * mul.acc * Math.max(0, 1 - v / ((e.boost > t ? 28 : 21) * mul.top)) : 0, slow = t > AHEAD ? Math.exp(-h / FADE) : 1;
      const nv = Math.max(0, v + acc * h) * slow, c = Math.cos(w * h), s = Math.sin(w * h), q = nv / v; a = wrap(a + w * h); [vx, vy] = [(vx * c - vy * s) * q, (vx * s + vy * c) * q]; x += vx * h; y += vy * h;
      i = track.nearest(x, y, i); const l = track.lat(x, y, i), far = track.wall - .84, m = track.nrm[i], out = l < -far ? -far - l : l > far && !track.open(x, y) ? far - l : 0; x += m[0] * out; y += m[1] * out;
    }
    return { x, y, a, vx, vy, i };
  }

  const net = c => c.net || (c.net = { e: null, old: null, heard: 0, ex: 0, ey: 0, ea: 0, bx: 0, by: 0, bt: -1, x: c.x, y: c.y, vx: 0, vy: 0 });
  const stale = (race, c) => race.t - net(c).heard > STALE;

  /* cars: [[id giocatore, stato], ...] di un pacchetto. Il proprio stato non ha un'auto lontana e si salta. */
  function receive(race, cars) {
    for (const [id, e] of cars) {
      const c = race.cars.find(q => q.remote && q.id === id); if (!c) continue; const n = net(c); if (n.e && e.t <= n.e.t) continue;
      if (!n.old) n.old = n.e; n.e = e; n.heard = race.t; n.fresh = true;
    }
  }

  /* un passo di un'auto lontana */
  function follow(race, c) {
    const n = net(c), T = race.track, e = n.e; c.hit *= .9; c.stale = stale(race, c); if (!e) return;
    /* quello che le ha fatto un urto visto da qui: resta finche' il proprietario non racconta il suo */
    n.ex += c.x - n.x; n.ey += c.y - n.y; const dx = c.vx - n.vx, dy = c.vy - n.vy; if (dx || dy) { n.bx += dx; n.by += dy; n.bt = race.t; }
    const p = predict(T, e, race.t, race.mul);
    if (n.fresh) {
      if (e.t / 1000 > n.bt + ECHO) n.bx = n.by = 0;
      if (n.old) { const o = predict(T, n.old, race.t, race.mul); n.ex += o.x - p.x; n.ey += o.y - p.y; n.ea = wrap(n.ea + o.a - p.a); } else { n.ex = c.x - p.x; n.ey = c.y - p.y; n.ea = wrap(c.a - p.a); }
      if (Math.hypot(n.ex, n.ey) > SNAP) n.ex = n.ey = n.ea = 0; n.old = null; n.fresh = false; tell(race, c, e, p);
    }
    const k = Math.exp(-DT / BLEND); n.ex = n.ex * k + n.bx * DT; n.ey = n.ey * k + n.by * DT; n.ea *= k; const b = Math.exp(-DT / .3); n.bx *= b; n.by *= b;
    c.x = n.x = p.x + n.ex; c.y = n.y = p.y + n.ey; c.a = wrap(p.a + n.ea); c.vx = n.vx = p.vx + n.bx; c.vy = n.vy = p.vy + n.by; c.w = e.w;
    const N = T.N; c.idx = T.nearest(c.x, c.y, p.i); let d = c.idx - mod(e.prog, N); if (d > N / 2) d -= N; if (d < -N / 2) d += N; c.prog = e.prog + d;
    c.skid = Math.abs(-c.vx * Math.sin(c.a) + c.vy * Math.cos(c.a)); c.dirt = !e.ko && !T.inPit(c.x, c.y) && T.surface(c.x, c.y, c.idx) === 'terra'; if (c.pit) c.pit.t += DT;
  }

  /* cio' che e' cambiato diventa un evento, come se l'auto fosse simulata qui: suoni, scintille, commissario, meccanici */
  function tell(race, c, e, p) {
    const at = { c, x: p.x, y: p.y }, was = { fire: c.fire, ko: c.ko, pit: c.pit, boost: c.boost, dmg: c.dmg };
    Object.assign(c, { lap: e.lap, fuel: e.fuel, tyre: e.tyre, dmg: e.dmg, turbos: e.turbos, boost: e.boost, fire: e.fire, ko: e.ko }); Object.assign(c.inp, { steer: e.steer, gas: +e.gas, brake: +e.brake });
    if (e.dmg > was.dmg + 1.5) c.hit = 1; if (e.boost && !was.boost) race.ev('turbo', { c }); if (e.fire && !was.fire) race.ev('fuoco', { c }); if (e.ko && !was.ko) race.ev('scoppio', at); if (!e.ko && was.ko) race.ev('soccorso', { c });
    const box = race.boxes[c.i], kicked = (e.kicked - c.kicked) & 3;
    if (e.pit >= 0) { if (!c.pit) { c.pit = { box, t: e.pit }; box.car = c; c.stops++; race.ev('box', { c }); } else c.pit.t = Math.max(c.pit.t, e.pit); if (was.fire && !e.fire) race.ev('spento', { c }); }
    else if (c.pit) { box.car = null; c.pit = null; if (!kicked) race.ev('riparte', { c }); }
    if (kicked) { c.kicked += kicked; race.ev('cacciato', at); }
    if (!race.flag && c.lap === race.laps - 1) { race.flag = true; race.ev('ultimo', { c }); }
  }
  root.Sim.remote = { predict, receive, follow, stale };
})(typeof window !== 'undefined' ? window : globalThis);
