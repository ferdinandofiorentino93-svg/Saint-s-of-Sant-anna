# Saints of Sant'Anna — Build 0.1.7

Build statico GitHub Pages con backend multiplayer Supabase.

## Gioco online
- Stanze private con codice breve.
- Accesso tramite Supabase Auth.
- Stato partita gestito dalle Edge Functions (il browser non invia il risultato dei dadi).
- Sincronizzazione autenticata via polling; le mani avversarie non vengono restituite.
- Flusso azioni online: 3 PA offensivi, risposta difensiva con 3 PA, massimo 2 abilità per giocatore, Rank Up da 2 PA solo in attacco, passaggio alternato e Showdown dopo il doppio passaggio.
- Il tiro viene abilitato solo dopo Showdown vinto.

## Pubblicazione statica
Caricare nella radice del repository i file `*-v0.1.7.*`, mantenendo `index.html` della versione corrente. Aprire `index-v0.1.7.html` per la prova. Dopo il test si può promuovere questa pagina a `index.html`.

## Attivazione Supabase
Seguire `SUPABASE_SETUP-v0.1.7.md`. GitHub Pages da solo non può ospitare un server multiplayer: il progetto Supabase è necessario.

## Limiti dichiarati
La struttura multiplayer e i controlli server-side delle finestre/PA sono inclusi, ma la build va configurata nel progetto Supabase prima di poter giocare online. Le abilità senza regola strutturata nel catalogo non vengono inventate: restano non disponibili fino alla formalizzazione dell'effetto. Il single player CPU mantiene il flusso precedente 0.1.6; il nuovo flusso PA alternato è attivo nella partita online.
