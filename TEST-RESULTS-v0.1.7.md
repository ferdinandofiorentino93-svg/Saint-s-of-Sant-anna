# Verifiche 0.1.7

## Test eseguiti
- [x] Sintassi JavaScript dei moduli browser principali.
- [x] Test locale: budget iniziale 3 PA, costo 1 per reclutamento/azione, costo 2 per Rank Up, blocco del sovraspendimento.
- [x] Test flusso online: azione attacco → risposta difesa → ritorno attacco.
- [x] Test flusso online: doppio passaggio prima dello Showdown.
- [x] Test limite massimo di 2 abilità per giocatore.
- [x] Test Rank Up vietato nella finestra difensiva.
- [x] Test abilità prima del tiro con finestra di risposta e ritorno alla fase tiro.
- [x] Controllo collegamenti HTML/CSS/JS e presenza delle Edge Functions e della migration SQL.

## Non ancora verificato
- Deploy delle Edge Functions su un progetto Supabase reale.
- Partita end-to-end con due account e due dispositivi.
- Configurazione Auth, Secrets GitHub e workflow Actions dell'utente.
- Completezza di tutte le abilità passive/reattive: quelle non formalizzate nel catalogo restano dichiarate come non automatizzate.

Il multiplayer non può essere dichiarato online finché non viene collegato e distribuito il backend Supabase.
