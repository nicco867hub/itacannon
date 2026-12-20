# Audit di sicurezza

Data 19 dicembre 2026. Base esaminata `b37c148`.

## Ambito

Sorgenti, HTML, CSS, configurazione Vite, lockfile, workflow, file pubblici e tutti gli oggetti raggiungibili dalla cronologia Git locale. Il controllo dei segreti usa firme di credenziali note e assegnazioni sospette. Non garantisce l’assenza di segreti offuscati. Per i file audio sono stati controllati anche indicatori testuali di percorsi locali, indirizzi email e coordinate.

## Interventi

- Sostituito l’inserimento HTML dinamico con nodi DOM e testo.
- Gestiti storage bloccato, valori non validi e scritture fallite. Record e preferenze restano locali.
- Rafforzata la Content Security Policy della build. Script e stili esterni devono provenire dall’origine del sito.
- Bloccate le versioni delle azioni GitHub tramite commit SHA. Il checkout non conserva le credenziali. Il workflow esegue test e audit delle dipendenze.
- Escluse dalla build tre registrazioni non utilizzate. I file originali restano nel repository.

## Verifiche

`pnpm audit --json` non ha segnalato vulnerabilità note nel lockfile al momento del controllo. La build Vite, i test Node e la verifica degli URL relativi sono riusciti. Il test Chromium headless ha verificato apertura dei pannelli, avvio, lancio, flap, storage bloccato, richieste HTTP e violazioni CSP.

## Rischi residui

- I punteggi locali sono modificabili dal giocatore. Non esiste una classifica autenticata.
- GitHub può registrare indirizzi IP dei visitatori per ragioni di sicurezza.
- GitHub Pages non consente al progetto di impostare liberamente header HTTP come `frame-ancestors`. La CSP via meta non protegge dall’incorporamento in frame.
- Le registrazioni presenti nel repository sono pubblicamente scaricabili. La titolarità e le autorizzazioni per tutti gli audio e le rappresentazioni dei creator richiedono verifica separata.
- Il controllo automatico delle dipendenze rileva solo avvisi già pubblicati. Restano necessari aggiornamenti periodici e protezione degli account GitHub.
- Il test browser copre Chromium e i percorsi indicati. Non sostituisce un penetration test indipendente.

## Verifica dei comandi touch

I tocchi usano Pointer Events e ignorano i controlli dell’interfaccia. Non sono stati aggiunti servizi esterni o dati persistenti. I test Chromium includono lancio, flap, pausa e ripresa su viewport telefono e flap su viewport tablet emulati. La compatibilità su dispositivi fisici, in particolare Safari iOS, richiede una verifica separata.
