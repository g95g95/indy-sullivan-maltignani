# Gare in rete

Una stanza tiene da 2 a 5 giocatori, un'auto a testa, e ha un codice di 4 caratteri. Il motore è quello di Ascoli GP: `server/rooms.mjs`, `game/net/client.js` e `game/net/protocol.js` vengono da lì (per questo hanno i commenti in inglese). Sono di Indy la previsione delle altre auto (`game/net/remote.js`), le schermate (`game/net/lobby.js`) e l'archivio (`server/db.mjs`). Server, porta e database sono separati da Ascoli GP.

## Principi

- **Chi decide.** Ogni browser simula solo la propria auto, con la stessa `Race` delle gare da soli. Il server tiene stanza, griglia, via, fasi e classifica, e ritrasmette gli stati senza simularli. Un client modificato può quindi barare: il server scarta solo i messaggi impossibili e i tempi che non tornano col suo orologio.
- **Tempo.** I client stimano l'orologio del server dai giri di andata e ritorno più veloci. Il via è un istante di quell'orologio e il tempo di gara corre lì sopra. Non c'è pausa: una scheda nascosta continua a gas chiuso.
- **Le altre auto.** Si vedono dove sono adesso, non dove erano: `predict` continua il moto (velocità, rotazione, gas e freno), poi segue la pista. La correzione di un pacchetto si spalma su 0,1 s. Dopo 0,5 s senza notizie l'auto rallenta, dopo 1 s è un fantasma senza urti.
- **Urti.** Ognuno applica all'altro la sua metà della spinta solo per mostrarla, finché non arriva la versione del proprietario. Danni, fuoco, scoppio e **soste speronate** li decide il proprietario dell'auto che li subisce.

## Messaggi

`GET /rooms` risponde `{"v":2}` e dice alla pagina che il multigiocatore c'è. `ws(s)://host/rooms` apre la connessione. I messaggi di controllo sono JSON con un tipo `t`.

| Client → server | |
| --- | --- |
| `{t:"create", v, name, car}` | Apre una stanza. `car` 0–4 è una preferenza. |
| `{t:"join", v, code, name, car, token?}` | Entra. Col `token` di un `joined` precedente si riprende il proprio posto. |
| `{t:"me", name?, car?}` | Cambia nome o auto, fuori gara. Un'auto occupata si ignora. |
| `{t:"settings", track?, laps?, rules?}` | Solo chi ospita, fuori gara. `track` 0–3 (l'ordine di `RACES`), `laps` 5, 10 o 15. `rules` è un oggetto con una o più voci di `Sim.RULES`, per esempio `{velocita:130, fuoco:0}`: le altre restano com'erano, i valori non ammessi si scartano. |
| `{t:"start"}` `{t:"lobby"}` | Solo chi ospita: via alla gara, ritorno alla stanza. |
| `{t:"loaded"}` `{t:"retire"}` `{t:"leave"}` | Pista caricata, ritiro, uscita dalla stanza. |
| `{t:"finish", time, best}` | Tempo di gara e giro migliore (o null), in secondi. |

| Server → client | |
| --- | --- |
| `{t:"joined", you, token, code}` | Il proprio numero nella stanza. |
| `{t:"room", code, phase, round, host, settings, grid, go, players}` | La stanza intera, a ogni cambiamento. Ogni schermata si ricava da qui. |
| `{t:"error", code}` | `version`, `no-room`, `full`, `busy`, `not-enough`. |

Fasi: `lobby` → `loading` → (tutti pronti, o 45 s) `race`, col via dopo 5 s → (tutti arrivati o ritirati, o 90 s dopo il primo) `results`. Chi cade ha 30 s per rientrare; chi ospita e cade passa il ruolo. Chi ricarica la pagina in gara rientra, ma riparte dalla griglia.

Orologio, stato e istantanea sono binari: 29 byte per auto, 30 volte al secondo, descritti in `protocol.js`. Se cambiano loro, o la fisica, aumentare `VERSION`: con versioni diverse le stesse auto andrebbero in modo diverso.

## Archivio

`dati/indy.sqlite`, creato al primo avvio. `gare`: data, stanza, manche, prova, tracciato, giri, regole (solo le impostazioni cambiate, in JSON; vuoto se normali). `arrivi`: posto, nome, auto, tempo, giro migliore, ritirato. Si scrive a gara finita, in una transazione; se la scrittura fallisce la gara prosegue e l'errore va nel log. Un giro migliore più veloce di quanto le auto possano andare, o che non sta nel tempo di gara, non viene salvato. I nomi non sono account: chi usa lo stesso nome condivide le statistiche.

`GET /records` dà i 5 giri più veloci per tracciato (solo gare con le impostazioni normali), i 10 con più vittorie e le ultime 8 gare.

## Limiti

50 stanze, 300 connessioni, 1 KB a messaggio. Le stanze stanno in memoria: riavviando il server si chiudono, l'archivio resta.
