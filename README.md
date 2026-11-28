# GrupperaDart

A self-hosted darts scoreboard for the office. One server runs the match;
every tablet, laptop and phone on the network shows it live. Darts score
straight from an [Autodarts](https://autodarts.io) board, or by tapping the
on-screen board.

- **Games:** X01, Cricket, Around the Clock, Shanghai, Gotcha, Bob's 27 and
  Practice (free, or a random number each visit measured in centimetres).
- **Every dart is kept**, with where it landed: heatmaps on the winner
  screen, per match in history, and per player over any span of time.
- **A spoken caller** for every dart, visit totals, busts, wins and Practice
  targets.
- **Built for a tablet** in landscape, and usable on a laptop or a phone.
  Installable as an app (Add to Home screen) that keeps the screen on.

## Running it

Needs Node 24 or newer.

```bash
npm ci
npm run build
npm start              # http://localhost:3001
```

Set the board's address in **Settings** (for example
`http://192.168.1.50:3180`), or with `BOARD_URL` in `.env` (see
`.env.example`). Data lives in `data/gruppera-dart.sqlite`.

With Docker:

```bash
docker compose up -d   # http://localhost:8501
```

### Developing

```bash
npm run dev            # server on :3001 and Vite on :5173, both reloading
npm run board-sim      # a pretend board on :3180 to throw at with the mouse
npm run typecheck
```

### Moving over from the previous app

```bash
npm run import-legacy -- ../gruppera-dart-legacy/data
```

Brings in players, match history (with throws where they were kept) and
Practice progress. Safe to run again.

## How it fits together

```
core/      the board, the games and the match engine – plain TypeScript, no I/O
server/    Hono: runs the match, polls the board, stores to SQLite, streams over SSE
web/       React: renders whatever the server sends and posts actions back
scripts/   board simulator, legacy import, commentary generator
```

The server owns the match. `core/match.ts` is a pure reducer the server
applies to every action, from a screen or from the board; the result is
saved and pushed to every screen over server-sent events. Screens keep
nothing but their own preferences (board on or off, sound, theme).

Each game is one file in `core/games/` implementing `GameDefinition`
(`core/games/types.ts`). Nothing outside a game's file knows its rules, so
adding a game is a new file and a line in `core/games/registry.ts`. See
[AGENTS.md](AGENTS.md).

## Licence

The code is MIT – see [LICENSE](LICENSE). The commentary voice clips are
generated with ElevenLabs and are for **non-commercial use only**; see
[web/public/sounds/commentary/LICENSE.md](web/public/sounds/commentary/LICENSE.md).
