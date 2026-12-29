/* INDY SULLIVAN 500 - gare in rete: ingresso, stanza, passaggio alla gara, ordine d'arrivo, albo d'oro.
   Ogni schermata si ricava dall'ultimo messaggio "room": un messaggio ripetuto o perso non fa danni.
   g sono i ganci di game.js. La connessione e' in client.js, il protocollo in docs/MULTIGIOCATORE.md. */
window.Lobby = g => {
  'use strict';
  const { $, esc, on, COL, RACES, store } = g, W = NET.wire, NOMI = ['Rosso', 'Giallo', 'Blu', 'Verde', 'Bianco'];
  let link = null, room = null, view = null, run = null, built = null, attached = false, lost = false, notice = '', roster = [], shown = '', serial = 0, timer = 0, patience = 0, wait = 0, copied = '', setup = false, mineRules = false;   // setup: chi ospita sta sulle impostazioni; mineRules: la stanza appena aperta prende quelle del menu
  const ERR = { version: 'Il server usa un\'altra versione del gioco. Ricarica la pagina.', 'no-room': 'Stanza non trovata. Controlla il codice.', full: `La stanza è piena: ${W.MAX} piloti.`, busy: 'Il server ha troppe stanze aperte. Riprova tra poco.', 'not-enough': `Servono almeno ${W.MIN} piloti connessi.`, closed: 'La connessione con la stanza si è chiusa.', silent: 'Il server non risponde. Controlla la rete e riprova.', build: 'Le immagini non si sono caricate: hai lasciato questa gara.' };
  const player = id => room && room.players.find(p => p.id === id), me = () => link && player(link.you), hosting = () => room.host === link.you, connected = () => room.players.filter(p => p.connected).length, busy = () => room.phase === 'loading' || room.phase === 'race', hostName = () => esc((player(room.host) || { name: 'chi ospita' }).name);

  /* riscrive la schermata solo se e' cambiata, e lascia il fuoco e lo scorrimento dov'erano */
  function paint(name, html, bind) {
    if (view === name && html === shown && !$('ui').hidden) return; const same = view === name && !$('ui').hidden, f = same && document.activeElement && document.activeElement.id, top = same ? $('ui').scrollTop : 0;
    view = name; shown = html; g.ui(html, 'rete'); bind(); $('ui').scrollTop = top; if (f && $(f)) $(f).focus();
  }

  /* ---- ingresso ---- */
  function open(code = '', error = '') {
    view = null; paint('panel', `<h2>Gara in rete</h2><p>Da ${W.MIN} a ${W.MAX} piloti, ognuno dal suo schermo. Crea una stanza e manda il link, oppure entra con un codice. Auto tutte uguali, niente computer.</p>
      <div class="row"><label for="mpName">Il tuo nome</label><input id="mpName" type="text" maxlength="16" autocomplete="nickname" spellcheck="false" enterkeyhint="done"><button class="go" id="mpCreate">Crea stanza</button></div>
      <div class="row"><label for="mpCode">Codice</label><input id="mpCode" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="ABCD"><button class="go alt" id="mpJoin">Entra</button></div>
      <p id="mpError" role="alert"></p><div class="row" style="margin:0"><button class="opt" id="mpHall">Albo d'oro</button><button class="opt" id="mpBack">Indietro</button></div>`, () => {
      const n = $('mpName'), c = $('mpCode'); n.value = store.nome || ''; c.value = W.cleanCode(code); $('mpError').textContent = error;
      c.oninput = () => { c.value = W.cleanCode((/stanza=([a-z0-9]+)/i.exec(c.value) || [])[1] || c.value); };   // va bene anche il link intero
      n.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); connect(!c.value); } }; c.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); connect(false); } };
      on('mpCreate', () => connect(true)); on('mpJoin', () => connect(false)); on('mpHall', hall); on('mpBack', leave); (n.value && code ? $('mpJoin') : n).focus();
    });
  }
  function connect(create) {
    if (link) return; const name = W.cleanName($('mpName').value), code = W.cleanCode($('mpCode').value), no = (t, f) => { $('mpError').textContent = t; $(f).focus(); };
    if (!name) return no('Scrivi il tuo nome.', 'mpName'); if (!create && code.length !== W.CODE) return no(`Il codice ha ${W.CODE} caratteri.`, 'mpCode');
    store.nome = name; g.save(); mineRules = create && Sim.changed(g.cfg.rules).length > 0; const id = ++serial, live = f => a => { if (id === serial) f(a); }, car = store.auto || 0; $('mpCreate').disabled = $('mpJoin').disabled = true; $('mpError').textContent = 'Connessione…';
    link = NET.connect({ create: create ? { name, car } : undefined, join: create ? undefined : { code, name, car }, onRoom: live(onRoom), onError: live(onError), onStatus: live(onStatus) });
    patience = setTimeout(() => id === serial && !room && drop(ERR.silent), 12000);
    timer = setInterval(() => { if (link && (document.hidden || !g.racing())) { g.advance(); link.pump(); } }, 50);   // in gara ci pensa il ciclo del gioco, che pero' si ferma nelle schede nascoste
  }
  function disconnect() { serial++; clearTimeout(patience); clearTimeout(wait); clearInterval(timer); const old = link; link = room = run = built = null; roster = []; wait = 0; lost = attached = setup = false; notice = copied = ''; if (old) { old.detach(); old.leave(); } }
  function drop(message) { const code = room ? room.code : view === 'panel' ? $('mpCode').value : ''; disconnect(); g.stop(); open(code, message); }
  function leave() { disconnect(); view = null; g.stop(); g.title(); }

  const onError = code => { if (code !== 'not-enough' || !room) return drop(ERR[code] || 'Errore di connessione: ' + code + '.'); notice = ERR[code]; update(); };
  const onStatus = s => { if (s === 'closed') return drop(ERR[room ? 'closed' : 'silent']); lost = s === 'lost'; g.lost(lost); if (room) update(); };
  function onRoom(next) { const before = room; room = next; clearTimeout(patience); if (!before || before.phase !== next.phase) notice = ''; if (mineRules) { mineRules = false; if (hosting()) regola(g.cfg.rules); } const mine = me(); if (mine && store.auto !== mine.car) { store.auto = mine.car; g.save(); } track(); repeat(); update(); }
  /* quello che si e' mandato mentre la linea era caduta non e' arrivato: si ripete finche' la stanza non lo mostra */
  function repeat() { const m = me(); if (!m || !m.racing || m.finish != null || built !== room.round || !busy()) return; const own = roster.find(r => r.id === link.you); if (own && own.out) link.send({ t: 'retire' }); else if (run && run.me.done) crossed(); else if (run && !m.loaded) link.send({ t: 'loaded' }); }

  /* chi corre in questa gara: chi e' arrivato, chi non c'e' piu' */
  function track() {
    if (room.phase === 'lobby') return;
    if (roster.round !== room.round) { roster = room.grid.map(player).filter(Boolean).map(({ id, name, car }) => ({ id, name, car, finish: null, best: null, out: false })); roster.round = room.round; }
    for (const r of roster) { if (r.out) continue; const p = player(r.id); if (p && (p.racing || p.finish != null)) { if (r.finish == null && p.finish != null) { r.finish = p.finish; r.best = p.best; } } else if (r.finish == null) r.out = true; }
    apply();
  }
  function apply() { if (run && built === room.round) for (const r of roster) { const c = run.cars.find(q => q.remote && q.id === r.id); if (!c) continue; if (r.out) run.drop(c); else if (r.finish != null) run.finish(c, r.finish); } }

  /* mette sullo schermo quello che la stanza sta facendo */
  function update() {
    const m = me(); if (!m) return;
    if (room.phase === 'lobby') { if (view !== 'lobby') rest(); return lobby(); }
    if (room.phase === 'results') {
      if (view === 'race' && run && run.me.done && !wait) { wait = setTimeout(() => { wait = 0; if (room && room.phase === 'results') { g.halt(); results(); } }, 2600); return; }   // gli ultimi metri dopo la bandiera
      if (wait) return; g.halt(); return results();
    }
    clearTimeout(wait); wait = 0;
    if (built !== room.round) { if (m.racing && m.finish == null && room.grid.includes(link.you)) return void enter(); if (view !== 'lobby') rest(); return lobby(); }
    if (view === 'lobby') return lobby(); if (!m.racing && m.finish == null) { rest(); return lobby(); }
    if (room.phase === 'loading') { const q = room.players.filter(p => p.racing && p.connected); if (run) g.waiting(`ATTENDO ${q.filter(p => p.loaded).length}/${q.length}`); }
    else if (run && !attached) { attached = true; link.attach(run, room.go); g.begin(room.go); }
  }
  function rest() { if (attached) link.detach(); attached = false; run = null; view = null; g.stop(); }
  async function enter() {
    const round = built = room.round, mine = link, stale = () => link !== mine || built !== round; if (attached) link.detach(); attached = false; run = null; view = 'race'; let next = null;
    try { next = await g.prepare(link, room.settings, room.grid.map(player).filter(Boolean), stale); } catch (e) { console.error(e); if (stale()) return; mine.send({ t: 'retire' }); rest(); notice = ERR.build; return lobby(); }
    if (!next || stale()) return; run = next; apply(); link.send({ t: 'loaded' }); update();
  }
  function crossed() { link.send({ t: 'finish', time: run.me.time, best: run.me.best || null }); }
  function retire() { if (!link || !room) return; link.send({ t: 'retire' }); const own = roster.find(r => r.id === link.you); if (own) own.out = true; rest(); lobby(); }

  /* ---- stanza ---- */
  function regola(d) { link.send({ t: 'settings', rules: d }); room.settings.rules = { ...room.settings.rules, ...d }; }   // si vede subito, il server poi conferma
  const net = () => lost ? '<p role="status">Connessione persa, riprovo…</p>' : '';
  function lobby() {
    const host = hosting(), m = me(), locked = busy(), s = room.settings, short = connected() < W.MIN, edit = host && !locked; if (setup && edit) return paint('lobby', net() + g.rules.html(s.rules, 'Valgono per tutti i piloti della stanza. Il giro più veloce entra nell\'albo d\'oro solo se è tutto normale.'), () => g.rules.bind(s.rules, d => { regola(d); lobby(); }, () => { setup = false; lobby(); })); setup = false;
    const pick = (key, list) => edit ? list.map(([v, n]) => `<button class="opt" id="mp_${key}${v}" aria-pressed="${s[key] === v}">${n}</button>`).join('') : `<b>${list.find(([v]) => v === s[key])[1]}</b>`;
    paint('lobby', `<div class="row"><h2 style="margin:0">Stanza ${esc(room.code)}</h2><button class="opt" id="mpShare">Copia invito</button></div>${copied}${net()}
      <table>${room.players.map(p => `<tr class="${p.id === link.you ? 'me' : ''}" style="--c:${COL[p.car]}"><td><i></i></td><td>${esc(p.name)}${p.id === room.host ? ' (ospita)' : ''}</td><td class="stato">${!p.connected ? 'si riconnette…' : locked && p.racing ? 'in gara' : 'pronto'}</td></tr>`).join('')}</table>
      <div class="row"><span>La tua auto</span>${COL.map((c, i) => `<button class="opt tinta" id="mpCar${i}" style="--c:${c}" aria-label="${NOMI[i]}" title="${NOMI[i]}" aria-pressed="${m.car === i}" ${locked || room.players.some(p => p.id !== link.you && p.car === i) ? 'disabled' : ''}></button>`).join('')}</div>
      <div class="row"><span>Pista</span>${pick('track', RACES.map((r, i) => [i, r.n + (r.w === 'notte' ? ' (notte)' : '')]))}</div><div class="row"><span>Durata</span>${pick('laps', W.LAPS.map(n => [n, n + ' giri']))}</div><div class="row regole"><span>Regole</span>${edit ? '<button class="opt" id="mpRules">Cambia</button>' : ''}<b>${g.rules.text(s.rules)}</b></div>
      <p role="status">${notice || (locked ? 'Gara in corso: entri alla prossima.' : !host ? 'Decide ' + hostName() + '. Si parte quando vuole.' : short ? 'Manda il codice o il link: serve almeno un altro pilota.' : '')}</p>
      <div class="row" style="margin:0">${edit ? `<button class="go" id="mpStart" ${short || lost ? 'disabled' : ''}>In griglia</button>` : ''}<button class="opt" id="mpLeave">Esci dalla stanza</button></div>`, () => {
      on('mpShare', share); on('mpLeave', leave); if ($('mpStart')) on('mpStart', () => link.send({ t: 'start' })); COL.forEach((c, i) => on('mpCar' + i, () => link.send({ t: 'me', car: i })));
      if (edit) { on('mpRules', () => { setup = true; lobby(); }); RACES.forEach((r, i) => on('mp_track' + i, () => link.send({ t: 'settings', track: i }))); W.LAPS.forEach(n => on('mp_laps' + n, () => link.send({ t: 'settings', laps: n }))); }
    });
  }
  async function share() {
    const u = new URL(location.href); u.search = '?stanza=' + room.code; u.hash = ''; const href = u.href;
    if (navigator.share && matchMedia('(pointer:coarse)').matches) try { return await navigator.share({ title: 'Indy Sullivan 500', url: href }); } catch (e) { if (e.name === 'AbortError') return; }
    let ok = false; try { await navigator.clipboard.writeText(href); ok = true; } catch (e) { } if (view !== 'lobby') return; copied = ok ? '<p role="status">Link copiato.</p>' : `<p role="status">Copia questo link:</p><p><input id="mpLink" type="text" readonly value="${esc(href)}" aria-label="Link di invito"></p>`; lobby(); if (!ok) $('mpLink').select();
  }

  /* ---- ordine d'arrivo ---- */
  function results() {
    const place = r => { const c = run && run.cars.find(q => q.id === r.id); return c ? c.pos : 9; }, o = roster.slice().sort((a, b) => (a.finish == null ? Infinity : a.finish) - (b.finish == null ? Infinity : b.finish) || a.out - b.out || place(a) - place(b)), own = o.findIndex(r => r.id === link.you), best = Math.min(...o.map(r => r.best || Infinity)), host = hosting(), short = connected() < W.MIN;
    paint('results', `<h2>${own === 0 && o[0].finish != null ? 'Vittoria!' : 'Ordine d\'arrivo'}</h2>${net()}<table><tr><th></th><th>Pilota</th><th>Giro migliore</th><th>Tempo</th></tr>${o.map((r, i) => `<tr class="${r.id === link.you ? 'me' : ''}" style="--c:${COL[r.car]}"><td>${i + 1}</td><td><i></i>${esc(r.name)}</td><td>${r.best ? r.best.toFixed(2) + (r.best === best ? ' ★' : '') : '-'}</td><td>${r.finish != null ? r.finish.toFixed(2) : r.out ? 'ritirato' : 'non arrivato'}</td></tr>`).join('')}</table>
      <p role="status">${notice || (host ? short ? ERR['not-enough'] : '' : 'In attesa di ' + hostName() + '…')}</p><div class="row" style="margin:0">${host ? `<button class="go" id="mpStart" ${short || lost ? 'disabled' : ''}>Rivincita</button><button class="opt" id="mpRoom">Torna alla stanza</button>` : ''}<button class="opt" id="mpLeave">Esci</button></div>`, () => { on('mpLeave', leave); if (host) { on('mpStart', () => link.send({ t: 'start' })); on('mpRoom', () => link.send({ t: 'lobby' })); } });
  }

  /* ---- albo d'oro, dal database del server ---- */
  async function hall() {
    const code = $('mpCode').value, back = () => open(code); let d = null; try { const r = await fetch(new URL('records', document.baseURI), { cache: 'no-store' }); if (r.ok) d = await r.json(); } catch (e) { } if (view !== 'panel' || link) return;
    const day = q => new Date(q).toLocaleDateString('it-IT'), tab = (rows, f) => rows.length ? `<table>${rows.map((r, i) => `<tr><td>${i + 1}</td>${f(r)}</tr>`).join('')}</table>` : '<p>Ancora nessuno.</p>';
    paint('hall', `<h2>Albo d'oro</h2>${!d ? '<p>L\'archivio non risponde.</p>' : `<p><b>Più vittorie</b></p>${tab(d.vittorie, r => `<td>${esc(r.nome)}</td><td>${r.vittorie} su ${r.gare}</td>`)}${['casa', 'gelso', 'cancello'].map(l => `<p><b>Giro più veloce (impostazioni normali): ${RACES.find(r => r.l === l).n}</b></p>${tab(d.giri[l] || [], r => `<td>${esc(r.nome)}</td><td>${r.giro.toFixed(2)} s</td>`)}`).join('')}<p><b>Ultime gare</b></p>${tab(d.ultime, r => `<td>${esc(r.nome)}</td><td>${(RACES[r.prova] || RACES[0]).n}, ${r.giri} giri, ${r.speciale ? 'impostazioni speciali, ' : ''}${day(r.quando)}</td>`)}`}<button class="go" id="ok">Indietro</button>`, () => on('ok', back));
  }

  /* il tasto compare solo dove risponde un server di stanze: su GitHub Pages non c'e' */
  NET.available().then(yes => { if (!yes) return; g.online(); const code = W.cleanCode(new URLSearchParams(location.search).get('stanza')); if (code && g.idle()) open(code); });
  return { open, crossed, retire, get link() { return link; }, get room() { return room; }, get view() { return view; } };
};
