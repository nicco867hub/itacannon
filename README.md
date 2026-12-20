# ItaCannon

Gioco arcade 3D non ufficiale. Gli avatar sono caricature procedurali di creator pubblici, senza affiliazione o approvazione. Questa edizione pubblica usa suoni sintetici originali al posto delle registrazioni della versione locale.

## Avvio

Richiede Node.js 22.12 o successivo. Esegui `npm install` e `npm run dev`. Per la versione statica usa `npm run build` e `npm run preview`.

## Comandi

Spazio o clic per sparare e usare i flap. Esc per la pausa. R per rigiocare a fine run. Record e obiettivi sono salvati nel browser.

## Audio

La musica jazz e gli effetti di questa edizione sono sintetizzati per il progetto. Per rigenerare gli effetti esegui `node scripts/generate-public-audio.mjs public/assets/audio`.

## Pubblicazione

Abilita GitHub Pages con origine GitHub Actions nelle impostazioni del repository. Il workflow pubblica la build statica a ogni push su main.
