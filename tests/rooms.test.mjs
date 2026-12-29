// node tests/rooms.test.mjs - room server and archive over real sockets, and the files of serve.mjs. From Ascoli GP.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, get, request } from "node:http";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import WebSocket from "ws";
import { attachRooms } from "../server/rooms.mjs";
import { openArchive } from "../server/db.mjs";
import { DatabaseSync } from "node:sqlite";
const { Sim } = globalThis; // loaded by the server

const wire = globalThis.NET.wire;
const started = performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opened = [];

async function connect(url) {
  const ws = new WebSocket(url, { perMessageDeflate: false });
  const c = { ws, inbox: [], waiting: new Set() };
  ws.on("message", (data, binary) => {
    c.inbox.push(binary ? { ...wire.decode(data), at: performance.now() } : JSON.parse(data.toString()));
    for (const check of [...c.waiting]) check();
  });
  c.closed = new Promise((r) => ws.on("close", (code) => r(code)));
  c.wait = (match, label = "message") => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("no " + label + ": " + JSON.stringify(c.inbox.slice(-2)))), 3000);
    function check() {
      const i = c.inbox.findIndex(match);
      if (i < 0) return;
      clearTimeout(timer);
      c.waiting.delete(check);
      const [found] = c.inbox.splice(i, 1);
      // Older rooms are stale by definition.
      if (found.t === "room") c.inbox = c.inbox.filter((m, j) => j >= i || m.t !== "room");
      resolve(found);
    }
    c.waiting.add(check);
    check();
  });
  c.room = async (match = () => true, label = "room") => (c.last = await c.wait((m) => m.t === "room" && match(m), label));
  c.error = async (code) => c.wait((m) => m.t === "error" && m.code === code, "error " + code);
  c.send = (m) => ws.send(typeof m === "string" || m instanceof ArrayBuffer ? m : JSON.stringify(m));
  // A round trip through the server: everything sent before has been handled.
  c.sync = async () => {
    const mark = Math.random();
    c.send(wire.encodeClock(mark));
    return c.wait((m) => m.type === wire.CLOCK && m.client === mark, "clock");
  };
  await new Promise((r, reject) => ws.once("open", r).once("error", reject));
  opened.push(c);
  return c;
}

const server = createServer((req, res) => res.end());
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = "ws://127.0.0.1:" + server.address().port + "/rooms";
const saved = [];
const hub = attachRooms(server, { loadTimeout: 500, goDelay: 100, grace: 500, finishTimeout: 400 }, (r) => saved.push(r));

async function enter(message, c) {
  c ??= await connect(url);
  c.send({ v: wire.VERSION, ...message });
  const joined = await c.wait((m) => m.t === "joined", "joined");
  Object.assign(c, { id: joined.you, token: joined.token, code: joined.code });
  return c;
}
const create = (extra = {}) => enter({ t: "create", name: "Host", car: 3, ...extra });
const joinRoom = (code, extra = {}) => enter({ t: "join", code, name: "", car: 3, ...extra });
const player = (room, id) => room.players.find((p) => p.id === id);
const car = (t, prog, lap = 1) => ({ t, prog, x: 1.5, y: 2, a: 0.1, vx: 20, vy: 1, w: 0, lap, fuel: 50, tyre: 50, dmg: 0,
  turbos: 8, boost: 0, fire: 0, ko: 0, pit: -1, steer: 0, gas: 1, brake: 0, done: 0, kicked: 0 });

async function lobby() {
  const host = await create();
  assert.match(host.code, new RegExp("^[" + wire.alphabet + "]{" + wire.CODE + "}$"));
  let room = await host.room();
  assert.equal(room.phase, "lobby");
  assert.deepEqual([room.host, room.grid, room.go, room.players[0].car, room.players[0].name], [0, [], null, 3, "Host"]);

  host.send({ t: "start" });
  await host.error("not-enough");
  const stranger = await connect(url);
  stranger.send({ t: "create", v: 99 });
  await stranger.error("version");
  for (let i = 0; i < 10; i++) stranger.send({ t: "join", v: wire.VERSION, code: "ZZZZ" });
  await stranger.error("no-room");
  assert.equal(await stranger.closed, 1008, "code guessing is cut off");

  const all = [host];
  for (let i = 1; i < 5; i++) all.push(await joinRoom(host.code.toLowerCase()));
  room = await host.room((r) => r.players.length === 5);
  assert.equal(new Set(room.players.map((p) => p.car)).size, 5);
  assert.equal(player(room, 1).car, 0, "the first free car");
  assert.equal(player(room, 1).name, "Pilota 2");
  const extra = await connect(url);
  extra.send({ t: "join", v: wire.VERSION, code: host.code });
  await extra.error("full");

  all[1].send({ t: "me", car: 3, name: " <Ada>  L " });
  room = await host.room((r) => player(r, 1).name === "Ada L");
  assert.equal(player(room, 1).car, 0, "a car in use is ignored");

  all[1].send({ t: "settings", laps: 15 });
  all[1].send({ t: "start" });
  await all[1].sync();
  host.send({ t: "settings", laps: 7, track: 2 });
  room = await host.room((r) => r.settings.track === 2);
  assert.deepEqual(room.settings, { laps: 5, track: 2, rules: Sim.rulesOf() });
  all[1].send({ t: "settings", rules: { velocita: 160 } }); // only the host decides
  await all[1].sync();
  host.send({ t: "settings", rules: { velocita: 130, fuoco: 0, guida: 111, danni: "0", boh: 1, __proto__: 5 } });
  for (const rules of [null, 7, "x", []]) host.send({ t: "settings", rules });
  room = await host.room((r) => r.settings.rules.velocita === 130);
  assert.deepEqual(room.settings.rules, { ...Sim.rulesOf(), velocita: 130, fuoco: 0 });
  assert.equal(room.phase, "lobby");

  const clock = await host.sync();
  assert(clock.server > 0 && clock.server <= performance.now());
  return all;
}

// Every client sends its state at 30 Hz for a while and acknowledges what it receives, except `deaf`.
async function drive(all, go, seconds, deaf) {
  const acks = all.map(() => 0);
  const got = all.map(() => []);
  const collect = () => all.forEach((c, i) => {
    c.inbox = c.inbox.filter((m) => {
      if (m.type !== wire.SNAP) return true;
      got[i].push(m);
      if (c !== deaf) acks[i] = m.seq;
      return false;
    });
  });
  const listeners = all.map((c) => {
    c.ws.on("message", collect);
    return collect;
  });
  const begin = performance.now();
  let next = begin;
  while (performance.now() - begin < seconds * 1000) {
    const t = performance.now() - go;
    all.forEach((c, i) => c.send(wire.encodeState(car(t, i * 10), acks[i])));
    next += 1000 / 30;
    await sleep(Math.max(0, next - performance.now()));
  }
  await all[0].sync();
  all.forEach((c, i) => c.ws.off("message", listeners[i]));
  return got;
}

async function race(all) {
  const [host] = all;
  host.send({ t: "start" });
  let room = await host.room((r) => r.phase === "loading");
  assert.equal(room.round, 1);
  assert.deepEqual([...room.grid].sort((a, b) => a - b), all.map((c) => c.id));
  assert(room.players.every((p) => p.racing && !p.loaded));
  for (const c of all) c.send({ t: "loaded" });
  room = await host.room((r) => r.phase === "race");
  const remaining = room.go - (await host.sync()).server;
  assert(remaining > 0 && remaining <= 100);
  await sleep(remaining);

  const deaf = all[4];
  const got = await drive(all, room.go, 1.2, deaf);
  const gaps = got[0].slice(1).map((m, i) => m.at - got[0][i].at);
  assert(got[0].length >= 28 && got[0].length <= 40, "cadence " + got[0].length);
  assert(gaps.reduce((a, b) => a + b) / gaps.length < 45);
  const seen = new Map(got[0].flatMap((m) => m.cars));
  assert.equal(seen.size, 5, "every car is relayed");
  assert.equal(seen.get(all[4].id).prog, 40);
  assert.equal(seen.get(all[4].id).x, 1.5);
  assert(got[0].every((m, i) => !i || wire.ahead(m.seq, got[0][i - 1].seq) === 1));
  const thinned = got[4].length;
  assert(thinned < got[0].length * 0.75 && thinned > got[0].length * 0.25, "thinned " + thinned);

  // An older entry time never replaces a newer one.
  all[1].send(wire.encodeState(car(100000, 777), 0));
  all[1].send(wire.encodeState(car(5, 1), 0));
  const fresh = await host.wait((m) => m.type === wire.SNAP && m.cars.some(([id]) => id === all[1].id));
  assert.equal(fresh.cars.find(([id]) => id === all[1].id)[1].prog, 777);

  // Drop and resume with the token.
  all[4].ws.terminate();
  await host.room((r) => !player(r, all[4].id).connected);
  const back = await joinRoom(host.code, { token: all[4].token });
  assert.equal(back.id, all[4].id);
  room = await back.room();
  assert(player(room, back.id).connected && player(room, back.id).racing);
  all[4] = back;

  // The host role moves at once.
  all[0].ws.close();
  room = await all[1].room((r) => r.host !== all[0].id);
  assert.equal(room.host, all[1].id);
  // ... and its grace expires during the race.
  room = await all[1].room((r) => r.players.length === 4, "grace expiry");
  assert(!room.grid.includes(all[0].id));

  const elapsed = () => (performance.now() - room.go) / 1000;
  all[1].send(wire.encodeState(car(200000, 900), 0));
  all[1].send({ t: "finish", time: 0.001, best: -4 });
  room = await all[1].room((r) => player(r, all[1].id).finish !== null);
  assert(Math.abs(player(room, all[1].id).finish - elapsed()) < 0.3, "impossible time replaced");
  assert.equal(player(room, all[1].id).best, null);
  all[1].send({ t: "finish", time: 999, best: 1 });
  all[2].send({ t: "finish", time: elapsed() + 9, best: 61.5 });
  room = await all[1].room((r) => player(r, all[2].id).finish !== null);
  assert(player(room, all[2].id).finish > elapsed() + 8, "penalties are kept");
  assert(player(room, all[1].id).finish < 100, "one finish per race");
  assert.equal(player(room, all[2].id).best, 61.5);
  all[3].send({ t: "retire" });
  await all[1].room((r) => !player(r, all[3].id).racing);
  // The rest never finish: the timeout after the first one ends the race.
  room = await all[1].room((r) => r.phase === "results", "finish timeout");
  assert.equal(saved.length, 1, "one race, one record");
  assert.deepEqual([saved[0].code, saved[0].round, saved[0].track, saved[0].laps, saved[0].drivers.length], [room.code, 1, 2, 5, 5]);
  const row = (c) => saved[0].drivers.find((d) => d.car === c);
  assert(row(3).out && row(3).name === "Host", "who left the room is in the records");
  assert.deepEqual(saved[0].drivers.map((d) => d.out).sort(), [false, false, false, true, true]);
  assert.equal(hub.ticking && (await sleep(60), hub.ticking), false, "no ticks without a race");

  all[1].send({ t: "lobby" });
  room = await all[1].room((r) => r.phase === "lobby");
  assert(room.grid.length === 0 && room.go === null && room.players.every((p) => p.finish === null));
  for (const c of all.slice(1)) c.send({ t: "leave" });
  await all[1].sync();
  await all[4].sync();
  assert.equal(hub.rooms.size, 0, "an empty room closes");
}

async function lateJoiner() {
  const a = await create(), b = await joinRoom(a.code);
  a.send({ t: "start" });
  await a.room((r) => r.phase === "loading");
  const late = await joinRoom(a.code);
  let room = await late.room();
  assert.equal(player(room, late.id).racing, false);
  a.send({ t: "loaded" });
  // b never loads: the timeout starts the race anyway.
  room = await a.room((r) => r.phase === "race", "load timeout");
  assert(!player(room, b.id).loaded && !player(room, late.id).racing);
  // Everybody retires and nobody has finished: back to the lobby.
  a.send({ t: "retire" });
  b.send({ t: "retire" });
  await a.room((r) => r.phase === "lobby");
  for (const c of [a, b, late]) c.ws.close();
}

// The line is crossed while the connection is down: the time of the crossing counts, not that of the return.
async function offlineFinish() {
  const a = await create(), b = await joinRoom(a.code);
  a.send({ t: "start" });
  for (const c of [a, b]) c.send({ t: "loaded" });
  let room = await b.room((r) => r.phase === "race");
  await sleep(300);
  b.send(wire.encodeState(car(200, 10), 0));
  await b.sync();
  const time = (performance.now() - room.go) / 1000;
  b.ws.terminate();
  // The token again, from two tabs: the older one is told not to come back.
  const back = await b2(a, b), twin = await b2(a, b);
  assert.equal(await back.closed, wire.REPLACED);
  await sleep(1700);
  twin.send(wire.encodeState(car(1500, 2000, 5), 0));
  twin.send({ t: "finish", time, best: null });
  room = await a.room((r) => player(r, b.id)?.finish > 0);
  assert.equal(player(room, b.id).finish, time);
  // Without a single state on track there is nothing to go by but the clock.
  a.send({ t: "finish", time: 0.1, best: null });
  room = await a.room((r) => r.phase === "results");
  assert(player(room, a.id).finish > 1.7);
  for (const c of [a, twin]) c.ws.close();
}
const b2 = (a, b) => joinRoom(a.code, { token: b.token });

async function abuse() {
  const a = await create();
  for (const junk of ["{", "null", "[1]", '{"t":"nope"}', '{"t":"toString"}', new ArrayBuffer(5),
    wire.encodeClock(1, 2), '{"t":"settings","laps":"5"}', '{"t":"me","name":{"toString":1}}', '{"t":"me","car":99}'])
    a.send(junk);
  await a.sync();
  assert.equal(a.ws.readyState, 1, "isolated bad input is ignored");
  a.send("x".repeat(2000));
  assert.equal(await a.closed, 1009);
  const b = await connect(url);
  for (let i = 0; i < 600; i++) b.send(wire.encodeClock(i));
  assert.equal(await b.closed, 1008, "flooding");
  const other = new WebSocket(url + "x");
  await new Promise((r) => other.on("error", r));
}

async function fetchRaw(address, headers = {}, method = "GET") {
  return new Promise((resolve, reject) => {
    const done = (res) => {
      const chunks = [];
      res.on("data", (d) => chunks.push(d));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    };
    (method === "GET" ? get : request)(address, { headers, method }, done).on("error", reject).end();
  });
}

// serve.mjs runs as the service runs it.
async function serve(script, env) {
  const child = spawn(process.execPath, ["--preserve-symlinks", "--preserve-symlinks-main", script],
    { env: { ...process.env, PORT: "0", INDY_DB: ":memory:", ...env }, stdio: ["ignore", "pipe", "inherit"] });
  let output = "";
  const address = await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => {
      output += d;
      const found = output.match(/http:\S+\//);
      if (found) resolve(found[0]);
    });
    child.on("exit", () => reject(Error("server stopped: " + output)));
  });
  return { address, output: () => output, stop: () => new Promise((r) => (child.on("exit", r), child.kill())) };
}

async function files() {
  const live = await serve(fileURLToPath(new URL("../scripts/serve.mjs", import.meta.url)));
  try {
    const { address } = live;
    const info = await fetchRaw(address + "rooms");
    assert.deepEqual([info.status, info.body.toString(), info.headers["cache-control"]], [200, JSON.stringify({ v: wire.VERSION }), "no-store"]);
    const page = (await fetchRaw(address)).body.toString();
    const refs = [...page.matchAll(/(?:src|href)="([^"]+\.(?:js|css)[^"]*)"/g)].map((m) => m[1]);
    assert(refs.length >= 9 && refs.every((p) => /\?v=[\w-]{10}$/.test(p)), "hashed addresses");
    for (const p of refs) assert.equal((await fetchRaw(address + p)).status, 200, p);
    const source = await readFile(new URL("../game/net/protocol.js", import.meta.url));
    const plain = await fetchRaw(address + "net/protocol.js");
    assert(plain.body.equals(source) && !plain.headers["content-encoding"]);
    const packed = await fetchRaw(address + "net/protocol.js", { "accept-encoding": "gzip, br" });
    assert(gunzipSync(packed.body).equals(source) && packed.headers.etag !== plain.headers.etag);
    const same = await fetchRaw(address + "net/protocol.js", { "accept-encoding": "gzip", "if-none-match": "W/" + packed.headers.etag });
    assert.deepEqual([same.status, same.body.length], [304, 0]);
    const head = await fetchRaw(address + "net/protocol.js", {}, "HEAD");
    assert.deepEqual([head.status, head.body.length, +head.headers["content-length"]], [200, 0, source.length]);
    for (const path of ["..%2fpackage.json", "..%2fdati%2findy.sqlite", "..%5cpackage.json", "net", "nothing", "%"])
      assert.equal((await fetchRaw(address + path)).status, 404, path);
    assert.deepEqual(JSON.parse((await fetchRaw(address + "records")).body), { giri: { casa: [], gelso: [], cancello: [] }, vittorie: [], ultime: [] });
    const c = await connect(address.replace("http", "ws") + "rooms");
    c.send({ t: "create", v: wire.VERSION });
    await c.wait((m) => m.t === "joined");
    c.ws.close();
  } finally {
    await live.stop();
  }

  // A copy without server/ and ws: single player still works, and changed files are noticed.
  const dir = await mkdtemp(join(tmpdir(), "indy-"));
  try {
    await mkdir(join(dir, "scripts"));
    await mkdir(join(dir, "game"));
    await copyFile(new URL("../scripts/serve.mjs", import.meta.url), join(dir, "scripts", "serve.mjs"));
    await writeFile(join(dir, "game", "index.html"), "one");
    const bare = await serve(join(dir, "scripts", "serve.mjs"));
    try {
      assert.match(bare.output(), /Archivio spento[^]*Multigiocatore spento/);
      for (const path of ["rooms", "records"]) assert.equal((await fetchRaw(bare.address + path)).status, 404);
      const first = await fetchRaw(bare.address);
      assert.equal(first.body.toString(), "one");
      await writeFile(join(dir, "game", "index.html"), "second");
      const next = await fetchRaw(bare.address, { "if-none-match": first.headers.etag });
      assert.deepEqual([next.status, next.body.toString()], [200, "second"]);
    } finally {
      await bare.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function records() {
  const dir = await mkdtemp(join(tmpdir(), "indy-"));
  try {
    const file = join(dir, "dati", "prova.sqlite");
    let archive = openArchive(file);
    const d = (name, car, finish, best, out = false) => ({ name, car, finish, best, out });
    archive.save({ code: "ABCD", round: 1, track: 0, laps: 5, drivers: [d("Bea", 1, 62.5, 11.9), d("Ada", 0, 60.1, 11.5), d("Cy", 2, null, null, true), d("Dan", 3, null, 11)] });
    archive.save({ code: "ABCD", round: 2, track: 0, laps: 5, drivers: [d("Bea", 1, 59, 11.2), d("Ada", 0, 61, 0.5)] }); // 0.5 s is no lap
    archive.save({ code: "ABCD", round: 3, track: 3, laps: 5, drivers: [d("Bea", 1, 80, 40), d("Ada", 0, 81, 15)] }); // 5 x 40 > 80
    assert.throws(() => archive.save({ code: "ABCD", round: 4, track: 0, laps: 5, drivers: [d(null, 1, 60, 11)] }));
    archive.close();
    archive = openArchive(file); // survives a restart
    const all = archive.records();
    // Special settings: the win counts, the lap is not compared with the others.
    archive.save({ code: "ABCD", round: 5, track: 1, laps: 5, rules: { ...Sim.rulesOf(), velocita: 150 }, drivers: [d("Zoe", 1, 50, 9), d("Ada", 0, 51, 9.5)] });
    archive.save({ code: "ABCD", round: 6, track: 1, laps: 5, rules: Sim.rulesOf(), drivers: [d("Eva", 1, 70, 13), d("Ada", 0, 71, 13.5)] });
    const more = archive.records();
    assert.deepEqual(more.giri.gelso.map((r) => r.nome).filter((n) => n === "Zoe" || n === "Eva"), ["Eva"]);
    assert.deepEqual(more.ultime.slice(0, 2).map((r) => [r.nome, r.speciale]), [["Eva", 0], ["Zoe", 1]]);
    assert.equal(more.vittorie.find((r) => r.nome === "Zoe").vittorie, 1);
    archive.close();
    assert.deepEqual(all.giri.casa.map((r) => [r.nome, r.giro]), [["Bea", 11.2], ["Ada", 11.5]]);
    assert.deepEqual(all.giri.gelso.map((r) => r.nome), ["Ada"]);
    assert.deepEqual(all.vittorie.map((r) => ({ ...r })), [{ nome: "Bea", vittorie: 2, gare: 3 }, { nome: "Ada", vittorie: 1, gare: 3 }]);
    assert.deepEqual(all.ultime.map((r) => [r.nome, r.prova]), [["Bea", 3], ["Bea", 0], ["Ada", 0]], "a failed save leaves nothing");
    // An archive born before the race settings gets the new column and keeps its races.
    const early = join(dir, "early.sqlite"), db = new DatabaseSync(early);
    db.exec(`CREATE TABLE gare (id INTEGER PRIMARY KEY, quando TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), stanza TEXT NOT NULL,
      manche INTEGER NOT NULL, prova INTEGER NOT NULL, tracciato TEXT NOT NULL, giri INTEGER NOT NULL) STRICT;
      CREATE TABLE arrivi (gara INTEGER NOT NULL REFERENCES gare(id) ON DELETE CASCADE, posto INTEGER NOT NULL, nome TEXT NOT NULL, auto INTEGER NOT NULL,
      tempo REAL, giro REAL, ritirato INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (gara, posto)) STRICT, WITHOUT ROWID; PRAGMA user_version = 1;
      INSERT INTO gare (stanza, manche, prova, tracciato, giri) VALUES ('ABCD', 1, 0, 'casa', 5); INSERT INTO arrivi VALUES (1, 1, 'Ada', 0, 60, 11.5, 0);`);
    db.close();
    for (const races of [2, 3]) {
      archive = openArchive(early);
      archive.save({ code: "ABCD", round: races, track: 0, laps: 5, rules: { fuoco: 0 }, drivers: [d("Bea", 1, 60, 11)] });
      const kept = archive.records();
      archive.close();
      assert.equal(kept.ultime.length, races);
      assert.deepEqual(kept.giri.casa.map((r) => [r.nome, r.giro]), [["Ada", 11.5]]);
    }
    assert.match(all.ultime[0].quando, /^\d{4}-\d\d-\d\dT[\d:]+Z$/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

try {
  await race(await lobby());
  await lateJoiner();
  await offlineFinish();
  await abuse();
  await files();
  await records();
} finally {
  for (const c of opened) c.ws.terminate();
  hub.close();
  server.close();
  server.closeAllConnections();
}
console.log("Rooms OK in", ((performance.now() - started) / 1000).toFixed(1), "s");
