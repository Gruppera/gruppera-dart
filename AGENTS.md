# AGENTS.md

Notes for anyone (human or AI) changing this code.

## Verify

`npm run typecheck` after every change; `npm run build` before calling it
done. There's no test suite: try the change in the browser (`npm run dev`,
plus `npm run board-sim` for anything that touches the board), and say so
if you couldn't.

## The rule

**No game's rules outside its own file.** Nothing in `core/match.ts`,
`server/` or `web/` may check which game is running. If something needs to
behave differently per game, add a member to `GameDefinition` and implement
it in every game – that's what keeps the rule enforceable.

## Adding a game

1. Add its id to `GameId` in `core/games/types.ts`.
2. Write `core/games/<id>.ts` exporting a `GameDefinition`. `play()` replays
   a visit from its start over every dart so far; never make it incremental,
   since undo and editing a dart rely on replaying.
3. Add it to `GAMES` in `core/games/registry.ts`.

The home screen, setup, match view, history and player stats pick it up.

## Conventions

- `core/` has no I/O. The reducer gets the time and IDs from the server
  through `Env`.
- Client actions are checked once, in `parseClientAction`; past that,
  trust their shape.
- Comments say why, not what.
- Numbers are shown with a decimal comma (`decimal()` in `core/format.ts`).
- The board's segment names aren't documented. Recognise bulls with
  `isBull` / `isInnerBull`, never by comparing `name`.
