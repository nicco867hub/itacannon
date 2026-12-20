# ItaCannon

Gioco arcade 3D non ufficiale. Gli avatar sono caricature procedurali di creator pubblici, senza affiliazione o approvazione.

## Avvio

Richiede Node.js 22.12 o successivo. Esegui `npm install` e `npm run dev`. Per la versione statica usa `npm run build` e `npm run preview`.

## Comandi

Spazio o clic per sparare e usare i flap. Su telefono e tablet tocca lo schermo per sparare e dare spinta. Usa il pulsante in alto per la pausa. Esc mette in pausa da tastiera. R permette di rigiocare a fine run. Record e obiettivi sono salvati nel browser.

## Audio

Gli audio sono inclusi in `public/assets/audio/`. La base jazz è originale del progetto e viene precaricata automaticamente all’apertura, prima della partita. Alcuni browser richiedono un’interazione per la riproduzione. Il pulsante della musica permette anche di giocare in silenzio. Il file `il-leone-intro.mp3` contiene i primi 31 secondi di `il-leone.mp3` e viene precaricato per il lancio immediato. Si rigenera con `node scripts/make-lion-intro.mjs`.

Il morso del panino combina estratti filtrati di [Eating pizza](https://commons.wikimedia.org/wiki/File:Eating_pizza.ogg) di ezwa, pubblico dominio, e [Eating something crunchy](https://commons.wikimedia.org/wiki/File:Eating_something_crunchy_(Gravity_Sound).wav) di Gravity Sound, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Pubblicazione

Abilita GitHub Pages con origine GitHub Actions nelle impostazioni del repository. Il workflow pubblica la build statica a ogni push su main.
