# Indy Sullivan 500 · Gran Premio Maltignani

Gioco arcade di corse a schermo fisso, omaggio a *Danny Sullivan's Indy Heat* (Leland, 1991), ambientato nell'anello di ghiaia e travertino intorno a casa.

![anteprima](docs/anteprima.jpg)

## Giocare

**Online: https://g95g95.github.io/indy-sullivan-maltignani/**

In locale serve solo un browser: `cd game && python3 -m http.server`, poi apri `http://localhost:8000`.

| | Sterzo | Gas / freno | Turbo |
|---|---|---|---|
| Giocatore 1 | ← → | ↑ / ↓ | Invio o Spazio |
| Giocatore 2 | A D | W / S | Q |
| Giocatore 3 | J L | I / K | O |

Da 1 a 3 persone sullo stesso schermo; da soli valgono sia le frecce sia WASD. Vanno anche gamepad e telefono (levetta o frecce, gas automatico). `P` mette in pausa.

- **Campionato**: 4 prove (anello di casa e giro del gelso; pomeriggio, tramonto, notturna) contro 4 avversari.
- **Box**: un pieno non basta. Entra piano nei riquadri gialli davanti alla porta; turbo per ripartire prima.
- **Danni**: muri e botte. A 100% il motore prende fuoco e si va a passo d'uomo fino ai box.
- **Officina**: tra una gara e l'altra si spendono i premi in gomme, motore, freni, consumi, meccanici, turbo.

## Com'è fatto

| Cartella | Contenuto |
|---|---|
| `map/map.json` | La pianta in metri: casa, alberi, box, muri, traiettorie. La leggono sia Blender sia il gioco. |
| `blender/` | Scena 3D procedurale (`bpy`, Blender 5.3, Cycles): terreno, casa, sprite delle auto. |
| `game/` | Il gioco: `sim.js` (gara, senza grafica), `game.js` (disegno, comandi, schermate), `audio.js` (suoni sintetizzati). Nessuna dipendenza. |
| `tests/` | `node tests/sim.test.js` gare complete senza grafica; `node tests/browser.js` partite vere con Playwright. |

Per cambiare la pista: modifica `map/map.json`, poi `pip install bpy pillow scipy` e `blender/render_all.sh`. Rifà tutte le immagini in circa 20-25 minuti su 4 core.

Le misure sono stimate dalle foto e l'anello è **volutamente ingigantito**: il vialetto vero è largo circa 4 metri, qui quasi 7, con monoposto da 2,2 metri, per farcene stare cinque affiancate.

Codice, grafica e suoni sono originali: non c'è nulla del gioco del 1991. Le foto di partenza non sono nel repository, che è pubblico.
