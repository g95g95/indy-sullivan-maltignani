/* INDY SULLIVAN 500 - grafica, comandi, schermate. La gara vera sta in sim.js */
{
  'use strict';
  const $ = id => document.getElementById(id), ART = window.ART, MAP = ART.map, V = MAP.view, W = V.w, H = V.h, K = W / V.width_m, E = V.elev_deg * Math.PI / 180, SE = Math.sin(E), CE = Math.cos(E);
  const COL = ['#e81010', '#f0d010', '#6c78f8', '#14b414', '#dcdcdc'], AI = ['Zia Travertina', 'Geom. Ghiaia', 'Don Cedro', 'Rag. Gelso'];
  const RACES = [{ l: 'casa', w: 'giorno', n: 'Anello di casa', s: 'Pomeriggio' }, { l: 'gelso', w: 'giorno', n: 'Giro del gelso', s: 'Pomeriggio' }, { l: 'cancello', w: 'tramonto', n: 'Discesa del cancello', s: 'Tramonto' }, { l: 'gelso', w: 'notte', n: 'Giro del gelso', s: 'Notturna' }];
  const LEVEL = { Facile: [.52, .42, .34, .26], Medio: [.8, .7, .6, .5], Tosto: [1, .94, .88, .8] };
  let store = {}; try { store = JSON.parse(localStorage.getItem('indy500') || '{}'); } catch (e) { }
  const save = () => { try { localStorage.setItem('indy500', JSON.stringify(store)); } catch (e) { } };
  const cfg = Object.assign({ players: 1, level: 'Medio', laps: 5, stick: true }, store.cfg); if (![5, 10, 15].includes(cfg.laps)) cfg.laps = cfg.laps > 10 ? 15 : cfg.laps > 5 ? 10 : 5; cfg.rules = Sim.rulesOf(cfg.rules);
  let race = null, demo = true, paused = false, art = null, parts = [], tags = [], champ = null, acc = 0, lastT = 0, over = 0, track = null, after = null, single = false, net = null, online = false, turn = 0;   // net: gara in rete { link, go, wait, lost }

  /* ------------------------------------------------ schermo: 320x240 pixel veri, scritti uno per uno */
  const rgb = (r, g, b) => (255 << 24 | b << 16 | g << 8 | r) >>> 0, hx = h => rgb(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16));
  const small = document.createElement('canvas'); small.width = W; small.height = H; const sc = small.getContext('2d'), frameData = sc.createImageData(W, H), fb = new Uint32Array(frameData.data.buffer), out = $('scr'), oc = out.getContext('2d');
  function fit() { const n = Math.max(1, Math.min(8, Math.ceil(out.clientWidth * (devicePixelRatio || 1) / W))); if (out.width !== W * n) { out.width = W * n; out.height = H * n; } oc.imageSmoothingEnabled = false; }   // pixel tutti uguali su ogni schermo
  addEventListener('resize', fit);
  const cache = {}, bitmap = u => cache[u] || (cache[u] = new Promise((ok, no) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); ok({ w: i.width, h: i.height, d: new Uint32Array(g.getImageData(0, 0, i.width, i.height).data.buffer) }); }; i.onerror = () => no(new Error('Immagine illeggibile')); i.src = 'data:image/png;base64,' + u; }));
  async function loadArt(r) { const [bg, dep, ...cars] = await Promise.all([ART.bg[r.l + '_' + r.w], ART.dep[r.l], ...ART.cars].map(bitmap)); return { bg: bg.d.slice(), dep: dep.d.map(v => (v & 255) === 255 ? 9999 : (v & 255) - 100), cars, night: r.w === 'notte' }; }
  const px = (x, y, z) => [W / 2 + (x - V.center[0]) * K, H / 2 - ((y - V.center[1]) * SE + (z - V.center[2]) * CE) * K];
  /* dep = quanto e' a sud (x4) la cosa disegnata li': se sta piu' a sud dell'auto, la copre */
  const dot = (x, y, c, dy) => { x |= 0; y |= 0; if (x >= 0 && x < W && y >= 0 && y < H && (dy == null || art.dep[y * W + x] > dy * 4)) fb[y * W + x] = c; };
  const rect = (x, y, w, h, c) => { x |= 0; y |= 0; for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) fb.fill(c, j * W + Math.max(0, x), j * W + Math.max(0, Math.min(W, x + w))); };
  const glyph = {}; for (const k in ART.font) glyph[k] = [0, 1, 2, 3, 4].map(i => parseInt(ART.font[k].substr(i * 2, 2), 16));
  const MINI = { A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', I: '72227', K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', X: '55255', 0: '75557', 1: '26227', 2: '71747', 3: '71317', 4: '55711', 5: '74717', 6: '74757', 7: '71122', 8: '75757', 9: '75717', '.': '00002', '!': '22202', '-': '00700', ':': '02020', '+': '02720' };
  const mini = (s, x, y, c) => { for (const ch of s) { const g = MINI[ch]; if (g) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (+g[j] >> (2 - i) & 1) dot(x + i, y + j, c); x += 4; } };
  function text(s, x, y, c, line, z = 1, sp = 6) { const pass = (o, q) => { let X = x; for (const ch of s) { const g = glyph[ch]; if (g) for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) if (g[i] >> j & 1) rect(X + i * z - o, y + j * z - o, z + 2 * o, z + 2 * o, typeof q === 'function' ? q(j) : q); X += (ch === '.' ? sp - 2 : sp) * z; } }; if (line != null) pass(1, line); pass(0, c); }
  const big = (s, y, c, z = 2) => text(s, W / 2 - s.length * 3 * z, y, c, BLK, z);
  const BLK = rgb(24, 24, 24), WHT = rgb(255, 255, 255), GRY = rgb(156, 156, 156), YEL = rgb(255, 240, 40), LIM = rgb(128, 244, 20), ORA = rgb(255, 132, 20), LIV = ART.liv.map(l => l.map(c => rgb(...c)));
  const fire = j => [YEL, YEL, rgb(255, 204, 20), rgb(255, 168, 20), ORA, rgb(240, 84, 20), rgb(224, 40, 20)][j];

  /* ------------------------------------------------ disegno della gara */
  const mine = c => !!c && c.human && !c.remote;                                    // guidata da questo schermo
  const R = Math.random;
  function part(type, x, y, z, vx, vy, vz, life, size, col) { if (parts.length < 380) parts.push({ type, x, y, z, vx, vy, vz, life, max: life, size, col }); }
  function drawCar(c, now) {
    const z = race.track.height(c.y), p = px(c.x, c.y, z), im = art.cars[c.i], f = Math.round(((c.a / (Math.PI * 2)) % 1 + 1) % 1 * 48) % 48, sx = f % 12 * 28, sy = (f / 12 | 0) * 28, dx = Math.round(p[0]) - 14, dy = Math.round(p[1]) - 14 - (c.pit && now * 12 % 2 < 1 ? 1 : 0), d4 = c.y * 4, blink = c.hit > .6, burnt = c.ko > 0;
    for (let j = 0; j < 28; j++) { const Y = dy + j; if (Y < 0 || Y >= H) continue; for (let i = 0; i < 28; i++) { const X = dx + i, v = im.d[(sy + j) * im.w + sx + i]; if (v >>> 24 && X >= 0 && X < W && art.dep[Y * W + X] > d4) fb[Y * W + X] = burnt ? ((v & 255) > 170 ? rgb(92, 84, 80) : (v & 255) > 80 ? rgb(56, 48, 48) : BLK) : c.fire && (i * 7 + j * 5 + (now * 14 | 0)) % 9 === 0 ? ORA : blink && (v & 255) > 120 ? WHT : v; } }
  }
  const MAN = [['.hh..', '.ss..', '.ttt.', 't.t.t', '.t.t.', '.k.k.'], ['.hh..', '.ss.t', '.tttt', 't.t..', '.t.t.', 'k...k'], ['.....', '..hh.', '..sst', '.tttt', 'tt.k.', '.k.k.']];
  const crew = []; MAP.pit.boxes.forEach((b, i) => [-1.5, 0, 1.5].forEach((o, k) => crew.push({ i, k, hx: b[0] + o, hy: MAP.pit.top - .25, x: b[0] + o, y: MAP.pit.top - .25, tx: b[0] + [-2.3, .4, 2.3][k], ty: b[1] + [-.9, 1.1, -.9][k] })));
  function drawMan(m, now) { const p = px(m.x, m.y, 0), run = Math.abs(m.y - m.hy) > .3, at = Math.hypot(m.x - m.tx, m.y - m.ty) < .3, g = MAN[at ? 1 + (now * 9 + m.k) % 2 | 0 : run ? (now * 10 + m.k) % 2 | 0 : race.over ? (now * 5 + m.k + m.i) % 2 | 0 : 0], c = { h: LIV[m.i][1], s: rgb(255, 180, 140), t: LIV[m.i][m.i === 4 ? 0 : 1], k: BLK }; g.forEach((r, j) => { for (let i = 0; i < 5; i++) if (r[i] !== '.') dot(p[0] - 2 + i, p[1] - 5 + j, c[r[i]]); }); }
  let marsh = [], boom = []; const FLA = [rgb(255, 255, 168), YEL, ORA, rgb(224, 40, 20)], foam = (x, y, z, vx, vy) => part('foam', x, y, z, vx, vy, R() - .3, .35, 2, R() < .7 ? WHT : rgb(196, 212, 255));
  function drawMarsh(m, now) { if (race.t < m.t) return; const g = MAN[m.run ? now * 10 % 2 | 0 : 1], p = px(m.x, m.y, race.track.height(m.y)), c = { h: WHT, s: rgb(255, 180, 140), t: ORA, k: BLK }; g.forEach((r, j) => { for (let i = 0; i < 5; i++) if (r[i] !== '.') dot(p[0] - 2 + i, p[1] - 5 + j, c[r[i]]); }); rect(p[0] - m.sx * 3 - (m.sx > 0 ? 1 : 0), p[1] - 3, 2, 3, LIV[0][1]); }
  function drawParts(layer) { for (const p of parts) if ((p.type === 'dust' ? 0 : 1) === layer) { const q = px(p.x, p.y, p.z), f = p.life / p.max, s = p.type === 'smoke' ? 1 + (1 - f) * 2.4 | 0 : f > .5 ? p.size : 1; for (let j = 0; j <= s - 1; j++) for (let i = 0; i <= s - 1; i++) if (p.type !== 'smoke' || (i + j + (q[0] | 0)) % 2 === 0 || f > .7) dot(q[0] + i, q[1] + j, p.col, p.type === 'conf' ? null : p.y); } }
  const SMALLW = c => c.done ? [['1ST', '2ND', '3RD', '4TH', '5TH'][c.done - 1], 'PLACE'] : c.pit ? (c.fire ? ['FOAM', 'ON!'] : ['IN', 'PIT']) : c.ko > 0 ? ['CAR', 'K.O.'] : c.fire ? ['FIRE!', performance.now() % 1200 < 700 ? 'PIT!' : String(Math.ceil(c.fire))] : c.wrong > .7 ? ['WRONG', 'WAY!'] : c.fuel <= 0 ? ['NO', 'FUEL!'] : c.fuel < 25 ? ['PIT', 'NOW!'] : c.dmg > 70 ? ['BODY', 'BAD!'] : c.tyre < 18 ? ['TIRES', 'BAD!'] : ['CAR', 'OK'];
  function panel(i, now) {                                                         // quadro comandi in basso, uno per giocatore
    const c = net ? [race.me, ...race.cars.filter(q => q.remote)][i] : race.cars[i], v = c ? c.i : i, x = 4 + i * 106, y = 213, w = 100, h = 27, [lo, mid, hi] = LIV[v]; rect(x, y, w, h, mid); rect(x, y, w, 1, hi); rect(x, y, 1, h, hi); rect(x, y + h - 1, w, 1, lo); rect(x + w - 1, y, 1, h, lo); for (let k = 0; k < 6; k++) { rect(x + 6 + k, y - 1, w - 12 - 2 * k, 1, hi); }
    if (!c || !c.human || demo) { rect(x + 3, y + 3, w - 6, h - 6, lo); rect(x + 4, y + 4, w - 8, h - 8, mid); if (now % 1.4 < 1.05) { const q = v === 1 ? WHT : YEL; text('INSERT COIN', x + 17, y + 5, q, BLK); text('TO PLAY', x + 29, y + 15, q, BLK); } return; }
    rect(x + 2, y + 2, 34, h - 4, lo); const s = SMALLW(c), ok = s[1] === 'OK' || c.done || c.pit, on = ok || now % .5 < .34; if (on) s.forEach((t, k) => text(t, x + 19 - t.length * 3, y + 5 + k * 10, v === 1 && ok ? WHT : ok ? YEL : fire, BLK));
    const cx = x + 50, cy = y + 13; for (let j = -12; j <= 12; j++) for (let q = -12; q <= 12; q++) { const r = Math.hypot(q, j); if (r < 12.3) dot(cx + q, cy + j, r > 11.2 ? hi : BLK); } for (let k = 0; k < 7; k++) { const a = Math.PI * (1.12 - k * .206); dot(cx + Math.cos(a) * 10, cy - Math.sin(a) * 10, k > 4 ? LIV[0][1] : LIM); }
    const g = c.pit || race.count > 0 && !c.inp.gas ? 0 : Math.min(6, 1 + c.speed / 4 | 0), rev = race.count > 0 ? (c.inp.gas ? .75 + R() * .2 : .1) : c.pit ? .12 : Math.min(1, .25 + (c.speed % 4) / 4 * .7 + (c.boost > 0 ? .3 : 0)), an = Math.PI * (1.12 - rev * 1.24); text(g ? String(g) : 'N', cx - 8, cy - 7, YEL); for (let k = 0; k < 9; k++) dot(cx + Math.cos(an) * k, cy + 2 - Math.sin(an) * k, WHT); mini('RPM', cx - 5, cy + 5, WHT);
    const bx = x + 66; rect(bx - 1, y + 2, 33, h - 4, lo); const bar = (yy, v, k) => { rect(bx + 1, yy, 28, 2, BLK); rect(bx + 1, yy, Math.round(28 * v), 2, k); }; text('FUEL', bx + 4, y + 3, WHT, BLK); bar(y + 11, c.fuel / 100, c.fuel < 25 ? (now % .4 < .2 ? WHT : LIV[0][1]) : LIM); text('TURBO', bx, y + 14, WHT, BLK); bar(y + 22, Math.min(1, c.turbos / 20), LIM);
  }
  const plain = s => s.normalize('NFD').toUpperCase().replace(/[^A-Z0-9 .!-]/g, '');
  function scoreboard() {
    const [X, Y] = ART.tower; race.order.forEach((c, k) => text(String(Math.max(0, c.lap)), X - (c.lap > 9 ? 5 : 2), Y - 65 + k * 9, c.done ? WHT : LIV[c.i][c.i === 2 ? 2 : 1]));
    const l = race.laps + ' LAPS'; mini(l, X + 1 - l.length * 2, Y - 18, GRY); const s = demo ? 'DEMO' : (race.t % 1000).toFixed(1); text(s, X + 1 - (s.length * 6 - (s.includes('.') ? 2 : 0)) / 2, Y - 10, WHT);
  }
  function draw() {
    const now = performance.now() / 1000; fb.set(art.bg); drawParts(0);
    const L = race.cars.map(c => ({ y: c.y, c })).concat(crew.map(m => ({ y: m.y, m })), marsh.map(k => ({ y: k.y, k }))).sort((a, b) => b.y - a.y); for (const o of L) o.k ? drawMarsh(o.k, now) : o.c ? drawCar(o.c, now) : drawMan(o.m, now); drawParts(1); for (const b of boom) { b.t += 1 / 60; const p = px(b.x, b.y, b.z), r = 3 + Math.sqrt(b.t) * 24; for (let j = -r | 0; j <= r; j++) for (let i = -r | 0; i <= r; i++) { const q = Math.hypot(i, j * 1.15) / r + R() * .25; if (q < 1 && q > b.t * 2.6 - .35) dot(p[0] + i, p[1] - 2 + j, q < .35 ? WHT : q < .6 ? YEL : q < .85 ? ORA : FLA[3]); } } boom = boom.filter(b => b.t < .42); scoreboard();
    if (!demo) for (const c of race.cars) if (mine(c) && (race.count > 0 || race.t < 4 || (net || cfg.players > 1) && now % 6 < 1)) { const p = px(c.x, c.y, race.track.height(c.y)), b = now * 4 % 2 | 0; for (let j = 0; j < 5; j++) for (let i = -5 + j; i <= 5 - j; i++) dot(p[0] + i, p[1] - 17 + j + b, Math.abs(i) >= 4 - j || !j ? WHT : LIV[c.i][1]); mini(net ? 'TU' : (c.i + 1) + 'P', p[0] - 3, p[1] - 23 + b, WHT); }
    if (net && race.t >= 4 && now % 6 < 1.6) for (const c of race.cars) if (c.remote) { const p = px(c.x, c.y, race.track.height(c.y)), s = plain(c.name).slice(0, 8); text(s, Math.max(2, Math.min(W - s.length * 6 - 2, p[0] - s.length * 3)), Math.max(2, p[1] - 20), LIV[c.i][c.i === 2 ? 2 : 1], BLK); }
    for (let i = 0; i < 3; i++) panel(i, now); if (net && (net.lost || net.wait)) big(net.lost ? 'RETE PERSA...' : net.wait, 60, YEL);
    for (const g of tags) { g.big ? big(g.s, g.y, fire, g.big) : text(g.s, Math.max(3, Math.min(W - g.s.length * 6 - 3, g.x - g.s.length * 3)), Math.max(2, g.y - (1.4 - g.t) * 9), g.c || WHT, BLK); }
    if (race.count > 0 && !demo) { const n = Math.ceil(race.count), x = W / 2 - 32, y = 96; rect(x - 1, y - 1, 66, 24, WHT); rect(x, y, 64, 22, BLK); for (let i = 0; i < 3; i++) { const lit = n <= 3 - i; for (let j = -8; j <= 8; j++) for (let q = -8; q <= 8; q++) if (q * q + j * j < 68) dot(x + 12 + i * 20 + q, y + 11 + j, lit ? (q + 3) ** 2 + (j + 3) ** 2 < 8 ? rgb(255, 180, 160) : LIV[0][1] : rgb(84, 20, 20)); } }
    if (!demo && race.flag && race.t < over && now % .4 < .28) big('LAST LAP', 60, fire); if (!demo && race.count <= 0 && race.t < .9) big('GO!', 92, LIM, 4);
    if (paused) { for (let i = 0; i < W * 210; i += 2) fb[i + ((i / W | 0) & 1)] = BLK; big('PAUSA', 92, fire, 4); }
    sc.putImageData(frameData, 0, 0); oc.drawImage(small, 0, 0, out.width, out.height);
  }
  const dark = v => { const q = k => (v >>> k & 255) * .72 | 0; return (255 << 24 | q(16) << 16 | q(8) << 8 | q(0)) >>> 0; }, MARK = new Uint8Array(W * H);
  function effects() {
    const T = race.track, S = Sim.DT; for (const p of parts) { p.life -= S; p.x += p.vx * S; p.y += p.vy * S; p.z += p.vz * S; if (p.type === 'conf') { p.vz -= 7 * S; if (p.z < 0) { p.z = 0; p.vz = p.vx = p.vy = 0; } } else if (p.type === 'spark') p.vz -= 18 * S; } parts = parts.filter(p => p.life > 0); tags = tags.filter(g => (g.t -= S) > 0);
    for (const c of race.cars) {
      const z = T.height(c.y), cs = Math.cos(c.a), sn = Math.sin(c.a), rx = c.x - cs * 1.1, ry = c.y - sn * 1.1, sp = c.speed;
      if (c.dirt && sp > 5 && R() < .55) part('dust', rx + R() - .5, ry + R() - .5, z + .2, -c.vx * .1 + R() * 2 - 1, -c.vy * .1 + R() * 2 - 1, 2, .4, 2, [rgb(255, 212, 176), rgb(255, 176, 104), rgb(208, 112, 56)][R() * 3 | 0]);
      if (c.skid > 4.6 && !c.pit) { if (R() < .3) part('smoke', rx, ry, z + .2, 0, 0, 2, .45, 1, rgb(204, 204, 204)); for (const s of [-.86, .86]) { const p = px(rx - sn * s, ry + cs * s, z), i = (p[1] | 0) * W + (p[0] | 0); if (art.dep[i] === 9999 && MARK[i] < 2 && p[1] > 0 && p[1] < H) { MARK[i]++; art.bg[i] = dark(art.bg[i]); } } }
      if (c.boost > 0) for (let i = 0; i < 2; i++) part('fire', c.x - cs * 2 + (R() - .5) * .4, c.y - sn * 2 + (R() - .5) * .4, z + .5, -cs * 6 + c.vx * .4, -sn * 6 + c.vy * .4, .2, .16 + R() * .1, 2, [YEL, ORA, WHT][R() * 3 | 0]);
      if (c.dmg > 55 && !c.fire && !c.ko && R() < (c.dmg - 45) / 160) part('smoke', c.x - cs, c.y - sn, z + 1, c.vx * .3, c.vy * .3, 4, .9, 2, c.dmg > 85 ? rgb(52, 52, 52) : GRY); if (c.fire && !(c.pit && c.pit.t > .5)) {                                      // lingue di fuoco che crescono col tempo, piu' una scia di fumo nero
        const big = 1 + 2 * Sim.clamp((c.dmg - 40) / 60, 0, 1); for (let i = 0; i < 2 + big; i++) { const u = R(); part('fire', c.x - cs * (1.5 - u * 1.6) + R() - .5, c.y - sn * (1.5 - u * 1.6) + R() - .5, z + .7, c.vx * .86, c.vy * .86, 7 + R() * 7, .2 + R() * .12 * big, R() < .25 * big ? 3 : 2, [FLA[0], FLA[1], FLA[1], FLA[2], FLA[3]][R() * 5 | 0]); }
        if (R() < .45) part('smoke', c.x - cs * 1.4, c.y - sn * 1.4, z + 2, c.vx * .2, c.vy * .2, 5, 1.1, 2, rgb(44, 40, 40)); if (mine(c) && !demo && race.t - (c._cr || 0) > .3) { c._cr = race.t; Snd.play('crepitio'); }
      }
      if (c.ko > 0) { if (c.ko > 1.6 && R() < .8) part('fire', c.x + R() * 2 - 1, c.y + R() * 1.6 - .8, z + .6, 0, 0, 5, .3, 2 + (R() < .3), FLA[R() * 4 | 0]); if (R() < .4) part('smoke', c.x, c.y, z + 1.5, 1, 0, 5, 1.2, 3, rgb(44, 40, 40)); }
    }
    for (const m of [...marsh]) {                                                  // commissario: corre dal muretto, spegne, torna indietro
      const c = m.c, go = c.ko > .15 && race.t >= m.t; if (race.t < m.t) continue; const tx = go ? c.x + m.sx * 2.6 : m.hx, ty = go ? c.y - .5 : m.hy, dx = tx - m.x, dy = ty - m.y, l = Math.hypot(dx, dy), v = Math.min(l, 11 * S); m.run = l > .3; if (l > .01) { m.x += dx / l * v; m.y += dy / l * v; }
      if (go && !m.run) for (let i = 0; i < 2; i++) foam(m.x - m.sx * .6, m.y, T.height(m.y) + .8, -m.sx * (5 + R() * 4), R() * 3 - 1.5); if (!go && l < .3) marsh.splice(marsh.indexOf(m), 1);
    }
    for (const c of race.cars) if (c.pit && c.fire) { const b = c.pit.box; for (const s of [-1, 1]) foam(b.x + s * 2.2, b.y, .8, -s * (4 + R() * 4), R() * 3 - 1.5); }
    for (const m of crew) { const q = race.boxes[m.i].car && race.boxes[m.i].car.pit, x = q ? m.tx : m.hx, y = q ? m.ty : m.hy, dx = x - m.x, dy = y - m.y, l = Math.hypot(dx, dy), v = Math.min(l, 9 * S); if (l > .01) { m.x += dx / l * v; m.y += dy / l * v; } }
    if (race.finished && !demo && R() < .5 && race.t < over + 9) part('conf', -14 + R() * 32, -22 + R() * 14, 9, R() * 2 - 1, R() - .5, -1, 3.2, 1, [LIV[0][1], YEL, WHT, LIV[2][1], LIM][R() * 5 | 0]);
  }
  function events() {
    for (const e of race.events) {
      const c = e.c, me = mine(c), loud = !demo && (me || mine(e.o)); if (e.type === 'botta' || e.type === 'muro') { const z = race.track.height(e.y) + .5; for (let i = 0; i < Math.min(9, e.f * 1.6); i++) part('spark', e.x, e.y, z, (R() - .5) * 12, (R() - .5) * 12, 3 + R() * 6, .3 + R() * .2, 1, R() < .5 ? WHT : YEL); }
      if (e.type === 'cacciato') { const z = race.track.height(c.y) + .6; for (let i = 0; i < 12; i++) part('spark', c.x, c.y, z, (R() - .5) * 14, (R() - .5) * 14, 3 + R() * 6, .4, 1, i % 2 ? WHT : LIV[c.i][1]); if (!demo) { const p = px(c.x, c.y, z); tags.push({ s: 'FUORI DAL BOX!', x: p[0], y: p[1] - 14, t: 1.4, c: LIV[c.i][2] }); } }
      if (e.type === 'scoppio') {                                                     // botto: palla di fuoco, pezzi, e parte il commissario piu' vicino
        const T = race.track, z = T.height(c.y) + .6, n = T.nrm[c.idx], s = T.lat(c.x, c.y, c.idx) > 0 && !T.open(c.x, c.y) ? 1 : -1, m = T.mid[c.idx], hx = m[0] + n[0] * s * (T.wall + .4), hy = m[1] + n[1] * s * (T.wall + .4); boom.push({ x: c.x, y: c.y, z, t: 0 });
        for (let i = 0; i < 26; i++) { const a = R() * 6.28, v = 4 + R() * 12; part(i % 3 ? 'fire' : 'spark', c.x, c.y, z, Math.cos(a) * v, Math.sin(a) * v, 4 + R() * 9, .35 + R() * .5, 2, i % 3 ? FLA[R() * 4 | 0] : i % 2 ? BLK : LIV[c.i][1]); } marsh.push({ c, x: hx, y: hy, hx, hy, t: race.t + .35, sx: hx > c.x ? 1 : -1 });
      }
      if (me && !demo && (e.type === 'fuoco' || e.type === 'scoppio')) { const p = px(c.x, c.y, race.track.height(c.y)); tags.push({ s: e.type === 'fuoco' ? 'AI BOX!' : 'KO!', x: p[0], y: p[1] - 24, t: 1.4, c: e.type === 'fuoco' ? ORA : LIV[0][2] }); }
      if (demo) continue; if (loud || ['luce', 'via', 'ultimo'].includes(e.type)) Snd.play(e.type, e.f); if (e.type === 'via') Snd.play('folla'); if (e.type === 'ultimo') over = race.t + 1.8;
      if (me) { const p = px(c.x, c.y, race.track.height(c.y)); if (e.type === 'giro' && !c.done) { const key = track.l, rec = !Sim.changed(race.rules).length && (!store.best || !store.best[key] || e.t < store.best[key]); if (rec && c.lap > 1) { (store.best = store.best || {})[key] = e.t; save(); } tags.push({ s: e.t.toFixed(2) + (rec && c.lap > 1 ? ' RECORD!' : ''), x: p[0], y: p[1] - 22, t: 1.4, c: rec && c.lap > 1 ? YEL : WHT }); } if (e.type === 'arrivo') { over = Math.max(over, race.t); Snd.play('folla'); tags.push({ s: c.done === 1 ? 'WINNER!' : ['', '', '2ND', '3RD', '4TH', '5TH'][c.done] + ' PLACE', y: net ? 44 : 44 + 24 * c.i, t: 3.4, big: 3 - (!net && cfg.players > 1) }); if (net) rooms.crossed(); } }
    }
  }

  /* ------------------------------------------------ comandi */
  const keys = {}, KEYS = [['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ['Space', 'ShiftRight', 'Enter']], ['KeyA', 'KeyD', 'KeyW', 'KeyS', ['ShiftLeft', 'KeyQ']], ['KeyJ', 'KeyL', 'KeyI', 'KeyK', ['KeyO', 'KeyU']]];
  const tch = { l: 0, r: 0, b: 0, t: 0, sx: 0, sy: 0, on: 0 }; const touching = () => document.body.classList.contains('touch');
  addEventListener('keydown', e => { if ($('ui').hidden && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault(); keys[e.code] = 1; Snd.init(); if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) setPause(); }); addEventListener('keyup', e => { keys[e.code] = 0; }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
  addEventListener('pointerdown', e => { Snd.init(); if (e.pointerType === 'touch') document.body.classList.add('touch'); });
  if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');
  for (const [id, k] of [['bL', 'l'], ['bR', 'r'], ['bB', 'b'], ['bT', 't']]) { const b = $(id), f = v => e => { e.preventDefault(); tch[k] = v; b.classList.toggle('on', !!v); if (v) try { b.setPointerCapture(e.pointerId); } catch (_) { } }; b.addEventListener('pointerdown', f(1)); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, f(0)); }
  { const s = $('stick'), kn = s.firstElementChild, mv = e => { const r = s.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = 1 - (e.clientY - r.top) / r.height * 2; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } tch.sx = x; tch.sy = y; tch.on = Math.min(1, l) > .22 ? 1 : 0; kn.style.transform = `translate(${x * 70}%,${-y * 70}%)`; }; s.addEventListener('pointerdown', e => { e.preventDefault(); try { s.setPointerCapture(e.pointerId); } catch (_) { } mv(e); s._d = 1; }); s.addEventListener('pointermove', e => { if (s._d) mv(e); }); for (const n of ['pointerup', 'pointercancel']) s.addEventListener(n, () => { s._d = 0; tch.on = tch.sx = tch.sy = 0; kn.style.transform = ''; }); }
  addEventListener('contextmenu', e => e.preventDefault());
  function readInput(i, c = race.cars[i]) {
    const solo = net || cfg.players === 1, sets = solo ? KEYS.slice(0, 2) : [KEYS[i]], any = n => sets.some(k => [].concat(k[n]).some(q => keys[q])) ? 1 : 0;   // da soli valgono sia le frecce sia WASD
    const I = { steer: any(0) - any(1), gas: any(2), brake: any(3), turbo: any(4) };
    if (i === 0 && touching()) { if (cfg.stick) { if (tch.on) { I.steer = Sim.clamp(Sim.wrap(Math.atan2(tch.sy / SE, tch.sx) - c.a) * 2.8, -1, 1); I.gas = tch.b ? 0 : 1; } } else { I.steer += tch.l - tch.r; I.gas = tch.b ? 0 : 1; } if (tch.b) I.brake = 1; if (tch.t) I.turbo = 1; }
    let pads = []; try { pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean); } catch (e) { } const g = pads[i]; if (g) { const x = g.axes[0] || 0, B = n => g.buttons[n] && g.buttons[n].value > .3; if (Math.abs(x) > .15) I.steer = -x; if (B(14)) I.steer = 1; if (B(15)) I.steer = -1; if (B(0) || B(7)) I.gas = 1; if (B(1) || B(6)) I.brake = 1; if (B(2) || B(5)) I.turbo = 1; }
    I.steer = Sim.clamp(I.steer, -1, 1); return I;
  }
  function setPause(v) { if (net || demo || !race || !$('ui').hidden) return; paused = v == null ? !paused : v; $('pause').textContent = paused ? 'Riprendi' : 'Pausa'; }
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); }); let sure = 0; $('pause').onclick = () => { if (!net) return setPause(); if (sure) { clearTimeout(sure); sure = 0; return rooms.retire(); } $('pause').textContent = 'Sicuro?'; sure = setTimeout(() => { sure = 0; $('pause').textContent = net ? 'Ritirati' : 'Pausa'; }, 2500); };   // in rete non c'e' pausa: due tocchi per ritirarsi
  $('mute').onclick = () => { Snd.init(); $('mute').textContent = Snd.toggle() ? 'Audio sì' : 'Audio no'; };

  /* ------------------------------------------------ colonna laterale (solo schermi larghi) */
  let hudT = 0;
  function hud() { const lead = race.order[0]; $('rank').innerHTML = race.order.map((c, i) => `<li class="${mine(c) ? 'me' : ''}${c.stale ? ' via' : ''}" style="--c:${COL[c.i]}"><b>${i + 1}</b><span>${esc(c.human ? c.name : c.name.split(' ').pop().replace(/^(.{7})..+/, '$1.'))}</span><em>${c.pit ? 'box' : c.done ? c.time.toFixed(1) : i ? '+' + Math.max(0, (lead.prog - c.prog) / race.track.N).toFixed(1) : ''}</em></li>`).join('') + (net && net.link.rtt != null ? `<li class="rete"><b></b><span>rete ${Math.round(net.link.rtt)} ms</span></li>` : ''); }
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

  /* ------------------------------------------------ schermate */
  function ui(html, cls = '') { const u = $('ui'); u.className = cls; u.innerHTML = `<div class="panel">${html}</div>`; u.hidden = false; u.scrollTop = 0; document.body.classList.toggle('stick', cfg.stick); }
  const on = (id, f) => { $(id).onclick = () => { Snd.init(); Snd.play('click'); f(); }; };
  const opts = (key, list, names) => list.map((v, i) => `<button class="opt" data-k="${key}" data-i="${i}" aria-pressed="${cfg[key] === v}">${names ? names[i] : v}</button>`).join('');
  const KEYTXT = ['<kbd>↑ ↓ ← →</kbd> turbo <kbd>Invio</kbd>', '<kbd>W A S D</kbd> turbo <kbd>Q</kbd>', '<kbd>I J K L</kbd> turbo <kbd>O</kbd>'];
  function title() {
    demo = true; champ = null; paused = false; const L = { players: [1, 2, 3], level: ['Facile', 'Medio', 'Tosto'], laps: [5, 10, 15], stick: [true, false] };
    ui(`<h1>Indy Sullivan 500</h1><p>Gran Premio Maltignani: cinque monoposto intorno a casa. Occhio al gelso.</p>
      <div class="row"><span>Giocatori</span>${opts('players', L.players)}</div>${touching() && cfg.players > 1 ? '<p>Il touch guida la prima auto: per gli altri serve una tastiera o un gamepad.</p>' : ''}<p class="keys">${KEYTXT.slice(0, cfg.players).map((k, i) => `<span style="--c:${COL[i]}">${cfg.players > 1 ? 'Indy ' + (i + 1) + ': ' : ''}${k}</span>`).join('')}</p><div class="row"><span>Avversari</span>${opts('level', L.level)}</div><div class="row"><span>Durata GP</span>${opts('laps', L.laps, L.laps.map(n => n + ' giri'))}</div>${touching() ? `<div class="row"><span>Sterzo</span>${opts('stick', L.stick, ['Levetta', 'Frecce'])}</div>` : ''}
      <div class="row"><button class="go" id="goC">Campionato</button><button class="go alt" id="goS">Gara singola</button>${online ? '<button class="go blu" id="goN">In rete</button>' : ''}<button class="opt" id="goR">Impostazioni${Sim.changed(cfg.rules).length ? ' (' + Sim.changed(cfg.rules).length + ')' : ''}</button><button class="opt" id="goH">Come si gioca</button></div>`, 'title');
    $('ui').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { cfg[b.dataset.k] = L[b.dataset.k][b.dataset.i]; store.cfg = cfg; save(); Snd.init(); Snd.play('click'); title(); }); on('goC', newChamp); on('goS', pickTrack); if (online) on('goN', () => rooms.open()); on('goH', help); on('goR', settings);
    if (!race || !race._demo || race.over) startDemo();
  }
  /* impostazioni della gara (Sim.RULES): lo stesso pannello serve al menu e alla stanza in rete */
  const rules = {
    show: (r, v) => r.id === 'turbo' ? String(v) : v ? v + '%' : 'no',
    text: o => Sim.changed(o).map(r => r.name + ' ' + rules.show(r, o[r.id])).join(', ') || 'normali',
    html: (o, note) => `<h2>Impostazioni</h2><p>${note}</p><div class="rules">${Sim.RULES.map(r => { const v = o[r.id]; return `<div class="rule ${v !== r.std ? 'mod' : ''}"><span><b>${r.name}</b><small>${r.info}</small></span><button class="opt" id="r0_${r.id}" aria-label="${r.name}: meno" ${v <= r.min ? 'disabled' : ''}>-</button><output aria-live="polite">${rules.show(r, v)}</output><button class="opt" id="r1_${r.id}" aria-label="${r.name}: più" ${v >= r.max ? 'disabled' : ''}>+</button></div>`; }).join('')}</div>
      <div class="row" style="margin:0"><button class="go" id="ok">Fatto</button><button class="opt" id="std" ${Sim.changed(o).length ? '' : 'disabled'}>Tutto normale</button></div>`,
    bind: (o, set, back) => { for (const r of Sim.RULES) for (const [k, d] of [[0, -r.step], [1, r.step]]) on(`r${k}_${r.id}`, () => set({ [r.id]: o[r.id] + d })); on('std', () => set(Sim.rulesOf())); on('ok', back); }
  };
  function settings() {
    const u = $('ui'), again = !!$('std'), top = u.scrollTop, f = document.activeElement && document.activeElement.id; ui(rules.html(cfg.rules, 'Valgono per tutte le auto, computer compreso. In rete decide chi ospita, e la sua stanza parte da queste. I record si salvano solo se è tutto normale.'));
    rules.bind(cfg.rules, d => { Object.assign(cfg.rules, d); store.cfg = cfg; save(); settings(); }, title); if (again) { u.scrollTop = top; if (f && $(f)) $(f).focus(); }
  }
  function help() {
    ui(`<h2>Come si gioca</h2><p>Un pieno non basta: quando lampeggia <b>PIT NOW!</b> entra nella corsia davanti a casa e fermati sulla <b>piazzola del tuo colore</b>. I meccanici rimettono benzina, gomme e carrozzeria. Premi turbo per ripartire prima. In corsia non c'è limite di velocità, ma i muretti restano. Attento: chi è fermo ai box si può <b>speronare</b>, e la sosta salta. Vale per tutti.</p><p>Una botta forte e l'auto <b>prende fuoco</b>: hai circa un giro per arrivare ai box, dove la spengono. Se non ce la fai scoppia, e perdi tempo ad aspettare l'estintore. Fuori dall'asfalto si va piano. In discesa dal cancello si vola.</p>
      <p>${touching() ? 'Levetta: punti dove vuoi andare e l\'auto accelera da sola. Tasti Freno e Turbo a destra.' : 'Fino a tre sullo stesso schermo. Rosso: frecce e turbo con <kbd>Invio</kbd> o <kbd>Spazio</kbd>. Giallo: <kbd>WASD</kbd> e <kbd>Q</kbd>. Blu: <kbd>IJKL</kbd> e <kbd>O</kbd>. Vanno anche i gamepad. <kbd>P</kbd> pausa.'}</p><button class="go" id="ok">Capito</button>`); on('ok', title);
  }
  function pickTrack() { ui(`<h2>Scegli la pista</h2><div class="shop">${RACES.map((r, i) => `<button id="t${i}"><b>${r.n}</b><small>${r.s}</small><small>${store.best && store.best[r.l] ? 'Record ' + store.best[r.l].toFixed(2) + ' s' : 'Nessun record'}</small></button>`).join('')}</div><button class="opt" id="back">Indietro</button>`); RACES.forEach((r, i) => on('t' + i, () => { single = true; champ = makeChamp(); champ.race = i; go(); })); on('back', title); }
  function makeChamp() { const L = LEVEL[cfg.level], n = cfg.players; return { race: 0, cars: COL.map((c, i) => ({ i, human: i < n, name: i < n ? (n > 1 ? 'Indy ' + (i + 1) : 'Indy') : AI[i - n + (n - 1)] || AI[i - n], skill: i < n ? 0 : L[i - n], kit: Object.assign(Sim.freshKit(), { turbo: cfg.rules.turbo }), cash: 100, pts: 0, wins: 0 })) }; }
  function newChamp() { single = false; champ = makeChamp(); officina(); }
  function officina(k = 0) {
    const hs = champ.cars.filter(c => c.human), c = hs[k], r = RACES[champ.race]; if (!c) { champ.cars.filter(q => !q.human).forEach(aiShop); return go(); }
    const draw = () => { ui(`<div class="row" style="margin:0"><h2>Officina${hs.length > 1 ? ' di ' + esc(c.name) : ''}</h2><span class="cash" style="width:auto">€ ${c.cash}K</span></div><p>Prova ${champ.race + 1} di ${RACES.length}: ${r.n}, ${r.s.toLowerCase()}. ${cfg.laps} giri.${hs.length > 1 ? ' Comandi: ' + KEYTXT[k] : ''}</p>
        <div class="shop">${Sim.UPGRADES.map(u => { const v = c.kit[u.id], full = v >= u.max; return `<button id="u_${u.id}" ${full || c.cash < u.cost ? 'disabled' : ''}><b><span>${u.name}</span><span>${full ? 'max' : '€' + u.cost + 'K'}</span></b><small>${u.info}</small>${u.id === 'turbo' ? `<small>Ne hai ${v}</small>` : `<span class="pips">${[0, 1, 2, 3, 4].map(i => `<i class="${i < v ? 'y' : ''}"></i>`).join('')}</span>`}</button>`; }).join('')}</div>
        <div class="row" style="margin:0"><button class="go" id="ok">${k + 1 < hs.length ? 'Tocca a ' + esc(hs[k + 1].name) : 'In griglia'}</button><button class="opt" id="quit">Abbandona</button></div>`);
      Sim.UPGRADES.forEach(u => $('u_' + u.id).onclick = () => { c.cash -= u.cost; c.kit[u.id] += u.id === 'turbo' ? 5 : 1; Snd.play('soldi'); draw(); }); on('ok', () => officina(k + 1)); on('quit', title); }; draw();
  }
  function aiShop(c) { for (let g = 0; g < 12; g++) { const L = Sim.UPGRADES.filter(u => u.cost <= c.cash && c.kit[u.id] < (u.id === 'turbo' ? 14 : cfg.level === 'Facile' ? 2 : cfg.level === 'Medio' ? 4 : 5)); if (!L.length) return; const u = L[Math.random() * L.length | 0]; c.cash -= u.cost; c.kit[u.id] += u.id === 'turbo' ? 5 : 1; } }
  const drivers = L => L.map(c => ({ name: c.name, human: c.human, skill: c.skill, kit: c.kit }));
  async function begin(r, opt, stale) { const n = ++turn, a = await loadArt(r); if (n !== turn || stale && stale()) return null; art = a; track = r; race = new Sim.Race(MAP, Object.assign({ layout: r.l }, opt)); parts = []; marsh = []; boom = []; MARK.fill(0); fit(); tags = []; over = 0; acc = 0; crew.forEach(m => { m.x = m.hx; m.y = m.hy; }); return race; }
  async function startDemo() { const r = RACES[Math.random() * RACES.length | 0]; try { if (await begin(r, { laps: 30, seed: Math.random() * 1e9, count: 0, drivers: ['Indy', ...AI].map((n, i) => ({ name: n, skill: .9 - i * .07, human: false })) })) race._demo = true; } catch (e) { fail(e); } }
  const fail = e => ui(`<h2>Immagini non caricate</h2><p>${esc(e.message)}. Ricarica la pagina.</p>`);
  async function go() {                                                            // griglia: prima gara a caso, poi classifica rovesciata come nelle sale giochi
    const r = RACES[champ.race]; ui(`<h2>${r.n}</h2><p>${r.s}. Si scalda il motore…</p>`); let grid = [0, 1, 2, 3, 4].sort((a, b) => champ.cars[a].pts - champ.cars[b].pts || Math.random() - .5);
    try { await begin(r, { laps: cfg.laps, rules: cfg.rules, seed: Math.random() * 1e9, drivers: drivers(champ.cars), grid }); demo = false; paused = false; $('pause').textContent = 'Pausa'; $('ui').hidden = true; after = 0; if (document.activeElement) document.activeElement.blur(); } catch (e) { fail(e); }
  }
  function results() {
    const o = race.order; o.forEach((c, i) => { const q = champ.cars[c.i]; q.cash += Sim.PRIZES[i]; q.pts += Sim.POINTS[i]; if (!i) q.wins++; q.kit.turbo = c.turbos; });
    const best = race.cars.reduce((a, c) => c.best && (!a || c.best < a.best) ? c : a, null), me = o.findIndex(c => c.human); if (best) champ.cars[best.i].cash += 10;
    ui(`<h2>${me === 0 ? 'Vittoria!' : 'Ordine d\'arrivo'}</h2><table><tr><th></th><th>Pilota</th><th>Giro migliore</th><th>Premio</th><th>Punti</th></tr>${o.map((c, i) => `<tr class="${c.human ? 'me' : ''}" style="--c:${COL[c.i]}"><td>${i + 1}</td><td><i></i>${esc(c.name)}</td><td>${c.best ? c.best.toFixed(2) : '-'}${c === best ? ' ★' : ''}</td><td>€ ${Sim.PRIZES[i] + (c === best ? 10 : 0)}K</td><td>+${Sim.POINTS[i]}</td></tr>`).join('')}</table>
      <div class="row" style="margin:0"><button class="go" id="ok">${single ? 'Rivincita' : 'Avanti'}</button><button class="opt" id="quit">Menu</button></div>`); on('quit', title); on('ok', () => { if (single) return go(); champ.race++; standings(); });
  }
  function standings() {
    const end = champ.race >= RACES.length, o = champ.cars.slice().sort((a, b) => b.pts - a.pts || b.wins - a.wins), w = o[0];
    ui(`<h2>${end ? (w.human ? 'Campione di Maltignani!' : 'Vince ' + esc(w.name)) : 'Classifica del campionato'}</h2>${end ? `<p>${w.human ? 'La Jeep rossa sotto la tettoia è tua per un giro d\'onore. Il pubblico sul balcone è in delirio.' : 'Il gatto bianco scuote la testa. Ci si rivede l\'anno prossimo.'}</p>` : ''}<table><tr><th></th><th>Pilota</th><th>Vittorie</th><th>Cassa</th><th>Punti</th></tr>${o.map((c, i) => `<tr class="${c.human ? 'me' : ''}" style="--c:${COL[c.i]}"><td>${i + 1}</td><td><i></i>${esc(c.name)}</td><td>${c.wins}</td><td>€ ${c.cash}K</td><td>${c.pts}</td></tr>`).join('')}</table><button class="go" id="ok">${end ? 'Torna al menu' : 'In officina'}</button>`); if (end) Snd.play('arrivo'); on('ok', end ? title : () => officina());
  }

  /* ------------------------------------------------ gare in rete: le stanze sono in net/lobby.js */
  const where = () => race.count > 0 ? -race.count : race.t, IDLE = { steer: 0, gas: 0, brake: 0, turbo: 0 };
  /* il tempo di gara e' quello del server: si simula fino a li', anche quando la scheda e' rimasta indietro (e allora a mani ferme) */
  function advance() {
    if (!net || net.go == null) return; const T = (net.link.now() - net.go) / 1000; if (!net.set) { net.set = true; race.count = Math.max(Sim.DT / 2, -T); }
    for (let n = 0; n < 600 && where() + Sim.DT <= T; n++) { Object.assign(race.me.inp, T - where() > .5 ? IDLE : readInput(0, race.me)); race.step(); effects(); events(); }
  }
  const idle = () => !net && !$('ui').hidden && $('ui').className === 'title', rooms = Lobby({
    $, esc, on, ui, save, store, cfg, rules, COL, RACES, advance, title: () => title(), online: () => { online = true; if (idle()) title(); }, idle, racing: () => !!net && net.go != null, lost: v => { if (net) net.lost = v; },
    prepare: async (link, s, ps, stale) => {
      const r = RACES[s.track]; if (!await begin(r, { layout: r.l, laps: s.laps, rules: s.rules, count: 99, net: true, drivers: ps.map(p => ({ i: p.car, id: p.id, name: p.name, human: true, kit: { turbo: s.rules.turbo }, remote: p.id !== link.you })) }, stale)) return null;
      net = { link, go: null, wait: '', lost: false }; demo = paused = false; champ = null; $('pause').textContent = 'Ritirati'; $('ui').hidden = true; if (document.activeElement) document.activeElement.blur(); return race;
    },
    waiting: t => { if (net) net.wait = t; }, begin: go => { net.go = go; net.wait = ''; }, halt: () => { if (net) { net.go = null; net.wait = ''; } },
    stop: () => { $('pause').textContent = 'Pausa'; if (!net) return; net = null; demo = true; startDemo(); }
  });

  /* ------------------------------------------------ ciclo */
  function frame(t) {
    requestAnimationFrame(frame); const dt = Math.min(.1, (t - lastT) / 1000 || 0); lastT = t; if (!race || !art) return;
    if (net) { advance(); if (net) net.link.pump(); } else if (!paused) { acc += dt; let n = 0; while (acc >= Sim.DT && n++ < 6) { acc -= Sim.DT; if (!demo) for (const c of race.cars) if (c.human) race.setInput(c.i, readInput(c.i)); race.step(); effects(); events(); } if (n >= 6) acc = 0; }
    draw(); if ((hudT -= dt) <= 0) { hudT = .12; hud(); }
    Snd.engines(demo || paused || !$('ui').hidden ? [] : race.cars.filter(mine).map(c => ({ speed: c.speed * .53, gas: c.inp.gas, boost: c.boost > 0, on: !c.pit && !race.over, skid: c.skid * .4 })));
    if (!demo && !net && race.over && !paused) { after += dt; if (after > 2.6 && $('ui').hidden) results(); }
  }
  window.INDY = { get race() { return race; }, get champ() { return champ; }, cfg, go, title, RACES, rooms, get net() { return net; } };   // comodo per i test
  const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => champ && !single ? { champ } : {});
  const boot = d => { if (d && d.champ && d.champ.cars && d.champ.race < RACES.length) { champ = d.champ; startDemo(); officina(); } else title(); requestAnimationFrame(frame); };
  hot && hot.ready ? hot.ready(boot) : boot(null);
}
