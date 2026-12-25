/* INDY SULLIVAN 500 - grafica, comandi, schermate. La gara vera sta in sim.js */
{
  'use strict';
  const $ = id => document.getElementById(id), MAP = window.MAP, W = 1600, H = 1200, V = MAP.view, K = W / V.width_m, E = V.elev_deg * Math.PI / 180, SE = Math.sin(E), CE = Math.cos(E);
  const COL = ['#d01c1c', '#f2b90f', '#1c55c4', '#1f9a4a', '#eeeae0'], AI = ['Zia Travertina', 'Geom. Ghiaia', 'Don Cedro', 'Rag. Gelso'];
  const RACES = [{ l: 'corto', w: 'giorno', n: 'Anello di casa', s: 'Pomeriggio' }, { l: 'giardino', w: 'giorno', n: 'Giro del gelso', s: 'Pomeriggio' }, { l: 'corto', w: 'tramonto', n: 'Anello di casa', s: 'Tramonto' }, { l: 'giardino', w: 'notte', n: 'Giro del gelso', s: 'Notturna' }];
  const LEVEL = { Facile: [.52, .42, .34, .26], Medio: [.8, .7, .6, .5], Tosto: [1, .94, .88, .8] };
  const ctx = {}; for (const c of ['bg', 'dyn', 'fg', 'top']) ctx[c] = $(c).getContext('2d');
  const px = (x, y, z) => [W / 2 + (x - V.center[0]) * K, H / 2 - ((y - V.center[1]) * SE + (z - V.center[2]) * CE) * K];
  let store = {}; try { store = JSON.parse(localStorage.getItem('indy500') || '{}'); } catch (e) { }
  const save = () => { try { localStorage.setItem('indy500', JSON.stringify(store)); } catch (e) { } };
  const cfg = Object.assign({ players: 1, level: 'Medio', laps: 8, stick: true }, store.cfg);
  let race = null, demo = true, paused = false, art = null, parts = [], tags = [], champ = null, acc = 0, lastT = 0, over = 0, track = null, after = null, single = false, shot = null;

  /* ------------------------------------------------ immagini */
  const cache = {}; const img = u => cache[u] || (cache[u] = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('manca ' + u)); i.src = u; }));
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const TINT = { giorno: null, tramonto: ['rgba(120,45,30,.20)', 'rgba(20,12,45,.10)'], notte: ['rgba(8,14,44,.34)'] };
  async function loadArt(r) {
    const n = `assets/${r.l}_${r.w}`, [bg, mask, shade, cars] = await Promise.all([img(n + '.jpg'), img(n + '_mask.png'), img(n + '_shade.png'), img('assets/cars.webp')]);
    ctx.bg.globalAlpha = 1; ctx.bg.drawImage(bg, 0, 0, W, H); const f = ctx.fg; f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, W, H); f.drawImage(mask, 0, 0, W, H); f.globalCompositeOperation = 'source-in'; f.drawImage(bg, 0, 0, W, H); f.globalCompositeOperation = 'source-over';
    const lit = canvas(cars.width, cars.height), a = lit.getContext('2d'); a.drawImage(cars, 0, 0); a.globalCompositeOperation = 'source-atop'; for (const t of TINT[r.w] || []) { a.fillStyle = t; a.fillRect(0, 0, lit.width, lit.height); }
    const dark = canvas(cars.width, cars.height), d = dark.getContext('2d'); d.drawImage(cars, 0, 0); d.globalCompositeOperation = 'source-in'; d.fillStyle = r.w === 'notte' ? '#050818' : '#10142a'; d.fillRect(0, 0, dark.width, dark.height);
    let sh = null, ref = 1; try { const c = canvas(400, 300), q = c.getContext('2d', { willReadFrequently: true }); q.drawImage(shade, 0, 0); const D = q.getImageData(0, 0, 400, 300).data; sh = new Uint8Array(120000); for (let i = 0; i < sh.length; i++) sh[i] = D[i * 4]; ref = sh.slice().sort()[Math.floor(sh.length * (r.w === 'notte' ? .93 : .7))] || 1; } catch (e) { sh = null; }   // da file:// il browser vieta la lettura: si gioca lo stesso
    return { r, lit, dark, sh, ref, night: r.w === 'notte' };
  }
  const light = (x, y) => { if (!art.sh) return 1; const i = Math.round(y / 4) * 400 + Math.round(x / 4); return Math.min(1, (art.sh[i] || 0) / art.ref); };

  /* ------------------------------------------------ disegno */
  const ground = (c, x, y, z, a) => { const p = px(x, y, z); c.setTransform(K, 0, 0, K * SE, p[0], p[1]); c.rotate(-a); };
  const glow = (() => { const c = canvas(256, 128), g = c.getContext('2d'), r = g.createRadialGradient(20, 64, 2, 60, 64, 190); r.addColorStop(0, 'rgba(255,240,200,.75)'); r.addColorStop(.35, 'rgba(255,225,160,.28)'); r.addColorStop(1, 'rgba(255,210,140,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(8, 60); g.lineTo(250, 4); g.lineTo(250, 124); g.lineTo(8, 68); g.fill(); return c; })();
  function part(type, x, y, z, vx, vy, vz, life, size, col) { if (parts.length < 420) parts.push({ type, x, y, z, vx, vy, vz, life, max: life, size, col }); }
  const R = Math.random;
  function drawCar(d, c) {
    const T = race.track, z = T.height(c.y), p = px(c.x, c.y, z), f = Math.round(((c.a / (Math.PI * 2)) % 1 + 1) % 1 * 48) % 48, sx = f % 16 * 128, sy = (c.i * 3 + (f >> 4)) * 128, sh = c.pit ? Math.abs(Math.sin(c.pit.t * 30)) * .6 : c.skid > 2 ? (R() - .5) * 1.6 : 0;
    d.drawImage(art.lit, sx, sy, 128, 128, p[0] - 64, p[1] - 64 + sh, 128, 128); const L = light(p[0], p[1]); if (L < .97) { d.globalAlpha = (1 - L) * (art.night ? .62 : .5); d.drawImage(art.dark, sx, sy, 128, 128, p[0] - 64, p[1] - 64 + sh, 128, 128); d.globalAlpha = 1; }
  }
  const crew = []; MAP.pit.boxes.forEach((b, i) => [[-.55, -.4], [.55, -.4], [-.8, .95], [.8, .95]].forEach((o, k) => crew.push({ i, k, hx: b[0] - .75 + k * .5, hy: -4.92, x: b[0] - .75 + k * .5, y: -4.92, tx: b[0] + o[0] * 1.15, ty: b[1] + o[1] * .95 })));
  function draw() {
    const d = ctx.dyn, T = race.track, now = performance.now() / 1000; d.setTransform(1, 0, 0, 1, 0, 0); d.clearRect(0, 0, W, H);
    if (art.night) { d.globalCompositeOperation = 'lighter'; for (const c of race.cars) { ground(d, c.x, c.y, T.height(c.y), c.a); d.drawImage(glow, .8, -1.5, 6, 3); } d.setTransform(1, 0, 0, 1, 0, 0); d.globalCompositeOperation = 'source-over'; }
    drawParts(d, 0);
    const L = race.cars.map(c => ({ y: c.y, c })).concat(crew.map(m => ({ y: m.y, m }))).sort((a, b) => b.y - a.y);
    for (const o of L) if (o.c) drawCar(d, o.c); else { const m = o.m, p = px(m.x, m.y, 0), far = Math.abs(m.y - m.hy) > .3; const s = far ? 4 + m.k : (m.k + m.i + (race.over ? Math.floor(now * 4) : 0)) % 4; d.drawImage(art.lit, s * 128, 1920, 128, 128, p[0] - 64, p[1] - 64 - (far ? Math.abs(Math.sin(now * 14 + m.k)) * 2 : 0), 128, 128); }
    drawParts(d, 1);
    const t = ctx.top; t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, W, H); t.textAlign = 'center'; t.textBaseline = 'middle'; t.lineJoin = 'round';
    for (const c of race.cars) if (c.human) { const p = px(c.x, c.y, T.height(c.y) + 1.5), b = Math.sin(now * 6) * 3; t.fillStyle = COL[c.i]; t.strokeStyle = '#fff'; t.lineWidth = 5; t.beginPath(); t.moveTo(p[0] - 13, p[1] - 22 + b); t.lineTo(p[0] + 13, p[1] - 22 + b); t.lineTo(p[0], p[1] - 3 + b); t.closePath(); t.stroke(); t.fill();
      const w = c.done ? '' : c.pit ? 'BOX ' + Math.round(c.fuel) + '%' : c.wrong > .8 ? 'CONTROMANO!' : c.dmg >= 100 ? 'AL BOX!' : c.fuel <= 0 ? 'A SECCO!' : c.fuel < 22 && now % .7 < .45 ? 'BENZINA!' : ''; if (w) label(t, w, p[0], p[1] - 44, 30, '#fff', COL[c.i]); }
    tags = tags.filter(g => (g.t -= 1 / 60) > 0); for (const g of tags) { t.globalAlpha = Math.min(1, g.t * 2); label(t, g.s, g.x, g.y - (1.4 - g.t) * 34, g.z || 34, g.c || '#fff', '#24180f'); t.globalAlpha = 1; }
    if (race.count > 0 && !demo) { const n = Math.ceil(race.count), x = W / 2, y = H * .83; t.fillStyle = '#17120d'; t.beginPath(); t.roundRect(x - 190, y - 66, 380, 132, 22); t.fill(); for (let i = 0; i < 3; i++) { t.fillStyle = n <= 3 - i ? '#ff3322' : '#4a2620'; t.beginPath(); t.arc(x - 118 + i * 118, y, 46, 0, 7); t.fill(); } }
    if (!demo && race.flag && race.t - over < 0) label(t, 'ULTIMO GIRO', W / 2, 120, 84, '#fff', '#c4161c');
    if (paused) { t.fillStyle = 'rgba(26,18,10,.55)'; t.fillRect(0, 0, W, H); label(t, 'PAUSA', W / 2, H / 2, 130, '#fff', '#24180f'); }
  }
  function label(t, s, x, y, z, fill, line) { t.font = `400 ${z}px "Racing Sans One","Barlow Condensed",sans-serif`; const w = t.measureText(s).width / 2 + 10; const m = innerWidth / innerHeight < .55 ? 200 : 0; x = Math.max(w + m, Math.min(W - w - m, x)); y = Math.max(z, y); t.strokeStyle = line; t.lineWidth = z * .26; t.strokeText(s, x, y); t.fillStyle = fill; t.fillText(s, x, y); }
  function drawParts(d, layer) { for (const p of parts) { if ((p.type === 'dust' ? 0 : 1) !== layer) continue; const q = px(p.x, p.y, p.z), f = p.life / p.max, s = p.size * K * (p.type === 'conf' || p.type === 'spark' ? 1 : 1.9 - f); d.globalAlpha = p.type === 'dust' ? f * .32 : p.type === 'smoke' ? f * .5 : Math.min(1, f * 2); if (p.type === 'fire') d.globalCompositeOperation = 'lighter'; d.fillStyle = p.col; if (p.type === 'conf') d.fillRect(q[0], q[1], s, s * Math.abs(Math.sin(p.life * 9 + p.x))); else { d.beginPath(); d.arc(q[0], q[1], s, 0, 7); d.fill(); } d.globalCompositeOperation = 'source-over'; } d.globalAlpha = 1; }
  function effects() {
    const T = race.track, S = Sim.DT; for (const p of parts) { p.life -= S; p.x += p.vx * S; p.y += p.vy * S; p.z += p.vz * S; if (p.type === 'conf') { p.vz -= 5 * S; if (p.z < T.height(p.y)) { p.z = T.height(p.y); p.vz = p.vx = p.vy = 0; } } else if (p.type === 'spark') p.vz -= 9 * S; } parts = parts.filter(p => p.life > 0);
    const b = ctx.bg; for (const c of race.cars) {
      const z = T.height(c.y), cs = Math.cos(c.a), sn = Math.sin(c.a), rx = c.x - cs * .66, ry = c.y - sn * .66, sp = c.speed, sf = T.surface(c.x, c.y);
      if (sf !== 'pietra' && sp > 3 && R() < .1 + c.skid * .13) part('dust', rx + (R() - .5) * .6, ry + (R() - .5) * .6, z + .1, -c.vx * .08 + R() - .5, -c.vy * .08 + R() - .5, .5, .55, .16 + R() * .12, art.night ? '#8d7f6a' : sf === 'erba' ? '#b49a6c' : '#e6dcc6');
      if (c.skid > 2.1 && !c.pit) { b.globalAlpha = .1; for (const s of [-.39, .39]) { ground(b, rx - sn * s, ry + cs * s, z, Math.atan2(c.vy, c.vx)); b.fillStyle = sf === 'pietra' ? '#1b1714' : '#3b3023'; b.fillRect(-.14, -.075, .28, .15); } b.setTransform(1, 0, 0, 1, 0, 0); b.globalAlpha = 1; }
      if (c.boost > 0) for (let i = 0; i < 2; i++) part('fire', c.x - cs * 1.1 + (R() - .5) * .2, c.y - sn * 1.1 + (R() - .5) * .2, z + .3, -cs * 3 + c.vx * .4, -sn * 3 + c.vy * .4, .2, .16 + R() * .1, .13, i ? '#ffd24a' : '#ff6a1a');
      if (c.dmg > 55 && R() < (c.dmg - 45) / 160) part('smoke', c.x - cs * .4, c.y - sn * .4, z + .5, c.vx * .3, c.vy * .3, 1.4, .9, .16, c.dmg > 85 ? '#26221f' : '#8b8680'); if (c.dmg >= 100 && R() < .5) part('fire', c.x - cs * .4 + (R() - .5) * .3, c.y - sn * .4 + (R() - .5) * .3, z + .4, 0, 0, 1.5, .3, .14, R() < .5 ? '#ff7a1a' : '#ffc42a');
    }
    for (const m of crew) { const q = race.boxes[m.i].car && race.boxes[m.i].car.pit, x = q ? m.tx : m.hx, y = q ? m.ty : m.hy, dx = x - m.x, dy = y - m.y, l = Math.hypot(dx, dy), v = Math.min(l, 5.2 * S); if (l > .01) { m.x += dx / l * v; m.y += dy / l * v; } }
    if (race.finished && !demo && R() < .35 && race.t < over + 9) { const x = -3 + R() * 7; part('conf', x, -14 + R() * 8, 5, R() - .5, R() - .5, -.5, 3.4, .13, ['#c4161c', '#f2b90f', '#fff', '#1c55c4', '#1f9a4a'][R() * 5 | 0]); }
  }
  function events() {
    for (const e of race.events) {
      const c = e.c, me = c && c.human, loud = !demo && (me || (e.o && e.o.human)); if (e.type === 'botta' || e.type === 'muro') { const z = race.track.height(e.y) + .3; for (let i = 0; i < Math.min(9, e.f * 1.6); i++) part('spark', e.x, e.y, z, (R() - .5) * 5, (R() - .5) * 5, 1 + R() * 3, .3 + R() * .2, .05, R() < .5 ? '#fff1b0' : '#ffb02a'); }
      if (demo) continue; if (loud || ['luce', 'via', 'ultimo'].includes(e.type)) Snd.play(e.type, e.f); if (e.type === 'via') Snd.play('folla'); if (e.type === 'ultimo') over = race.t + 1.8;
      if (me) { const p = px(c.x, c.y, race.track.height(c.y) + 2.4); if (e.type === 'giro' && !c.done) { const key = track.l, rec = !store.best || !store.best[key] || e.t < store.best[key]; if (rec && c.lap > 1) { (store.best = store.best || {})[key] = e.t; save(); } tags.push({ s: e.t.toFixed(2) + (rec && c.lap > 1 ? ' RECORD!' : ''), x: p[0], y: p[1], t: 1.4, c: rec && c.lap > 1 ? '#ffd24a' : '#fff' }); } if (e.type === 'arrivo') { over = Math.max(over, race.t); Snd.play('folla'); tags.push({ s: c.done === 1 ? 'VITTORIA!' : c.done + '° POSTO', x: W / 2, y: 300, t: 3.2, z: 110, c: '#ffd24a' }); } }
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
  function readInput(i) {
    const c = race.cars[i], solo = cfg.players === 1, sets = solo ? KEYS.slice(0, 2) : [KEYS[i]], any = n => sets.some(k => [].concat(k[n]).some(q => keys[q])) ? 1 : 0;   // da soli valgono sia le frecce sia WASD
    const I = { steer: any(0) - any(1), gas: any(2), brake: any(3), turbo: any(4) };
    if (i === 0 && touching()) { if (cfg.stick) { if (tch.on) { I.steer = Sim.clamp(Sim.wrap(Math.atan2(tch.sy / SE, tch.sx) - c.a) * 2.8, -1, 1); I.gas = tch.b ? 0 : 1; } } else { I.steer += tch.l - tch.r; I.gas = tch.b ? 0 : 1; } if (tch.b) I.brake = 1; if (tch.t) I.turbo = 1; }
    let pads = []; try { pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean); } catch (e) { } const g = pads[i]; if (g) { const x = g.axes[0] || 0, B = n => g.buttons[n] && g.buttons[n].value > .3; if (Math.abs(x) > .15) I.steer = -x; if (B(14)) I.steer = 1; if (B(15)) I.steer = -1; if (B(0) || B(7)) I.gas = 1; if (B(1) || B(6)) I.brake = 1; if (B(2) || B(5)) I.turbo = 1; }
    I.steer = Sim.clamp(I.steer, -1, 1); return I;
  }
  function setPause(v) { if (demo || !race || !$('ui').hidden) return; paused = v == null ? !paused : v; $('pause').textContent = paused ? 'Riprendi' : 'Pausa'; }
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); }); $('pause').onclick = () => setPause(); $('mute').onclick = () => { Snd.init(); $('mute').textContent = Snd.toggle() ? 'Audio sì' : 'Audio no'; };

  /* ------------------------------------------------ pannelli laterali */
  let hudT = 0;
  function hud() {
    const n = Math.max(0, ...race.cars.filter(c => c.human || demo).map(c => c.lap)); $('lap').textContent = demo ? 'demo' : Math.min(race.laps, n + 1) + '/' + race.laps; const lead = race.order[0];
    $('rank').innerHTML = race.order.map((c, i) => `<li class="${c.human ? 'me' : ''}" style="--c:${COL[c.i]}"><b>${i + 1}</b><span>${esc(c.human ? c.name : c.name.split(' ').pop())}</span><em>${c.pit ? 'box' : c.done ? c.time.toFixed(1) : i ? '+' + Math.max(0, (lead.prog - c.prog) / race.track.N).toFixed(1) : ''}</em></li>`).join('');
    const g = (l, v, k, low) => `<div class="g ${low ? 'low' : ''}" style="--v:${v};--k:${k}">${l}<i></i></div>`;
    $('cards').innerHTML = demo ? '' : race.cars.filter(c => c.human).map(c => `<div class="card" style="--c:${COL[c.i]}"><h3>${esc(c.name)}<b>${c.turbos} turbo</b></h3>${g('Benzina', c.fuel, '#d08a12', c.fuel < 22)}${g('Gomme', c.tyre, '#4d6227', c.tyre < 20)}${g('Danni', c.dmg, '#c4161c', c.dmg > 80)}</div>`).join('');
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

  /* ------------------------------------------------ schermate */
  function ui(html, cls = '') { const u = $('ui'); u.className = cls; u.innerHTML = `<div class="panel">${html}</div>`; u.hidden = false; u.scrollTop = 0; document.body.classList.toggle('stick', cfg.stick); }
  const on = (id, f) => { $(id).onclick = () => { Snd.init(); Snd.play('click'); f(); }; };
  const opts = (key, list, names) => list.map((v, i) => `<button class="opt" data-k="${key}" data-i="${i}" aria-pressed="${cfg[key] === v}">${names ? names[i] : v}</button>`).join('');
  const KEYTXT = ['<kbd>↑ ↓ ← →</kbd> turbo <kbd>Invio</kbd>', '<kbd>W A S D</kbd> turbo <kbd>Q</kbd>', '<kbd>I J K L</kbd> turbo <kbd>O</kbd>'];
  function title() {
    demo = true; champ = null; paused = false; const L = { players: [1, 2, 3], level: ['Facile', 'Medio', 'Tosto'], laps: [5, 8, 12], stick: [true, false] };
    ui(`<h1>Indy Sullivan 500</h1><p>Gran Premio Maltignani: cinque monoposto intorno a casa, in senso antiorario. Occhio al gelso.</p>
      <div class="row"><span>Giocatori</span>${opts('players', L.players)}</div>${touching() && cfg.players > 1 ? '<p>Il touch guida la prima auto: per gli altri serve una tastiera o un gamepad.</p>' : ''}<p class="keys">${KEYTXT.slice(0, cfg.players).map((k, i) => `<span style="--c:${COL[i]}">${cfg.players > 1 ? 'Indy ' + (i + 1) + ': ' : ''}${k}</span>`).join('')}</p><div class="row"><span>Avversari</span>${opts('level', L.level)}</div><div class="row"><span>Giri</span>${opts('laps', L.laps)}</div>${touching() ? `<div class="row"><span>Sterzo</span>${opts('stick', L.stick, ['Levetta', 'Frecce'])}</div>` : ''}
      <div class="row"><button class="go" id="goC">Campionato</button><button class="go alt" id="goS">Gara singola</button><button class="opt" id="goH">Come si gioca</button></div>`, 'title');
    $('ui').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { cfg[b.dataset.k] = L[b.dataset.k][b.dataset.i]; store.cfg = cfg; save(); Snd.init(); Snd.play('click'); title(); }); on('goC', newChamp); on('goS', pickTrack); on('goH', help);
    if (!race || !race._demo || race.over) startDemo();
  }
  function help() {
    ui(`<h2>Come si gioca</h2><p>Un pieno non basta per finire: prima o poi devi fermarti ai <b>box</b>, il riquadro giallo davanti alla porta. Entra piano: i meccanici rimettono benzina, gomme e carrozzeria. Premi turbo per ripartire prima.</p><p>Muri e tamponamenti fanno danni: a 100% il motore va a fuoco e arranchi. In discesa dal cancello si vola, sulla ghiaia si scoda, sul travertino si tiene.</p>
      <p>${touching() ? 'Levetta: punti dove vuoi andare e l\'auto accelera da sola. Tasti Freno e Turbo a destra.' : 'Fino a tre sullo stesso schermo. Rosso: frecce e turbo con <kbd>Invio</kbd> o <kbd>Spazio</kbd>. Giallo: <kbd>WASD</kbd> e <kbd>Q</kbd>. Blu: <kbd>IJKL</kbd> e <kbd>O</kbd>. Vanno anche i gamepad. <kbd>P</kbd> pausa.'}</p><button class="go" id="ok">Capito</button>`); on('ok', title);
  }
  function pickTrack() { ui(`<h2>Scegli la pista</h2><div class="shop">${RACES.map((r, i) => `<button id="t${i}"><b>${r.n}</b><small>${r.s}</small><small>${store.best && store.best[r.l] ? 'Record ' + store.best[r.l].toFixed(2) + ' s' : 'Nessun record'}</small></button>`).join('')}</div><button class="opt" id="back">Indietro</button>`); RACES.forEach((r, i) => on('t' + i, () => { single = true; champ = makeChamp(); champ.race = i; go(); })); on('back', title); }
  function makeChamp() { const L = LEVEL[cfg.level], n = cfg.players; return { race: 0, cars: COL.map((c, i) => ({ i, human: i < n, name: i < n ? (n > 1 ? 'Indy ' + (i + 1) : 'Indy') : AI[i - n + (n - 1)] || AI[i - n], skill: i < n ? 0 : L[i - n], kit: Sim.freshKit(), cash: 100, pts: 0, wins: 0 })) }; }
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
  async function begin(r, opt) { art = await loadArt(r); track = r; race = new Sim.Race(MAP, Object.assign({ layout: r.l }, opt)); parts = []; tags = []; over = 0; acc = 0; crew.forEach(m => { m.x = m.hx; m.y = m.hy; }); }
  async function startDemo() { const r = RACES[Math.random() * RACES.length | 0]; try { await begin(r, { laps: 30, seed: Math.random() * 1e9, count: 0, drivers: ['Indy', ...AI].map((n, i) => ({ name: n, skill: .9 - i * .07, human: false })) }); race._demo = true; } catch (e) { fail(e); } }
  const fail = e => ui(`<h2>Immagini non caricate</h2><p>${esc(e.message)}. Ricarica la pagina.</p>`);
  async function go() {                                                            // griglia: prima gara a caso, poi classifica rovesciata come nelle sale giochi
    const r = RACES[champ.race]; ui(`<h2>${r.n}</h2><p>${r.s}. Si scalda il motore…</p>`); let grid = [0, 1, 2, 3, 4].sort((a, b) => champ.cars[a].pts - champ.cars[b].pts || Math.random() - .5);
    try { await begin(r, { laps: cfg.laps, seed: Math.random() * 1e9, drivers: drivers(champ.cars), grid }); demo = false; paused = false; $('pause').textContent = 'Pausa'; $('ui').hidden = true; after = 0; if (document.activeElement) document.activeElement.blur(); } catch (e) { fail(e); }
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

  /* ------------------------------------------------ ciclo */
  function frame(t) {
    requestAnimationFrame(frame); const dt = Math.min(.1, (t - lastT) / 1000 || 0); lastT = t; if (!race || !art) return;
    if (!paused) { acc += dt; let n = 0; while (acc >= Sim.DT && n++ < 6) { acc -= Sim.DT; if (!demo) for (const c of race.cars) if (c.human) race.setInput(c.i, readInput(c.i)); race.step(); effects(); events(); } if (n >= 6) acc = 0; }
    draw(); if ((hudT -= dt) <= 0) { hudT = .12; hud(); }
    Snd.engines(demo || paused || !$('ui').hidden ? [] : race.cars.filter(c => c.human).map(c => ({ speed: c.speed, gas: c.inp.gas, boost: c.boost > 0, on: !c.pit && !race.over, skid: c.skid })));
    if (!demo && race.over && !paused) { after += dt; if (after > 2.6 && $('ui').hidden) results(); }
  }
  window.INDY = { get race() { return race; }, get champ() { return champ; }, cfg, go, title, RACES };   // comodo per i test
  const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => champ && !single ? { champ } : {});
  const boot = d => { if (d && d.champ && d.champ.cars && d.champ.race < RACES.length) { champ = d.champ; startDemo(); officina(); } else title(); requestAnimationFrame(frame); };
  hot && hot.ready ? hot.ready(boot) : boot(null);
}
