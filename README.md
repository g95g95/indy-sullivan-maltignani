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

Da 1 a 3 persone sullo stesso schermo; da soli valgono sia le frecce sia WASD. Vanno anche gamepad e telefono (levetta o frecce, gas automatico). `P` mette in pausa.

- **Campionato**: 4 prove su 3 circuiti (anello di casa, giro del gelso, discesa del cancello; pomeriggio, tramonto, notturna) contro gli avversari guidati dal computer.
- **Box**: un pieno non basta. Quando lampeggia `PIT NOW!` entra nella corsia davanti a casa e fermati sulla piazzola del tuo colore; turbo per ripartire prima.
- **Soste interrotte**: chi è fermo in piazzola si può speronare. La sosta salta e si riparte con quello che si è caricato fin lì. Lo può fare chiunque, computer compreso.
- **Fuoco**: una botta forte, o l'ennesima, e l'auto s'incendia. C'è circa un giro per arrivare ai box, dove la spengono; altrimenti scoppia, resta ferma finché non arriva il commissario con l'estintore e riparte ammaccata. Nessuno viene eliminato.
- **Durata del GP**: 5, 10 o 15 giri. Nei GP lunghi servono più soste.
- **Officina**: tra una gara e l'altra si spendono i premi in gomme, motore, freni, consumi, meccanici, turbo.

## Com'è fatto

| Cartella | Contenuto |
|---|---|
| `map/` | `map.json`: casa, box e circuiti in metri, letti sia dal generatore della grafica sia dal gioco. `font.json`: il carattere 5×7. |
| `blender/` | `modelli.py`: auto (48 angoli), casa e jeep in Blender, ridotte a pixel. `arte.py`: fondali dipinti pixel per pixel, livree, luci. `font.py`: carattere dei menu. |
| `game/` | Il gioco: `sim.js` (gara, senza grafica), `game.js` (schermo 320×240, comandi, menu), `audio.js` (suoni sintetizzati), `assets.js` (immagini). Nessuna dipendenza. |
| `tests/` | `node tests/sim.test.js` gare complete senza grafica; `node tests/browser.js` partite vere con Playwright. |

Per cambiare una pista: modifica i punti in `map/map.json`, poi `pip install bpy pillow scipy fonttools` e `blender/render_all.sh`. Ci mette meno di un minuto.

La pianta è **volutamente ingigantita**: la casa e quello che le sta intorno vengono dalle foto, i circuiti no.

Codice, grafica e suoni sono originali: non c'è nulla del gioco del 1991. Le foto di partenza non sono nel repository, che è pubblico.
