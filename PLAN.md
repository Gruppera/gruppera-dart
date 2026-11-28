# GrupperaDart – plan och status

Nybygge som ersätter den tidigare forken av slopdarts. Ingen kod är
kopierad därifrån (den är GPL-3.0); allt är skrivet nytt efter
funktionsbeskrivningen. Koden är MIT.

## Byte till den nya appen – gjort 2026-11-28

Den gamla mappen heter nu `~/Projects/gruppera-dart-legacy` (repo
`Gruppera/gruppera-dart-legacy`). Spelare, historik och Practice är
importerade; testdatabasen från första dagen ligger i `data/backup-2026-11-28/`.

## Klart

- Monorepo-light: `core/` (spel + motor), `server/` (Hono, SQLite, SSE,
  tavelpollning), `web/` (React + Vite, PWA-manifest, wake lock).
- Spel: X01, Cricket, Around the Clock, Shanghai, Gotcha, Bob's 27, Practice
  (Free / Random number i cm, heatmap relativt målet).
- Vinst på vinnande pil, bust nollar hela rundan (och 1 kvar på double out),
  ångra pil för pil även efter vinst, redigera pil, mata in missad pil.
- Alla kast sparas med position och sikte; heatmaps på vinnarskylten, i
  historiken och per spelare med tidsreglage.
- Tavla under spel per enhet: Av / Tavla / Heatmap.
- Practice fortsätter per spelare, egen uppställning, nollställ med
  bekräftelse.
- Kommentator med samma klipp och regler som förut; bull känns igen oavsett
  vad tavlan kallar den. Effektljud ersatta med syntetiska toner.
- Historik (datum YYYY-MM-DD HH:mm), spelarstatistik, inställningar för
  tavla, ljud, kommentator och tema.
- Låtsastavla (`npm run board-sim`), import från gamla appen, generator för
  kommentatorsklipp, Docker + GHCR-workflow.

## Kvar att göra / idéer

- Testa på Android-tabletten och mot riktig Autodarts (särskilt bull- och
  missnamn – servern loggar varje nytt segmentnamn med `[board]`).
- Avgöra ElevenLabs-licensen om repot görs publikt (gratisplan = icke-kommersiellt).
- Importerade gamla matcher saknar vissa nyare statistikfält (t.ex. 100+).
