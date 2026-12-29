# Indy Sullivan 500 · Gran Premio Maltignani

Gioco arcade di corse a schermo fisso, in pixel art da 320×240, omaggio a *Danny Sullivan's Indy Heat* (Leland, 1991). Si corre intorno a casa, in un podere diventato autodromo.

![anteprima](docs/anteprima.png)

## Giocare

**Online: https://g95g95.github.io/indy-sullivan-maltignani/**

In locale serve solo un browser: `cd game && python3 -m http.server`, poi apri `http://localhost:8000`.

| | Sterzo | Gas / freno | Turbo |
|---|---|---|---|
| Giocatore 1 | ← → | ↑ / ↓ | Invio o Spazio |
| Giocatore 2 | A D | W / S | Q |
| Giocatore 3 | J L | I / K | O |

**In rete, da 2 a 5 giocatori ognuno sul suo schermo:** serve il server del gioco (vedi [Gare in rete](#gare-in-rete)); su GitHub Pages il tasto `In rete` non compare.

Da 1 a 3 persone sullo stesso schermo; da soli valgono sia le frecce sia WASD. Vanno anche gamepad e telefono (levetta o frecce, gas automatico). `P` mette in pausa.

- **Campionato**: 4 prove su 3 circuiti (anello di casa, giro del gelso, discesa del cancello; pomeriggio, tramonto, notturna) contro gli avversari guidati dal computer.
- **Box**: un pieno non basta. Quando lampeggia `PIT NOW!` entra nella corsia davanti a casa e fermati sulla piazzola del tuo colore; turbo per ripartire prima. In corsia non c'è limite di velocità.
- **Soste interrotte**: chi è fermo in piazzola si può speronare. La sosta salta e si riparte con quello che si è caricato fin lì. Lo può fare chiunque, computer compreso.
- **Fuoco**: una botta forte, o l'ennesima, e l'auto s'incendia. C'è circa un giro per arrivare ai box, dove la spengono; altrimenti scoppia, resta ferma finché non arriva il commissario con l'estintore e riparte ammaccata. Nessuno viene eliminato.
- **Durata del GP**: 5, 10 o 15 giri. Nei GP lunghi servono più soste.
- **Impostazioni**: velocità, ripresa, guidabilità, freni, facilità d'incendio, danni, consumi e turbo alla partenza, uguali per tutte le auto. Valgono anche in rete, dove decide chi ospita. Record e giri più veloci si salvano solo con le impostazioni normali. L'elenco, con minimi e massimi, è `RULES` in `game/sim.js`.
- **Officina**: tra una gara e l'altra si spendono i premi in gomme, motore, freni, consumi, meccanici, turbo.

## Gare in rete

`npm ci` e poi `npm start` (Node 24 o più recente): il gioco, le stanze e l'archivio rispondono su http://127.0.0.1:8798, una porta sola. `PORT` la cambia. Nel menu compare **In rete**: si crea una stanza e si manda il link, oppure si entra col codice di 4 caratteri. Chi ospita sceglie pista, durata e impostazioni. Le auto sono tutte uguali, senza computer e senza officina.

- **Archivio**: ogni gara finita va in `dati/indy.sqlite`, un database SQLite solo di questo gioco (`INDY_DB` ne cambia il percorso). È quello dell'**Albo d'oro**. Non è in git: per salvarlo, fermare il server e copiare la cartella `dati`.
- **Servizio su Windows**: `INSTALLA.bat` lo fa partire all'accensione del PC con un account dedicato, `RIAVVIA.bat` lo aggiorna da git, `FERMA.bat` lo ferma. Per farlo raggiungere da fuori basta un hostname di Cloudflare Tunnel verso `http://127.0.0.1:8798`.
- **Prove**: `npm run bots -- --code ABCD --count 3 --lag 60` riempie una stanza di piloti automatici.

Il motore è quello di Ascoli GP. Come funziona e il protocollo: [docs/MULTIGIOCATORE.md](docs/MULTIGIOCATORE.md).

## Com'è fatto

| Cartella | Contenuto |
|---|---|
| `map/` | `map.json`: casa, box e circuiti in metri, letti sia dal generatore della grafica sia dal gioco. `font.json`: il carattere 5×7. |
| `blender/` | `modelli.py`: auto (48 angoli), casa e jeep in Blender, ridotte a pixel. `arte.py`: fondali dipinti pixel per pixel, livree, luci. `font.py`: carattere dei menu. |
| `game/` | Il gioco: `sim.js` (gara, senza grafica), `game.js` (schermo 320×240, comandi, menu), `audio.js` (suoni sintetizzati), `assets.js` (immagini). Nessuna dipendenza. `net/`: gare in rete (protocollo, connessione, auto degli altri, stanza). |
| `server/`, `scripts/` | `rooms.mjs`: stanze su WebSocket. `db.mjs`: archivio SQLite. `serve.mjs`: server HTTP. Unica dipendenza: `ws`. |
| `tests/` | `npm test`: gare senza grafica, rete simulata, server e archivio. `node tests/browser-rete.js`: gare in rete in browser veri. `node tests/sim.test.js` gare complete senza grafica; `node tests/browser.js` partite vere con Playwright. |

Per cambiare una pista: modifica i punti in `map/map.json`, poi `pip install bpy pillow scipy fonttools` e `blender/render_all.sh`. Ci mette meno di un minuto.

La pianta è **volutamente ingigantita**: la casa e quello che le sta intorno vengono dalle foto, i circuiti no.

Codice, grafica e suoni sono originali: non c'è nulla del gioco del 1991. Le foto di partenza non sono nel repository, che è pubblico.
