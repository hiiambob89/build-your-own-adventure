# AGENTS.md: rules for any AI agent working in this repo

You are implementing a planned project. **The plan is `docs/PLAN.md`. The product spec is `docs/SPEC.md`.**
When the spec and the code in `src/schema/` disagree, **the code in `src/schema/` wins** (it was finalized after the spec).

## Workflow
1. Do ONE ticket at a time, in order unless the ticket says otherwise. The ticket id goes in the commit message: `E-06: evaluate conditions`.
2. Read the ticket, its "Files" list, and the outline comments in those files BEFORE writing code. The outlines are the design; follow them.
3. Write the tests listed in the ticket, following **`docs/TESTING.md`**. A ticket is done only when **`npm run check`** passes (typecheck + all tests + coverage thresholds + build).
4. If a ticket is ambiguous or seems wrong, do NOT invent a design. Write the question at the bottom of `docs/QUESTIONS.md` and pick the most conservative option, then continue.
5. Never mark a ticket done with failing or skipped tests. Never delete or weaken an existing test to make something pass.
6. Tick the box for the ticket in `docs/PLAN.md` when it's done.

## Hard rules
- **Schema changes:** never change the shape of `Adventure` or `RunState` without (a) bumping the version constant, (b) adding a migration in `src/schema/migrations/index.ts`, (c) adding a fixture `src/schema/fixtures/<kind>.v<N>.json` and a test. Old fixtures are NEVER edited or deleted. *(Exception: while the app is unreleased, optional fields may be added to v1. Ask before anything else.)*
- **Engine purity:** `src/engine/**` must not import React, DOM APIs, `window`, `localStorage` or `Date.now()` (except `createRun`'s default seed). It must run in Node.
- **Randomness:** every random number in the engine comes from the `Rng` passed in the context (`ctx.rng`). Never `Math.random()`.
- **One reducer:** UI code never mutates `RunState`. Every change is an `Action` dispatched through `applyAction`. Only the engine writes the log.
- **No eval:** formulas are parsed by `src/engine/formula`. Never use `eval`, `new Function`, or a library that does.
- **Interpreter:** effect execution stays an explicit stack machine over `state.execStack` (pausable, serializable). Do not convert it to recursion.
- **Never throw on player/author mistakes at runtime.** Log a `system` or `warning` entry and no-op. Throw `EngineError` only for corrupted state.
- **Everything optional:** an adventure with only nodes and plain `goto` choices, zero characters, zero stats must work everywhere (editor, player, validation).
- **IDs** are `newId()` (nanoid). Never use array indices as identity.
- **Integers:** HP, stats after modifiers, amounts, counts and chance percentages are integers (truncate/floor as the outlines say).

## Code style
- TypeScript strict. Prefer small pure functions. Name things after the domain (choice, outcome, effect), not generic words.
- React: function components + hooks; Zustand for stores; no other state libraries. Keep components under ~250 lines; split panels.
- Styling: plain CSS / CSS modules using the variables in `src/index.css`. No CSS framework unless a ticket says so.
- Tests: Vitest, colocated as `*.test.ts`. Engine tests use fixed seeds and the sample adventures in `src/templates/samples/`.
- Keep user-facing text plain and short. Log messages are full sentences readable by players ("Mira takes 4 damage (10 → 6).").

## Testing
Read `docs/TESTING.md` before your first ticket. Key points: the engine is the game, so `src/engine/scenarios.test.ts` is the behavior reference;
`fuzz.test.ts` must stay green (it plays hundreds of random games and checks invariants); new logic types must be added to `coverage.test.ts`,
`walk.ts`, and the fuzzer; coverage thresholds only go up.

## Commands
- `npm run dev` · `npm test` · `npm run test:coverage` · `npm run typecheck` · `npm run build` · **`npm run check`** (all of it)
- Deploy: push to `main` → GitHub Actions builds and publishes to GitHub Pages (enable Pages → Source: GitHub Actions in repo settings).
