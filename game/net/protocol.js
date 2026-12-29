// Wire format shared by the browser and the room server (server/rooms.mjs). Same engine as Ascoli GP.
// Control messages are JSON text frames. Clock and car states are binary, little endian.
(function (global) {
  const NET = (global.NET ??= {});
  const VERSION = 2, MAX = 5, MIN = 2, RATE = 30;
  const TRACKS = 4, LAPS = [5, 10, 15];
  const CLOCK = 1, STATE = 2, SNAP = 3;
  // Close code of a socket whose player came back on a newer one, e.g. from a duplicated tab.
  const REPLACED = 4001;
  const ENTRY = 29;
  // No 0/O, 1/I/L: a code is read aloud and typed on a phone.
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", CODE = 4;
  const int = (v, l, h) => Math.max(l, Math.min(h, Math.round(v) || 0));
  // A small positive value must not become zero: fire, wreck and pit stop end only when their owner says so.
  const some = (v, k) => (v > 0 ? int(Math.ceil(v * k), 1, 255) : 0);

  // One car. t: milliseconds since the start signal, negative before it. x, y: metres. a: radians. vx, vy: m/s.
  // w: rad/s. prog: track samples since the start line. fuel, tyre, dmg: 0..100. boost, fire, ko: seconds left.
  // pit: -1 on the road, else seconds since the car stopped in its box. steer: -1..1. kicked: stops lost, modulo 4.
  function writeEntry(d, o, c) {
    d.setInt32(o, int(c.t, -0x80000000, 0x7fffffff), true);
    d.setInt16(o + 4, int(c.x * 500, -32768, 32767), true);
    d.setInt16(o + 6, int(c.y * 500, -32768, 32767), true);
    d.setInt16(o + 8, int(c.a * 1e4, -32768, 32767), true);
    d.setInt16(o + 10, int(c.vx * 500, -32768, 32767), true);
    d.setInt16(o + 12, int(c.vy * 500, -32768, 32767), true);
    d.setInt16(o + 14, int(c.w * 1000, -32768, 32767), true);
    d.setInt16(o + 16, int(c.prog, -32768, 32767), true);
    d.setUint8(o + 18, int(c.lap, 0, 255));
    d.setUint8(o + 19, int(c.fuel * 2.55, 0, 255));
    d.setUint8(o + 20, int(c.tyre * 2.55, 0, 255));
    d.setUint8(o + 21, int(c.dmg * 2.55, 0, 255));
    d.setUint8(o + 22, int(c.turbos, 0, 255));
    d.setUint8(o + 23, some(c.boost, 200));
    d.setUint8(o + 24, some(c.fire, 10));
    d.setUint8(o + 25, some(c.ko, 50));
    d.setUint8(o + 26, c.pit < 0 ? 0 : 1 + int(c.pit * 10, 0, 254));
    d.setInt8(o + 27, int(c.steer * 127, -127, 127));
    d.setUint8(o + 28, +!!c.gas | (c.brake ? 2 : 0) | (c.done ? 4 : 0) | (c.kicked & 3) << 3);
  }
  function readEntry(d, o) {
    const pit = d.getUint8(o + 26), flags = d.getUint8(o + 28);
    return {
      t: d.getInt32(o, true), x: d.getInt16(o + 4, true) / 500, y: d.getInt16(o + 6, true) / 500,
      a: d.getInt16(o + 8, true) / 1e4, vx: d.getInt16(o + 10, true) / 500, vy: d.getInt16(o + 12, true) / 500,
      w: d.getInt16(o + 14, true) / 1000, prog: d.getInt16(o + 16, true), lap: d.getUint8(o + 18),
      fuel: d.getUint8(o + 19) / 2.55, tyre: d.getUint8(o + 20) / 2.55, dmg: d.getUint8(o + 21) / 2.55,
      turbos: d.getUint8(o + 22), boost: d.getUint8(o + 23) / 200, fire: d.getUint8(o + 24) / 10,
      ko: d.getUint8(o + 25) / 50, pit: pit ? (pit - 1) / 10 : -1, steer: d.getInt8(o + 27) / 127,
      gas: !!(flags & 1), brake: !!(flags & 2), done: !!(flags & 4), kicked: (flags >> 3) & 3,
    };
  }
  // Client to server. ack: sequence number of the last snapshot received.
  function encodeState(car, ack) {
    const d = new DataView(new ArrayBuffer(3 + ENTRY));
    d.setUint8(0, STATE);
    d.setUint16(1, ack & 0xffff, true);
    writeEntry(d, 3, car);
    return d.buffer;
  }
  // Server to client. cars: [[playerId, bytes of an entry], ...]. The server copies entries without decoding them.
  function encodeSnap(seq, cars) {
    const out = new Uint8Array(4 + cars.length * (1 + ENTRY)), d = new DataView(out.buffer);
    d.setUint8(0, SNAP);
    d.setUint16(1, seq & 0xffff, true);
    d.setUint8(3, cars.length);
    cars.forEach(([id, bytes], i) => {
      out[4 + i * (1 + ENTRY)] = id;
      out.set(bytes, 5 + i * (1 + ENTRY));
    });
    return out.buffer;
  }
  // The client sends its own time. The server sends it back with the server time added. Both in milliseconds.
  function encodeClock(client, server) {
    const d = new DataView(new ArrayBuffer(server === undefined ? 9 : 17));
    d.setUint8(0, CLOCK);
    d.setFloat64(1, client, true);
    if (server !== undefined) d.setFloat64(9, server, true);
    return d.buffer;
  }
  // Takes an ArrayBuffer or a view of one, such as a Node Buffer. Returns null for a malformed frame.
  function decode(data) {
    const d = ArrayBuffer.isView(data) ? new DataView(data.buffer, data.byteOffset, data.byteLength) : new DataView(data);
    const n = d.byteLength, type = n ? d.getUint8(0) : 0;
    if (type === CLOCK && (n === 9 || n === 17))
      return { type, client: d.getFloat64(1, true), server: n === 17 ? d.getFloat64(9, true) : undefined };
    if (type === STATE && n === 3 + ENTRY) return { type, ack: d.getUint16(1, true), car: readEntry(d, 3) };
    if (type === SNAP && n >= 4 && n === 4 + d.getUint8(3) * (1 + ENTRY)) {
      const cars = [];
      for (let o = 4; o < n; o += 1 + ENTRY) cars.push([d.getUint8(o), readEntry(d, o + 1)]);
      return { type, seq: d.getUint16(1, true), cars };
    }
    return null;
  }
  // The state of a simulated car, without its time.
  const stateOf = (c) => ({ x: c.x, y: c.y, a: c.a, vx: c.vx, vy: c.vy, w: c.w, prog: c.prog, lap: c.lap,
    fuel: c.fuel, tyre: c.tyre, dmg: c.dmg, turbos: c.turbos, boost: c.boost, fire: c.fire, ko: c.ko,
    pit: c.pit ? c.pit.t : -1, steer: c.inp.steer, gas: c.inp.gas, brake: c.inp.brake, done: c.done, kicked: c.kicked });
  // How far sequence number a is ahead of b, with wrap-around: -32768..32767.
  const ahead = (a, b) => ((a - b + 0x8000) & 0xffff) - 0x8000;
  const cleanCode = (v) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE);
  const cleanName = (v) => [...String(v ?? "").normalize("NFC").replace(/[\p{C}<>&"'`]/gu, "").replace(/\s+/g, " ").trim()]
    .slice(0, 16).join("");
  NET.wire = { VERSION, MAX, MIN, RATE, TRACKS, LAPS, CLOCK, STATE, SNAP, REPLACED, ENTRY, CODE, alphabet, stateOf, writeEntry, readEntry,
    encodeState, encodeSnap, encodeClock, decode, ahead, cleanCode, cleanName };
})(globalThis);
