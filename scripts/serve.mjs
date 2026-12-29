// Il server del gioco: la pagina (game/), le stanze (server/rooms.mjs) e l'archivio (server/db.mjs) su una porta sola.
// node scripts/serve.mjs    PORT cambia la porta, INDY_DB il file dell'archivio
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { resolve, sep, extname, join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const base = resolve(root, "game");
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".ttf": "font/ttf",
};
const zip = promisify(gzip);
const cache = new Map();
const version = async (path) => {
  const info = await stat(path);
  if (!info.isFile()) throw Error("Not a file");
  return info.mtimeMs + ":" + info.size;
};
const pack = async (data) => {
  const small = await zip(data);
  return { data, etag: '"' + createHash("sha1").update(data).digest("base64url") + '"', gzip: small.length < data.length ? small : null };
};
// Compresso una volta sola. La chiave e' data e dimensione, cosi' un aggiornamento si vede subito.
async function load(path) {
  const key = await version(path);
  let entry = cache.get(path);
  if (entry?.key !== key) {
    entry = { key, file: readFile(path).then(pack) };
    cache.set(path, entry);
    entry.file.catch(() => cache.delete(path));
  }
  return entry.file;
}
// Un proxy puo' far tenere script e stili per ore: l'impronta nell'indirizzo impedisce di mescolare versioni diverse.
let page = null;
async function index() {
  const html = (await readFile(join(base, "index.html"))).toString("utf8");
  const refs = [...html.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css))"/g)].map((m) => m[1]);
  const tags = new Map(await Promise.all(refs.map(async (p) => [p, (await load(join(base, p))).etag.slice(1, 11)])));
  const out = html.replace(/((?:src|href)=")([\w./-]+\.(?:js|css))"/g, (_, start, p) => start + p + "?v=" + tags.get(p) + '"');
  if (page?.html !== out) page = { html: out, file: await pack(Buffer.from(out)) };
  return page.file;
}

let rooms, archive;
const server = createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, "http://localhost").pathname).slice(1) || "index.html";
    if (!["GET", "HEAD"].includes(req.method)) throw Error("Forbidden");
    const json = (value) => {
      const body = Buffer.from(JSON.stringify(value));
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store", "Content-Length": body.length });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    if (name === "rooms" && rooms) return json({ v: rooms.version });
    if (name === "records" && archive) return json(archive.records());
    const target = resolve(base, name);
    if (!target.startsWith(base + sep)) throw Error("Forbidden");
    const file = await (target === join(base, "index.html") ? index() : load(target));
    const packed = file.gzip && /\bgzip\b(?!\s*;\s*q=0(?![.\d]*[1-9]))/.test(req.headers["accept-encoding"] || "");
    const body = packed ? file.gzip : file.data;
    const headers = {
      "Cache-Control": "no-cache",
      ETag: packed ? file.etag.slice(0, -1) + '-gz"' : file.etag,
      Vary: "Accept-Encoding",
    };
    const known = (req.headers["if-none-match"] || "").split(",").map((v) => v.trim().replace(/^W\//, ""));
    if (known.includes(headers.ETag)) return res.writeHead(304, headers).end();
    headers["Content-Type"] = types[extname(target).toLowerCase()] || "application/octet-stream";
    headers["Content-Length"] = body.length;
    if (packed) headers["Content-Encoding"] = "gzip";
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end("Not found");
  }
});
// Stanze e archivio sono facoltativi e indipendenti: senza, il gioco da soli si serve lo stesso.
try {
  const { openArchive, archivePath } = await import("../server/db.mjs");
  archive = openArchive(archivePath(root));
} catch (error) {
  console.log("Archivio spento:", error.message.split("\n")[0]);
}
try {
  const { attachRooms } = await import("../server/rooms.mjs");
  rooms = attachRooms(server, {}, archive && ((race) => archive.save(race)));
} catch (error) {
  console.log("Multigiocatore spento:", error.message.split("\n")[0]);
}
await index();
server.listen(Number(process.env.PORT || 8798), "127.0.0.1", () => {
  console.log("http://127.0.0.1:" + server.address().port + "/");
});
