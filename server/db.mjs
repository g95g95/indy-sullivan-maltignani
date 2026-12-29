// L'archivio di Indy Sullivan: un file SQLite tutto suo (dati/indy.sqlite), con le gare in rete finite.
// SQLite e' quello di Node (node:sqlite), quindi nessuna dipendenza. Ci scrive un solo processo.
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";

// Percorsi relativi al modulo: l'account del servizio non puo' leggere sopra il repo.
const Sim = createRequire(import.meta.url)("../game/sim.js");
const map = JSON.parse(readFileSync(new URL("../map/map.json", import.meta.url), "utf8"));
// L'ordine e' quello di RACES in game/game.js.
export const layouts = ["casa", "gelso", "cancello", "gelso"];
// Nessuna auto fa il giro sopra i 32 m/s di media: un tempo piu' basso e' inventato.
const fastest = Object.fromEntries([...new Set(layouts)].map((l) => [l, new Sim.Track(map, l).len / 32]));

const schema = `
  CREATE TABLE IF NOT EXISTS gare (
    id INTEGER PRIMARY KEY,
    quando TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    stanza TEXT NOT NULL,
    manche INTEGER NOT NULL,
    prova INTEGER NOT NULL,
    tracciato TEXT NOT NULL,
    giri INTEGER NOT NULL,
    regole TEXT
  ) STRICT;
  CREATE TABLE IF NOT EXISTS arrivi (
    gara INTEGER NOT NULL REFERENCES gare(id) ON DELETE CASCADE,
    posto INTEGER NOT NULL,
    nome TEXT NOT NULL,
    auto INTEGER NOT NULL,
    tempo REAL,
    giro REAL,
    ritirato INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (gara, posto)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS arrivi_nome ON arrivi (nome, posto);
`;

export function openArchive(file) {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 2000;");
  db.exec(schema);
  // Gli archivi nati prima delle impostazioni non hanno la colonna: quelle gare erano tutte normali.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('gare') WHERE name = 'regole'").get()) db.exec("ALTER TABLE gare ADD COLUMN regole TEXT");
  db.exec("PRAGMA user_version = 2");
  const newRace = db.prepare("INSERT INTO gare (stanza, manche, prova, tracciato, giri, regole) VALUES (?, ?, ?, ?, ?, ?)");
  const newRow = db.prepare("INSERT INTO arrivi (gara, posto, nome, auto, tempo, giro, ritirato) VALUES (?, ?, ?, ?, ?, ?, ?)");
  // I giri si confrontano solo tra gare con le impostazioni normali.
  // Con una sola colonna in MIN, SQLite prende nome e data dalla riga del minimo.
  const laps = db.prepare(`SELECT nome, MIN(giro) AS giro, quando FROM arrivi JOIN gare ON gare.id = gara
    WHERE tracciato = ? AND regole IS NULL AND giro IS NOT NULL GROUP BY nome ORDER BY giro, quando LIMIT 5`);
  const wins = db.prepare(`SELECT nome, SUM(posto = 1 AND tempo IS NOT NULL) AS vittorie, COUNT(*) AS gare FROM arrivi
    GROUP BY nome HAVING vittorie > 0 ORDER BY vittorie DESC, gare, nome LIMIT 10`);
  const latest = db.prepare(`SELECT quando, prova, giri, nome, tempo, regole IS NOT NULL AS speciale FROM gare JOIN arrivi ON gara = id AND posto = 1
    ORDER BY id DESC LIMIT 8`);

  return {
    // race: quello che attachRooms passa a onResult.
    save({ code, round, track, laps: n, rules, drivers }) {
      const layout = layouts[track], full = Sim.rulesOf(rules), special = Sim.changed(full);
      const least = fastest[layout] / Math.max(1, full.velocita / 100);
      const order = drivers.slice().sort((a, b) => (a.finish ?? Infinity) - (b.finish ?? Infinity) || a.out - b.out);
      db.exec("BEGIN IMMEDIATE");
      try {
        const id = newRace.run(code, round, track, layout, n, special.length ? JSON.stringify(Object.fromEntries(special.map((r) => [r.id, full[r.id]]))) : null).lastInsertRowid;
        order.forEach((d, i) => {
          // Il giro migliore lo dichiara il browser: deve stare nel tempo di gara e nella fisica.
          const good = d.finish !== null && d.best !== null && d.best >= least && d.best * n <= d.finish + 0.1;
          newRow.run(id, i + 1, d.name, d.car, d.finish, good ? d.best : null, d.out ? 1 : 0);
        });
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    records: () => ({
      giri: Object.fromEntries(Object.keys(fastest).map((l) => [l, laps.all(l)])),
      vittorie: wins.all(),
      ultime: latest.all(),
    }),
    close: () => db.close(),
  };
}

export const archivePath = (root) => process.env.INDY_DB || join(root, "dati", "indy.sqlite");
