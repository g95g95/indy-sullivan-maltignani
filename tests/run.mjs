// node tests/run.mjs - tutti i test senza browser, insieme. Quelli col browser: node tests/browser.js e node tests/browser-rete.js
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const files = ["sim.test.js", "net.test.js", "rooms.test.mjs"];
const codes = await Promise.all(files.map((f) => new Promise((done) => {
  const p = spawn(process.execPath, [fileURLToPath(new URL(f, import.meta.url))]);
  let out = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (out += d));
  p.on("close", (code) => (console.log("== " + f + (code ? " FALLITO" : "") + "\n" + out.trim()), done(code)));
})));
process.exit(codes.some(Boolean) ? 1 : 0);
