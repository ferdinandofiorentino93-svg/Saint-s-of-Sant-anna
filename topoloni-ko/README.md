# Topoloni K.O. — Archivio online

Questa cartella contiene il lettore web del fumetto Topoloni K.O.

## Pubblicazione
La pagina è pensata per essere servita da GitHub Pages come sottocartella:
`/topoloni-ko/`.

- `index.html`: lettore e area autore.
- `chapters.json`: indice dei capitoli pubblicati.
- `content/`: immagini dei capitoli, organizzate per numero.

## Caricamento di un capitolo
1. Aprire il lettore pubblicato e selezionare **Area autore**.
2. Creare un token GitHub Fine-grained per il solo repository `Saint-s-of-Sant-anna`, con permesso **Contents: Read and write**.
3. Incollare il token nell'area autore, indicare numero e titolo e selezionare lo ZIP/CBZ con le tavole.
4. Le immagini vengono ordinate per nome (001, 002, 003…) e pubblicate in un unico commit.

Il token è usato solo nella memoria della pagina, non viene scritto nei file e viene cancellato quando si chiude l'area autore.

Il repository è pubblico: i capitoli caricati saranno pubblici. Non caricare materiale che non si ha il diritto di pubblicare.
