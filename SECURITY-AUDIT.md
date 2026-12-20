# Audit di sicurezza

Base esaminata `c76bdcb`. Ambito e risultati delle verifiche sul clone pubblico e sulla build statica.

## Ambito

- Sorgenti JavaScript, HTML, CSS, SVG, audio, documentazione, configurazioni, lockfile, test, script e workflow.
- Cronologia raggiungibile nel clone, 65 commit e 264 blob unici.
- Firme di credenziali note nei blob storici e nei file correnti. Controllo euristico di email, percorsi locali e indicatori GPS nei metadati audio.
- Avvisi del registro npm tramite `pnpm audit` e verifica delle revisioni delle azioni GitHub.
- Build e traffico osservato in Chromium desktop e con emulazione touch.

## Risultati e interventi

| Area | Esito |
| --- | --- |
| Credenziali | Nessuna firma riconosciuta nelle scansioni effettuate. |
| Dipendenze | Il registro non riportava avvisi per il lockfile esaminato. Vite è alla versione 7.3.8, che include la correzione di GHSA-p4f5-76q4-ffq7. |
| XSS e iniezione | Nessun sink di esecuzione dinamica o inserimento HTML non sicuro individuato nei sorgenti. I dati locali sono limitati e validati. |
| Rilascio | Eliminato il recupero di bundle eseguibili dal sito pubblico durante la build. La build genera SRI SHA-384 per JavaScript e CSS e autorizza il solo hash dello script nella CSP. |
| Rete | Il gioco richiede gli audio dal proprio sito, senza credenziali e senza seguire reindirizzamenti. Nessun servizio di analisi o account nel codice del gioco. |
| Audio pubblicati | La build include solo gli audio utilizzati. Le registrazioni originali restano nel repository e nella cronologia. |
| GitHub Pages | URL relativi, build statica e HTTPS verificati. Il workflow usa azioni fissate a commit, checkout senza credenziali persistenti, installazione senza script e permessi di pubblicazione limitati al job di deploy. |

## Privacy e rischi residui

- Record, obiettivi e preferenze sono conservati nel browser e possono essere modificati dal giocatore. Non esiste una classifica verificata dal server.
- GitHub può registrare indirizzi IP e altri dati di accesso secondo le proprie condizioni. Il gioco non raccoglie dati identificativi tramite codice applicativo.
- GitHub Pages non consente di impostare liberamente intestazioni HTTP. La CSP in meta non può applicare `frame-ancestors`; una protezione completa contro l'incorporamento richiede un hosting con intestazioni configurabili.
- La scansione delle credenziali e dei metadati è euristica. Segreti offuscati e informazioni personali non riconosciute possono sfuggire.
- Gli audio nel repository pubblico, compresi quelli non distribuiti nella build, restano scaricabili. Verificare i diritti sulle registrazioni e sulle rappresentazioni dei creator prima della diffusione. L'attribuzione dell'audio CC BY è indicata nel README.
- L'eliminazione della conservazione dei vecchi bundle può richiedere un aggiornamento della pagina a chi ha una scheda con HTML obsoleto durante un rilascio.
- Gli avvisi delle dipendenze possono cambiare. Il test Chromium non copre tutti i browser e i dispositivi fisici. È consigliata una verifica indipendente prima di aggiungere account o servizi sul server.

## Riproduzione

Eseguire `pnpm run security:scan`, `pnpm audit --json`, `pnpm test`, `pnpm run build` e `pnpm run test:build`. Per la prova browser impostare `CHROME_PATH` ed eseguire `node tests/browser-smoke.mjs` dopo la build.

## Riferimenti

- [Avviso Vite GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7)
- [HTTPS su GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https)
