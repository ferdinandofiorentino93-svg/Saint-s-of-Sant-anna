# Archivio e discrepanze — build 0.1.7

Questa build mantiene il catalogo e le definizioni delle carte della 0.1.6 senza riscrivere i testi originali. Le abilità per cui esiste una regola strutturata vengono presentate e inviate al motore; le abilità prive di formalizzazione non vengono trasformate in effetti arbitrari.

## Regole operative formalizzate in questa build
- 3 Punti Azione offensivi e 3 difensivi per turno.
- Ogni carta/azione ordinaria e abilità manuale costa 1 PA; Rank Up costa 2 PA.
- Massimo 2 abilità manuali per giocatore per turno.
- Il Rank Up è consentito solo in attacco e continua a richiedere le 2 sostituzioni previste dal motore esistente.
- Dopo ogni azione offensiva si apre una finestra di risposta difensiva. Dopo la risposta, la finestra torna all'attacco.
- Il passaggio allo Showdown avviene quando l'attaccante passa e, dopo l'ultima eventuale risposta, passa anche il difensore.
- Le abilità strutturate con finestra prima del tiro possono essere attivate dopo uno Showdown vinto, con risposta difensiva e ritorno alla finestra del tiro.
- Il tiro è consentito solo se l'attacco ha vinto lo Showdown.

## Multiplayer
Il backend Supabase gestisce le stanze, verifica l'identità dei partecipanti, valida la finestra e i PA, genera i dadi lato server e restituisce soltanto la mano del giocatore che richiede lo stato.

## Limiti noti
- La CPU single player usa i 3 PA e sceglie automaticamente le proprie azioni; non presenta la stessa alternanza manuale di due giocatori umani.
- Il multiplayer richiede progetto Supabase, migrazione SQL, Edge Functions e chiavi configurate secondo `SUPABASE_SETUP-v0.1.7.md`.
- Le abilità che non hanno ancora una regola strutturata nel catalogo restano non automatizzate.
- Non è stata eseguita una partita online reale con due account in questa sessione.
