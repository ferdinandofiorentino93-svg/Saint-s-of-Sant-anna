# Changelog 0.1.7

- Aggiunto backend Supabase con creazione stanza, ingresso tramite codice e azioni di partita autenticate.
- Aggiunto controllo server-side dei Punti Azione: 3 attacco, 3 difesa; massimo 2 abilità per lato; Rank Up 2 PA solo in attacco.
- Aggiunta alternanza attacco/risposta difensiva dopo ogni azione; Showdown solo dopo il passaggio di entrambe le parti.
- Tiro disponibile solo dopo Showdown vinto; dadi generati lato server.
- Aggiunta sincronizzazione autenticata via polling, senza esporre direttamente le mani private tramite SELECT/Realtime.
- Interfaccia online mostra PA, limite abilità, finestre d'azione, carte tattiche, Rank Up e abilità strutturate.
- Single player CPU non ancora migrato al nuovo flusso alternato PA: resta sul motore 0.1.6.
