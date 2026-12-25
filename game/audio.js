/* Suoni sintetizzati con WebAudio: nessun file, nessun campionamento dal gioco originale. */
window.Snd = (() => {
  'use strict'; let ac, out, noise, eng = [], mute = false;
  const t = () => ac.currentTime;
  function init() {
    if (ac) { if (ac.state !== 'running') ac.resume().catch(() => {}); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    out = ac.createGain(); out.gain.value = mute ? 0 : .5; const c = ac.createDynamicsCompressor(); out.connect(c); c.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; ac.resume().catch(() => {});
  }
  function tone(f, len, vol = .2, type = 'square', to = f, at = 0) { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), s = t() + at; o.type = type; o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), s + len); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(vol, s + .008); g.gain.exponentialRampToValueAtTime(.001, s + len); o.connect(g); g.connect(out); o.start(s); o.stop(s + len + .02); }
  function hiss(len, vol, f0, f1 = f0, q = 1, type = 'bandpass', at = 0) { if (!ac) return; const b = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(), s = t() + at; b.buffer = noise; b.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, s); f.frequency.exponentialRampToValueAtTime(f1, s + len); g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(.001, s + len); b.connect(f); f.connect(g); g.connect(out); b.start(s, Math.random()); b.stop(s + len); }
  function engines(list) {                                                         // [{speed, gas, boost, on, skid}]
    if (!ac) return; while (eng.length < list.length) { const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(), n = ac.createBufferSource(), nf = ac.createBiquadFilter(), ng = ac.createGain(); o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; g.gain.value = 0; ng.gain.value = 0; nf.type = 'bandpass'; nf.frequency.value = 1500; nf.Q.value = 2.5; n.buffer = noise; n.loop = true; o.connect(f); o2.connect(f); f.connect(g); g.connect(out); n.connect(nf); nf.connect(ng); ng.connect(out); o.start(); o2.start(); n.start(); eng.push({ o, o2, f, g, ng }); }
    eng.forEach((e, i) => { const c = list[i], s = t(); if (!c || !c.on) { e.g.gain.setTargetAtTime(0, s, .05); e.ng.gain.setTargetAtTime(0, s, .05); return; } const gear = c.speed % 3.6 / 3.6, r = 62 + c.speed * 7 + gear * 62 + (c.boost ? 90 : 0) + i * 5; e.o.frequency.setTargetAtTime(r, s, .04); e.o2.frequency.setTargetAtTime(r * .502, s, .04); e.f.frequency.setTargetAtTime(420 + c.speed * 95 + (c.gas ? 500 : 0), s, .05); e.g.gain.setTargetAtTime((c.gas ? .075 : .045) * (c.vol || 1), s, .06); e.ng.gain.setTargetAtTime(Math.min(.09, Math.max(0, c.skid - 1.3) * .035), s, .04); });
  }
  const fx = {
    luce: () => tone(440, .22, .25), via: () => tone(880, .6, .3), turbo: () => { hiss(.7, .32, 500, 4200, 1.4); tone(160, .5, .12, 'sawtooth', 620); },
    muro: f => { hiss(.16, Math.min(.5, .08 * f), 700, 180, .7, 'lowpass'); tone(110, .12, .14, 'triangle', 50); }, botta: f => { hiss(.1, Math.min(.4, .09 * f), 1800, 500, 1); tone(180, .08, .1, 'square', 70); },
    box: () => { for (let i = 0; i < 4; i++) hiss(.2, .16, 2600, 3400, 9, 'bandpass', .25 + i * .28); tone(520, .12, .12, 'triangle'); }, riparte: () => { tone(700, .1, .16); tone(1050, .16, .16, 'square', 1050, .1); },
    giro: () => { tone(988, .07, .1); tone(1319, .12, .1, 'square', 1319, .07); }, ultimo: () => [0, .14, .28].forEach(a => tone(1175, .1, .16, 'square', 1175, a)), secco: () => tone(200, .7, .22, 'sawtooth', 50), fuoco: () => { hiss(.9, .42, 300, 2200, .6); [0, .18, .36].forEach(a => tone(1400, .09, .14, 'square', 900, a)); }, scoppio: () => { hiss(1.3, .8, 1600, 60, .5, 'lowpass'); tone(150, .7, .45, 'triangle', 28); }, spento: () => hiss(.5, .2, 5200, 2600, .8), cacciato: () => { hiss(.14, .4, 1500, 300, .8); [520, 390, 260].forEach((f, i) => tone(f, .09, .16, 'square', f, i * .08)); }, soccorso: () => { tone(440, .1, .13); tone(660, .14, .13, 'square', 660, .1); }, crepitio: () => { hiss(.05, .16, 1800, 700, 2); hiss(.04, .12, 3200, 1500, 3, 'bandpass', .11); }, 
    arrivo: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, .18, .17, 'square', f, i * .12)), folla: () => hiss(2.4, .16, 900, 1300, .6), soldi: () => { tone(1200, .06, .13); tone(1700, .12, .13, 'square', 1700, .06); }, no: () => tone(150, .18, .16), click: () => tone(620, .05, .1)
  };
  return { init, engines, play: (n, v) => ac && fx[n] && fx[n](v), toggle() { mute = !mute; if (out) out.gain.value = mute ? 0 : .5; return !mute; } };
})();
