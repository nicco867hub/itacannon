# Audit di sicurezza

Base esaminata `dab92a9`. Verifica del repository pubblico e della build GitHub Pages.

## Ambito

- HTML, CSS, sorgenti JavaScript, configurazione Vite, test, workflow, lockfile, documentazione e file pubblici.
- Cronologia Git raggiungibile nel clone locale. Sono stati esaminati 147 oggetti di tipo file in 36 commit con firme di credenziali note.
- Metadati testuali dei 16 file audio, cercando indicatori di email, percorsi locali e geolocalizzazione.
- Dipendenze bloccate e relativi avvisi pubblicati nel registro.

## Risultati

| Area | Esito |
| --- | --- |
| Segreti | Nessuna corrispondenza con le firme controllate |
| Dipendenze | `pnpm audit --json` ha restituito 0 avvisi |
| XSS | Nessun sink HTML dinamico o esecuzione di stringhe rilevato nei sorgenti |
| Rete | Le richieste osservate in Chromium sono limitate alle risorse del gioco |
| Dati locali | Record, obiettivi e preferenze sono conservati nel browser |
| GitHub Pages | Build statica, URL relativi e risposta HTTPS verificati |

## Protezioni

La build usa una Content Security Policy restrittiva. Il workflow blocca le azioni a commit specifici, non conserva le credenziali del checkout e installa le dipendenze senza script di installazione. È stato aggiunto un controllo dei segreti sui file tracciati prima dell’installazione. I test verificano anche le destinazioni di rete consentite.

## Limiti e rischi residui

- Le firme non rilevano ogni segreto offuscato o dato personale. La scansione dei metadati audio è euristica.
- I punteggi locali sono modificabili. Non sono presenti account o classifiche sul server.
- GitHub può registrare gli indirizzi IP dei visitatori.
- La CSP tramite meta non può imporre `frame-ancestors`. GitHub Pages non offre header personalizzati per questa protezione.
- Gli audio originali presenti nel repository sono scaricabili. Diritti e autorizzazioni per le registrazioni e le rappresentazioni dei creator richiedono una verifica separata.
- Gli avvisi delle dipendenze possono cambiare. Il test browser copre Chromium, inclusi viewport touch emulati. Safari e dispositivi fisici richiedono verifiche dedicate.
- L’audit non sostituisce un penetration test indipendente.

## Riproduzione

Esegui `pnpm run security:scan`, `pnpm audit --json`, `pnpm test`, `pnpm run build` e `pnpm run test:build`. Per il test browser imposta `CHROME_PATH` e avvia `node tests/browser-smoke.mjs` dopo la build.
