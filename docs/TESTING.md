# Testing guide (for AI agents and humans)

**One command decides if work is done:**

```
npm run check     # typecheck + all tests with coverage thresholds + production build
```

If `npm run check` fails, the ticket is not done. CI runs the same steps on every push and blocks deploys.

---

## 1. What exists today (keep it green)

| Layer | Files | What it proves |
|---|---|---|
| Schema & file loading | `src/schema/schema.test.ts` | Samples and fixtures load; newer/wrong/bad files are rejected with readable errors |
| Engine units | `src/engine/rng.test.ts`, `formula/formula.test.ts` | Seeded RNG and the formula language (parser, evaluator, static checker) |
| Engine core | `src/engine/core.test.ts` | Run creation, plain playthrough, input never mutated, DM-only actions |
| **Scenarios (behavior reference)** | `src/engine/scenarios.test.ts` | Every feature driven end to end on the showcase: beats, exploring, gates, altar, chalice pause/resume across a JSON save, encounters, poison, reactions, split/merge, wipe, lore, scatter, teleport, money, shops, DM dice |
| Breadth | `src/engine/coverage.test.ts` | Every Condition / Effect / Target type is described, summarized, evaluated and executed at least once |
| Validation | `src/engine/validate.test.ts` | One tiny adventure per problem type; samples have zero problems |
| **Fuzz / invariants** | `src/engine/fuzz.test.ts` | 350 random playthroughs (normal + DM mode) never throw and never break state; replays are deterministic |

Coverage thresholds live in `vitest.config.ts`. They are a **ratchet**: raise them when coverage goes up, never lower them.

---

## 2. Rules for every change

1. **Write the test first** for engine/schema changes. Reproduce a bug as a failing test before fixing it.
2. **New Condition / Effect / Target / Action type?** You must add it to:
   - the arrays in `coverage.test.ts` (describe + summarize + execute),
   - `walk.ts` (so validation and find-usages see its references),
   - `validate.ts` if it can be misconfigured,
   - `randomAction` in `fuzz.test.ts` if it's a player/DM action,
   - a scenario in `scenarios.test.ts` showing real use, and ideally the showcase sample (`/home/claude/gen/samples.py` generated it originally; now edit `src/templates/samples/showcase.adventure.json` directly and keep it valid: `schema.test.ts` + `validate.test.ts` will tell you).
3. **Never** delete or loosen an assertion to make a test pass. If an assertion is wrong, explain why in the commit message.
4. **Deterministic tests only.** Engine tests use fixed seeds and DM overrides (`dmForceRoll`) to force outcomes. Never depend on `Date.now()` or `Math.random()`.
5. **Fuzz failures are gold.** The failure message prints the seed and the full action list. Paste them into a new scenario test that replays the actions, fix the bug, keep the test.
6. **Schema change?** Bump the version, add a migration, add a fixture, test old fixture → new shape (see AGENTS.md).

---

## 3. Testing the UI (when UI tickets start)

### 3a. Component tests (every UI ticket)
- Add `@testing-library/react`, `@testing-library/user-event`, `jsdom` (dev deps) and set `environment: 'jsdom'` for `*.test.tsx` via `environmentMatchGlobs` in `vitest.config.ts`.
- Test components through the store: render with a store seeded from a sample adventure + `createRun(…, { seed })`, click buttons, assert the resulting `RunState`/log and what's on screen.
- Every interactive control needs at least one test that clicks it and checks the effect.
- Don't snapshot whole components (brittle). Assert on visible text and roles (`getByRole('button', { name: 'Continue' })`).

### 3b. End-to-end tests (ticket QA-01 — set up)
- Playwright is installed; config `playwright.config.ts` builds and serves `vite preview` on :4173. Specs live in `e2e/`.
- Run: `npm run e2e` (first time `npx playwright install chromium`; or set `PW_CHROMIUM=/path/to/chrome` to reuse a browser).
- Every spec fails on any page error or console error (`watchErrors`). Use `exact: true` / `{ exact: true }` labels — "Title" also matches "Adventure title".
- Covered today: home + theme toggle, DM play with undo and a forced roll, TV display sync, new from starter pack → add scenes → Ctrl+K → play, folders and nested folders, save slot round-trip, wizard-built logic + Test this.
- Required journeys (add as each becomes possible):
  1. **M1:** create an adventure (start → story → ending), reload the page (autosave works), export JSON, import it back, play it to the end.
  2. **M2:** open the showcase in DM mode, open the display window (second page in the same context), take a choice, confirm the display updates; arm a forced roll; edit HP live; save to a slot, reload, load the slot, continue.
  3. **M3:** build logic with the wizard (an `if` with a give-item), use "Test this block", fix a problem the problems panel reports.
- E2E tests run in CI only on `main` (they're slower); component tests run on every push.

### 3c. Visual check (UI tickets)
- After implementing a screen, take a screenshot (Playwright `page.screenshot`) at 1280×800 and at 390×844 (phone), and look at it before marking the ticket done: nothing overlapping, text readable, the TV display legible from across a room (≥ 28px body).

---

## 4. Manual playtest checklist (before each session with friends)

Run on the real device + TV:
- [ ] `npm run check` passes; the Pages site shows the latest commit.
- [ ] Problems panel: zero errors on your campaign (warnings reviewed).
- [ ] Play from the start to every ending once using "Play from here" for long branches.
- [ ] DM window + display window side by side: choices, rolls, prompts and lore cards appear on the display; DM-only info (odds breakdowns, log) does not.
- [ ] Force a success, force a failure, enter a physical dice value.
- [ ] Kill a character, check death/ghost handling, revive them.
- [ ] Save mid-session, close the browser, reopen, load, continue.
- [ ] Export the campaign JSON as a backup.
