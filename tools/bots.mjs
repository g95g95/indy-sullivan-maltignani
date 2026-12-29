// Riempie una stanza di piloti automatici, ognuno con la sua connessione e la sua simulazione, come browser veri.
// node tools/bots.mjs --code ABCD [--count 3] [--url ws://127.0.0.1:8798/rooms] [--lag ms]
// Senza --code il primo bot apre la stanza, scrive il codice e da' il via quando ci sono tutti (--count compresi).
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import WebSocket from "ws";
const require = createRequire(import.meta.url);
for (const f of ["sim", "net/protocol", "net/remote"]) require("../game/" + f + ".js");
const { Sim, NET: { wire } } = globalThis, map = JSON.parse(readFileSync(new URL("../map/map.json", import.meta.url), "utf8")), layouts = ["casa", "gelso", "cancello", "gelso"];
const { values: a } = parseArgs({ options: Object.fromEntries(["code", "count", "url", "lag"].map((k) => [k, { type: "string" }])) });
const url = a.url || "ws://127.0.0.1:8798/rooms", lag = Number(a.lag || 0), count = Number(a.count || 3), names = ["Travertina", "Ghiaia", "Cedro", "Gelso", "Jeep"];
let code = wire.cleanCode(a.code);
const later = (fn) => (lag ? setTimeout(fn, lag) : fn());

function bot(k) {
  return new Promise((ready, fail) => {
    const ws = new WebSocket(url, { perMessageDeflate: false }), send = (m) => later(() => ws.readyState === 1 && ws.send(m)), json = (m) => send(JSON.stringify(m));
    let you = null, said = "", room = null, race = null, round = 0, offset = 0, rtt = Infinity, ack = 0, told = false, n = 0;
    const clock = () => send(wire.encodeClock(performance.now()));
    ws.on("error", fail);
    ws.on("close", () => { console.log(names[k], "scollegato"); clearInterval(loop); clearInterval(sync); });
    ws.on("open", () => { for (let i = 0; i < 6; i++) setTimeout(clock, i * 80); const me = { v: wire.VERSION, name: names[k], car: k }; json(code ? { t: "join", code, ...me } : { t: "create", ...me }); });
    ws.on("message", (data, binary) => later(() => {
      if (binary) { const m = wire.decode(data); if (m?.type === wire.CLOCK) { const t = performance.now(), r = t - m.client; if (r <= (rtt += 1)) { rtt = r; offset = m.server + r / 2 - t; } } else if (m?.type === wire.SNAP) { ack = m.seq; race?.receive(m.cars); } return; }
      const m = JSON.parse(data.toString());
      if (m.t === "error") return m.code === "not-enough" ? undefined : fail(Error("server: " + m.code));
      if (m.t === "joined") { you = m.you; code = m.code; return ready(code); }
      const news = m.phase + ": " + m.players.map((p) => p.name + (p.finish ? " " + p.finish.toFixed(2) : "")).join(", "); if (k === 0 && news !== said) console.log(new Date().toLocaleTimeString("it-IT"), (said = news));
      room = m; const me = m.players.find((p) => p.id === you);
      if (m.phase === "loading" && me.racing && round !== m.round) {
        round = m.round; told = false; const ps = m.grid.map((id) => m.players.find((p) => p.id === id));
        race = new Sim.Race(map, { layout: layouts[m.settings.track], laps: m.settings.laps, rules: m.settings.rules, seed: round * 9 + k, count: 0, net: true, drivers: ps.map((p) => ({ i: p.car, id: p.id, name: p.name, skill: 0.55 + k * 0.08, human: false, kit: { turbo: m.settings.rules.turbo }, remote: p.id !== you })) });
        json({ t: "loaded" });
      }
      if (race) for (const c of race.cars.filter((q) => q.remote)) { const p = m.players.find((q) => q.id === c.id); if (!p || (!p.racing && p.finish == null)) race.drop(c); else if (p.finish != null) race.finish(c, p.finish); }
      if (m.phase === "lobby" || m.phase === "results") { race = null; if (!a.code && k === 0 && m.host === you && m.players.length >= count) setTimeout(() => json({ t: "start" }), 3000); }
    }));
    const sync = setInterval(clock, 2000), loop = setInterval(() => {
      if (!race || room.phase !== "race") return; const wait = performance.now() + offset - room.go;
      while (race.t + Sim.DT <= wait / 1000) race.step();
      if (n++ % 2 === 0) send(wire.encodeState({ ...wire.stateOf(race.me), t: wait < 0 ? wait : race.t * 1000 }, ack));
      if (race.me.done && !told) { told = true; json({ t: "finish", time: race.me.time, best: race.me.best || null }); }
    }, 16);
  });
}
for (let k = 0; k < count; k++) await bot(a.code ? names.length - 1 - k : k).then((c) => k || console.log("Stanza", c), (e) => { console.error("Non entra:", e.message); process.exit(1); });
