# Attivare il multiplayer — guida

Il multiplayer richiede un progetto Supabase gratuito o a pagamento. Non basta GitHub Pages perché due browser devono condividere uno stato partita sicuro.

## 1. Crea il progetto
1. Apri https://supabase.com/dashboard e crea un progetto.
2. In Project Settings → API copia **Project URL** e **anon / publishable key**.
3. Nel repository GitHub apri `config-v0.1.7.js` e inserisci URL e chiave pubblica nei due campi. La chiave anon/publishable è destinata al client; NON inserire `service_role`.

## 2. Abilita gli account
In Authentication → Providers verifica che Email sia abilitato. Per i test puoi disattivare temporaneamente la conferma email; prima di un uso pubblico è preferibile riattivarla e configurare le URL di redirect.

## 3. Collega GitHub alla distribuzione backend
Nel repository GitHub apri Settings → Secrets and variables → Actions → New repository secret e crea:
- `SUPABASE_ACCESS_TOKEN`: token personale generato nel dashboard Supabase.
- `SUPABASE_PROJECT_ID`: identificativo progetto (Project Settings → General).
- `SUPABASE_DB_PASSWORD`: password database scelta alla creazione del progetto.

Dopo aver salvato i tre Secrets, vai in Actions → **Deploy Saints multiplayer backend** → Run workflow. Il workflow applica la migration e pubblica le tre Edge Functions.

## 4. Prova
1. Apri `index-v0.1.7.html` dal sito GitHub Pages.
2. Registrati e accedi con un account.
3. Crea una stanza e condividi il codice con un secondo giocatore.
4. Il secondo giocatore apre il sito da un altro dispositivo/account, accede e inserisce il codice.
5. La partita si sincronizza tramite funzioni server autenticate.

## Sicurezza
- `SUPABASE_SERVICE_ROLE_KEY` resta nei Secrets/ambiente server Supabase. Non inserirla mai in `config-v0.1.7.js`, HTML o JavaScript del browser.
- La tabella `matches` non è leggibile direttamente dai client; le funzioni restituiscono una vista filtrata per giocatore.
- I dadi sono generati lato server.

## Nota
Il workflow `deploy-supabase.yml` richiede i tre Secrets sopra. Se GitHub Actions segnala un errore, apri l'esecuzione fallita e condividi lo screenshot: non incollare mai password o chiavi segrete nella chat.
