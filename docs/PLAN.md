# Build plan

**Goal:** Kaden runs a campaign for friends. He's the DM on his laptop; players watch a TV (or screen share) showing a clean display window. Everything is ordered so a real session is possible as early as possible. Multiplayer, sharing and templates are nice-to-haves.

> **Engine status (Dec 7):** the whole runtime engine is implemented and tested (54 tests): every E-*, F-*, ED-13 and ED-14 ticket is done,
> including features added after the first plan: **beats/slides**, **explore choices + `$stay`**, **once-only choices**, **gate display modes (incl. try-and-fail)**,
> **triggers** (DoTs, room hazards, global rules, tag decay), **lore** (journal, readable notes, scatter), **teleport / placeThing**, **currencies + shops**,
> **DM physical dice entry**. Validation (V-01..V-03) is done too, plus `walk.ts` (`findUsages` for the editor), a fuzz test and coverage thresholds. **Everything left is UI.** Testing rules: `docs/TESTING.md`. Public engine API: `src/engine/index.ts`.
> Behavior reference: `src/engine/scenarios.test.ts` (read it before building UI; it shows how every feature is driven).
>
> **UI status (Dec 7):** the whole **play side is built**: home screen (samples, saved adventures, import/export, continue, named saves), player screen
> (scenes + beats/Continue, actions vs Look around, pick-ups, narration, actor picker, party panel with use/give/read, groups/split, journal, shop,
> choose-target prompt), DM screen (force/enter rolls, force/skip encounters, jump, live HP/tag/item/money edits, undo/redo + Ctrl+Z/Y, named saves,
> filtered log), and the TV display window (BroadcastChannel sync, localStorage fallback). Component tests: `src/player/ui.test.tsx`.
> View logic lives in `src/player/viewModel.ts` (pure, testable).
>
> **Editor status (Dec 7):** usable editor at `#/editor`: React Flow canvas (main + encounter scenes, drag to connect = new choice, edges labeled ✓/✗/weights,
> problem outlines), scene panel (title/type/ending/text, beats, choices list, scene tags, shop, on-enter + triggers), choice panel (result goto/check/weighted
> with outcome editors, Stay here / Return to the path targets, kind/once/fromBeat/takenBy/ghosts/odds, gates + gate display + try-and-fail outcome, actor filter,
> effects, random encounter), library tabs for every list (validated JSON per entry + delete warns with usages; pools have a real form), settings form,
> live problems panel, autosave, undo/redo (Ctrl+Z/Y), Ctrl+S export, Play / Run as DM / Play from here. Tests: `src/editor/*.test.ts(x)`.
> **Visual logic (Dec 7):** effects, conditions, odds/modifiers and triggers are edited visually everywhere in the scene/choice/pool panels and Global rules
> (`src/editor/logic/`): readable sentence blocks, categorized "+ Add" menu, recipes, nested if/random/roll, "remember as", a target picker covering every
> target form, amount editor, "Test this" sandbox (`src/engine/sandbox.ts`), and a `{ }` JSON escape hatch on every field.
> Library entries have real forms now (incl. the visual reaction editor and triggers on tags/items/classes).
> **Next:** TH-01 theme, ED-23 folders, ED-09 forms, ED-17 reaction editor, ED-21 state dialog, P-02 polish.

Read `AGENTS.md` first. Do tickets **in order**. Each ticket: read the listed files' outline comments, implement,
write the listed tests, make `npm test && npm run typecheck && npm run build` pass, tick the box, commit with the ticket id.

Legend: **Files** = files to create/edit · **Tests** = what must be covered · **Done when** = acceptance.

Milestones:
- **M1** (end of Phase 2): a plain adventure can be built, saved and played on the live site.
- **M2 — First session** (end of Phase 4): Kaden can author scenes, characters, stats and items with odds-based choices, run them in DM mode, and show players a TV display window. (Effects and logic are typed as JSON until the wizard in Phase 6.)
- **M3 — Campaign-ready** (end of Phase 6): stats, items, tags, logic and the wizard; multi-night campaigns with save slots; problem checking.
- **M4 — Full engine** (end of Phase 8): random encounters, reactions, party splitting.
- After that: nice-to-haves.

---

## Phase 0: Scaffold (done)

- [x] **S-01** Vite + React + TS, Vitest, Pages workflow, folder layout.

- [x] **S-02** Schema (`src/schema/*`), zod validators, load pipeline + migrations, fixtures, tests.

- [x] **S-03** Seeded RNG (`src/engine/rng.ts`) + tests. Adventure index (`context.ts`). Hash (`hash.ts`).

- [x] **S-04** Sample adventures `src/templates/samples/{minimal,showcase}.adventure.json` (both validate).

---

## Phase 1: Minimum engine (plain adventures playable in tests)

- [x] **E-03 State helpers.** Files: `engine/state.ts`. Implement every function per outline (tags on all holders with runtime overlay + NaN tombstones, effectiveStat with passive item modifiers and clamping, hp/changeHp, inventoryOf/changeItem for shared vs individual, isDead/isGhost/livingMembers).
  Tests: `state.test.ts` (tag overlay & tombstone; passive modifier in shared AND individual modes; clamp to StatDef min/max; changeHp clamps 0..max and returns actual delta; changeItem never negative and deletes zero keys). Build a tiny `testkit.ts` in `src/engine/` exporting `makeCtx(adventure, partialState?)` for all engine tests.

- [x] **E-04 createRun.** Files: `engine/createRun.ts`. Per outline. Zero characters must work.
  Tests: minimal sample → one group at start, no characters; showcase → 3 characters with class stats, HP max from class, individual items (Osric has 2 potions + amulet, Brann has torch + thorn mail), tags merged; `startNodeId` and `stateOverrides` honored; same seed → identical state; `adventureHash` set.

- [x] **E-05 Targets: shorthands.** Files: `engine/targets.ts` (`resolveTarget` for everything EXCEPT select/choose → leave those calling `selectCharacters`/needsInput stubs). Dead exclusion rules per outline.
  Tests: each shorthand; 'initiator' falls back outside encounters; bestInGroup uses statHint; ref bindings; holders for game/currentNode/node/pool/entry.

- [x] **E-06 Conditions.** Files: `engine/conditions.ts` (`evaluate`; leave `formula` returning false + TODO until F-02). Quantifier rules; unknown ids → false.
  Tests: all/any/not with empty lists; each leaf type; quantifier any vs all; allInGroup forces all; health percent; health disabled → false; actorCount/actorsInclude.

- [x] **E-11 Interpreter core.** Files: `engine/interpreter.ts`. `pushEffects`, `runStack`, `executeEffect` for: addTag, removeTag, modifyTag, modifyStat, setStat, damage, heal, revive, giveItem, removeItem, transferItem, message, bind, gotoNode, endGame, `__enterNode` (stub `__resolveChoice` → E-13). Amounts: support plain numbers only for now (`evalAmount` stub → E-09; inline `typeof === 'number'` fallback OK until then). No reactions yet (leave a clearly marked hook call that's a no-op).
  Tests: each effect on characters and holders; zero targets logs skip; `as` binding visible after an `if` (add `if` minimal support now: then/else push); step cap prevents infinite loops; log messages readable.

- [x] **E-12 Death & settle.** Files: `engine/lifecycle.ts` (`afterSettle`). Per outline: death/ghost tagging with deathSeq, wipe → gameOverNodeId or status gameOver, pendingGoto, merge (implement merge here too), actor reset.
  Tests: damage to 0 → dead (+ghost when enabled); revive clears; wipe with and without gameOverNodeId; pendingGoto 'all'; two groups at same node merge, different returnStacks don't.

- [x] **E-13 Choices, node entry, applyAction skeleton.** Files: `engine/choices.ts` (`availableChoices`, `takeChoice` incl. `__resolveChoice` for `goto` only), `engine/lifecycle.ts` (`enterNode`), `engine/applyAction.ts` (full outline except provideInput/DM bits → stub with system log), `engine/interpreter.ts` (`__resolveChoice`). takenBy validation for 'one' and 'group' only (rest → E-21).
  Tests: **golden test**: play `minimal.adventure.json` start → right path → ferry → status 'ended' with endingNodeId 'town'; locked choice (enabledIf false) is listed but disabled and taking it logs + no-op; hidden choice not listed; input state never mutated (deep-freeze the input in the test); game over status rejects further actions.

## Phase 2: Core editor, player and storage (M1)

- [x] **P-01 Player store.** Files: `src/player/store.ts`. Zustand `{ adventure, run, past, future, dispatch, undo, redo, startRun }` per `player/README.md`. Undo stack capped at 200.
  Tests: `store.test.ts` dispatch/undo/redo with the minimal sample.

- [x] **P-02b Beats, explore, things lying around.** In PlayView: show slides up to `group.beat` (node text, then each reached beat's text) with a **Continue** button (`advanceBeat`) while `beat < beats.length`; split choices into **Actions** and **Look around** using `ChoiceView.kind`; list `placementsHere()` under Look around as "Pick up: <label>" (`takePlacement`); messages logged since the last move show as narration.
- [x] **P-02 Play view (plain).** Files: `src/player/PlayView.tsx` + CSS. Node title, text, choice buttons (enabled/locked with reason), "The End" screen with ending kind, restart button, a collapsible log list. Wire `#/play` route in `App.tsx` to play the adventure currently open in the editor store (or a sample picker if none).
  Done when: minimal sample fully playable in the browser.

- [x] **ED-01 Editor store.** Files: `src/editor/store.ts`. Holds `adventure`, `selection` ({kind:'node'|'choice'|'edge', id}), editor undo/redo (cap 100, coalesce text typing into one step per 1s), and named mutators: `setTitle, addNode(type, position), updateNode(id, patch), deleteNode(id)` (also removes choices pointing to it? NO: leave dangling refs; validation shows them), `addChoice(nodeId, toNodeId?)`, `updateChoice`, `deleteChoice`, `moveNode`. Every mutator sets `updatedAt`. Immutable updates.
  Tests: mutators + undo/redo.

- [x] **ED-02 Canvas.** Files: `src/editor/Canvas.tsx`. React Flow with nodes from `adventure.nodes` (encounter-entry nodes are NOT on the main canvas; they're edited in the pool editor ED-16). Edges: one per choice target (`goto.to`, check success ✓ / failure ✗, weighted outcome with weight label). `$return` targets draw no edge. Drag to move (→ `moveNode`), connect handle → `addChoice`, drop on empty canvas → new node + choice, Delete key deletes selection. Persist viewport in `adventure.editor.viewport`.

- [x] **ED-03 Node card.** Files: `src/editor/nodes/StoryNodeCard.tsx`. Colored by type (CSS vars), title, first line of text, choice count, badges: onEnter effects, gates (any visibleIf/enabledIf), encounter roll, allow-split, ending kind.

- [x] **ED-04 Node panel.** Files: `src/editor/panels/NodePanel.tsx`. Edit title, type (start/story/ending; switching to start demotes the old start to story with a confirm), ending kind, text (textarea), node tags (simple tag picker), choices list (reorder, add, delete, select).

- [x] **ED-05 Choice panel (basic).** Files: `src/editor/panels/ChoicePanel.tsx`. Label, resolution type switcher (goto/check/weighted) with target node dropdowns; for check/weighted show a plain number input for base chance/weights now (full chance editor in ED-12); showOdds override; ghostAllowed. Placeholder sections ("Conditions", "Effects", "Encounter roll") that say "coming in ED-10/11/16".

- [x] **ED-06 Editor layout.** Files: `src/editor/EditorView.tsx`. Three-pane layout: left = library tabs (empty placeholders for now + adventure settings later), center = canvas, right = selection panel. Top bar: title field, New, Open, Import, Export, Play (opens `#/play` with a fresh run), Problems count (placeholder until ED-15).

- [x] **ST-01 Autosave & adventure list.** Files: `src/storage/index.ts` (+ `adventures.ts`). Per storage outline: index, load/save adventure, debounced autosave, quota handling. Editor opens the last adventure on load; "Open" lists saved adventures; "New" → `createEmptyAdventure`; first launch offers the two samples.
  Tests: with a fake localStorage (`Map`-backed): save/load roundtrip, corrupted entry is reported not thrown.

- [x] **ST-03 JSON import/export.** Files: `src/storage/files.ts`. Export adventure (`<slug>.adventure.json`), import with error list UI, id-clash prompt (replace / copy with new id).
  Done when: export → import roundtrip yields an identical adventure (test the pure parts).

- [x] **D-01 Deploy check.** Push to main; confirm the Pages site loads at `https://<user>.github.io/<repo>/`, hash routes work, and localStorage persists. Fix any base-path issue. **Milestone M1.**

## Phase 3: Numbers: formulas, amounts, odds

- [x] **F-01 Formula parser.** Files: `engine/formula/index.ts` (+ `tokenize.ts`, `parse.ts` if you prefer). Grammar per header comment. Errors with position. Cache by source string.
  Tests: precedence, ternary, unary, calls, paths with dashes (`game.alarm-level`), aggregate calls (`actors.sum(STR)`), error positions for `1 +`, `max(1,`, `@`.

- [x] **F-02 Evaluator.** `evaluateAst` with `FormulaEnv`. Booleans as 1/0, div by zero → 0, rand via env.
  Tests: arithmetic, comparisons, logic short-circuit, functions incl. clamp, unknown function → warn + 0.

- [x] **F-03 Engine variables + checkFormula.** Files: `engine/formula/env.ts` (build `FormulaEnv` from ctx + scope), `checkFormula`. Wire `formula` into `conditions.evaluate`.
  Tests: every variable root from the header using the showcase run; binding names; `checkFormula` flags unknown stat/tag names with positions.

- [x] **E-09 Amounts.** Files: `engine/amounts.ts`; replace E-11's number-only fallback.
  Tests: number, range (seeded), percentOf current/max with rounding modes and the "min 1" rule, stat × multiplier, formula with `self`.

- [x] **E-10 Odds.** Files: `engine/odds.ts`. computeChance/modifierTotal/rollChance/pickWeighted incl. pendingOverride consumption and log breakdown.
  Tests: base+mods clamped to defaults and custom min/max; aggregate sum/avg/max/min; formula base; override success/failure/outcome; all-zero weights warning.

- [x] **E-14 Check & weighted resolution.** Files: `engine/choices.ts` (`__resolveChoice` for check + weighted, outcome text as message, outcome effects), `availableChoices` odds display.
  Tests: seeded showcase: lockpick check success and failure paths (find seeds for each); river weighted with DEX modifier; odds hidden vs shown vs DM mode.

- [x] **E-23 Text placeholders.** Files: `engine/text.ts`; use in PlayView for node text and message effects.
  Tests: names, bindings, enemy counts, `{= formula}`, unknown placeholder left as-is.

## Phase 4: DM mode + TV display (M2: first session)

- [x] **E-22 DM actions & permissions.** Files: `engine/applyAction.ts` (dmForceRoll, dmJump, dmEditState, dmSetMode, DM bypass of takenBy/gates with 'override' logs), `engine/permissions.ts`.
  Tests: each DM action; non-DM rejected; bypass logged.

- [x] **ED-08 Library: stats & tags.** *(Forms in `LibraryForms.tsx`, JSON toggle kept.)* CRUD tables; system tags read-only; tag kind/scopes/hasValue; "find usages" + delete-in-use warning via `findUsages()` from `src/engine/walk.ts`.

- [x] **ED-09 Library: classes, characters, items, enemies.** *(Forms in `LibraryForms.tsx`, JSON toggle kept.)* Forms incl. passive modifiers, consumable, onUse (uses ED-11 once available, JSON textarea before), starting items/tags.

- [x] **ED-18 Campaign settings panel.** All `CampaignSettings` fields with short help text.

- [x] **P-08 Journal.** Panel listing `discoveredLore` grouped by category, newest first; click to read. Note items in inventory get a **Read** button (`readItem`).
- [x] **P-09 Shop panel.** When `shopHere()` returns a shop: greeting, stock with prices (in the acting character's view, with haggling applied), remaining stock, Buy (qty) and Sell (if `buybackRate`), wallet / party purse display. Actions `buyItem` / `sellItem`.
- [x] **P-04 Party panel.** HP bars, stats (effective, with modifier tooltip), tags, inventory with Use / Give, acting character selector, dead/ghost styling.

- [x] **DM-01 DM layout.** Files: `src/player/dm/DmView.tsx`. Same PlayView plus side panels; route `#/play/dm` starts/continues the run in DM mode. Odds + breakdown always visible.

- [x] **DM-02 Force next roll / encounter / enter dice.** Toolbar control setting `pendingOverride`: success / failure / **enter a d100 value** (`rollValue`, for physical dice) / weighted outcome index / specific encounter entry / no encounter. Shows what's armed. When a check choice is about to be clicked, the DM view shows its chance next to a "Roll real dice" input.

- [x] **DM-03 Jump & take-as.** Node jump picker (search by title, option "run on-enter"); choice buttons in DM mode let the DM pick actors freely (any character/subgroup/group).

- [x] **DM-04 Live state editor.** Edit stats, HP, tags (any scope incl. game/node), items, group membership → `dmEditState`.

- [x] **DM-05 Log & undo.** Full log panel with filters (rolls, effects, overrides, reactions), roll breakdown expandable; undo/redo buttons (store stacks) + Ctrl+Z/Y.

- [x] **DSP-01 TV / table display window.** (Also show: slides with a big "…" while more beats remain, the Look around list, picked-up lore as a full-screen card, shop stock when a shop is open.)
  Files: `src/player/display/DisplayView.tsx`, `src/player/sync.ts`. Route `#/display`: a clean, player-facing view for a TV or screen share: big text, node title + rendered text, narration since the last move, the visible choices (non-interactive, or clickable if the DM enables "players click"), party HP bars and dead/ghost status, and the `pendingInput` prompt when it's for players. NO log, odds breakdowns, DM controls or editor chrome. Sync from the DM window with `BroadcastChannel('cyoa-run')` (same browser, second window dragged to the TV): the DM window posts `{ adventureId, run }` after every dispatch; the display renders it; on open, the display asks for the current state. Fallback: poll the autosave slot in localStorage every 500 ms if BroadcastChannel is unavailable. Button in DM view: "Open display window". Respect odds visibility rules (DM-only info never shown). Large-type CSS that reads from across a room (body ≥ 28px, high contrast, optional dark theme).
  Tests: `sync.test.ts` for message shape + the "request current state" handshake (mock BroadcastChannel).

- [x] **ST-02 Save slots.** Save/load named slots per adventure, autosave slot after every action, export/import save JSON, adventure-changed warning per storage outline.

**Milestone M2:** run a short session end-to-end: DM view on the laptop, display window on the TV, odds rolls, forced rolls, live HP edits, save mid-session and resume the next night.

## Phase 5: Logic engine

- [x] **E-15 Logic effects.** Files: `engine/interpreter.ts`: `if` (full), `random`, `roll`; bindings shared across nested frames.
  Tests: nested if→random→roll; `as` inside a branch visible after; showcase "Read the inscription" success/failure (seeded).

- [x] **E-16 Select targets.** Files: `engine/targets.ts` (`selectCharacters`, `filterCandidates`). All picks, `by` variants, count number/range, includeDead, filter with `self`.
  Tests: each pick strategy incl. firstDied/lastDied ordering, ties by party order, filter, range count (seeded).

- [x] **E-17 Choose targets: pause & resume.** Files: `engine/targets.ts` (needsInput), `engine/interpreter.ts` (pause, `frame.answer`), `engine/applyAction.ts` (`provideInput`). Auto-pick when candidates == fixed count. `resumeToken` = `String(state.seq)` at pause time.
  Tests: showcase chalice: takeChoice → status awaitingInput with candidates; other actions rejected while waiting; provideInput with wrong token/ids rejected; correct input → chain continues (random branch applies to the chosen character) and the choice's goto still happens afterwards; **serialize the paused state with JSON.stringify/parse and resume from the copy**.

- [x] **E-19 Story-moving effects.** gotoNode (last wins, applied after chain), endGame, triggerEncounter (calls E-18; stub until then).
  Tests: gotoNode inside onEnter and inside choice effects; two gotoNodes → last wins; endGame stops remaining effects.

- [x] **P-05 Input prompt.** Modal for `pendingInput` (choose N of candidates, prompt text); in DM mode shows who it's waiting on.

## Phase 6: Logic wizard and full authoring UI + problem checking (M3: campaign-ready)

- [x] **ED-12 Pickers: target, amount, chance.** Files: `src/editor/logic/{TargetPicker,AmountEditor,ChanceEditor,FormulaInput}.tsx`. TargetPicker offers shorthands in plain words ("the acting character", "everyone in the group", "a random party member", "let the player choose"...) plus select/choose sub-forms and "remember as". AmountEditor: Fixed / Range / % of HP / Stat × / Formula. ChanceEditor: base + modifier list + min/max + live preview vs the test party. FormulaInput: autocomplete names, inline errors via `checkFormula`.

- [x] **ED-10 Condition editor.** Files: `src/editor/logic/ConditionEditor.tsx`. Sentence-style rows ("[anyone in the group] [has item] [Holy Relic]"), AND/OR groups, NOT toggle, nesting.

- [x] **ED-11 Logic wizard + effect list.** Files: `src/editor/logic/{EffectListEditor,LogicWizard}.tsx`. Add-block flow per SPEC "Logic wizard" (pick block → who/what → how much → remember as). Indented sentence tree, drag to reorder, edit in place, copy/paste blocks (internal clipboard), categories field. Used for choice effects, outcome effects, node onEnter, item onUse, reaction effects.

- [x] **ED-13 summarizeEffect.** Files: `engine/interpreter.ts` (`summarizeEffect`) used by tree, badges, logs.
  Tests: one summary per effect type incl. nested.

- [x] **ED-14 describeCondition + locked text.** `conditions.describeCondition`; ChoicePanel shows auto text unless `lockedText` is set.
  Tests: summaries for each condition type.

- [x] **ED-05b Choice panel (full).** *(Logic fields are JSON until ED-10/11/12.)* visibleIf/enabledIf (ED-10), effects (ED-11), takenBy + actorFilter, encounterRoll (pool + chance), check/weighted full editors (ED-12), outcome effects and text.

- [x] **P-06 Choice UX.** Locked reasons, odds badges, actor picker when `takenBy` ≠ 'one' (checkboxes limited by min/max and actorFilter), narration messages since last move, combat-stub outcome picker.

- [x] **ED-21 Play from here.** Superseded by the **Test lab** (TL-01).
- [x] **TL-01 Test lab.** Editor-only test parties (`adventure.editor.testParties`: characters in/out, HP/stat/tag/item/money overrides, world tags, seed); start a test at any scene or *inside* an encounter (returns to a chosen scene); DM view shows a "Test run" banner with **what changed** (HP, stats, tags, items, money, world tags, journal) + Restart / Back to editor; test runs never write the autosave; **Simulate ×N** with random choices → endings %, deaths %, avg HP lost/end, tags gained, world tags. Engine: `src/engine/sandbox.ts` (`startTest`, `simulate`, `diffRuns`, `applyTestParty`). Right-click node → "Play from here": dialog to set seed, party state (HP, items, tags, game tags) → opens player with `createRun({ startNodeId, stateOverrides, seed })`.

- [x] **V-01 Graph checks.** Files: `engine/validate.ts` (+ `engine/walk.ts` generic `walkLogic`). noStart/multipleStarts/unreachable/cannotFinish/deadEnd/trappedLoop with the edge rules in the outline.
  Tests: one tiny adventure per problem; both samples produce zero errors.

- [x] **V-02 Reference checks.** brokenRef, returnOutsideEncounter, internalEffect, badFormula, chooseInCondition, unbound ref.
  Tests: one case each.

- [x] **QA-01 Test tooling for UI.** *(Component tests with RTL + jsdom are set up — see `src/player/ui.test.tsx`, using `// @vitest-environment jsdom` per file. Still to do: Playwright E2E in the repo.)* Add React Testing Library + jsdom (component tests) and Playwright (E2E) per `docs/TESTING.md` §3; one passing example of each; E2E job on main only. *(Done: Playwright in `e2e/smoke.spec.ts`, `npm run e2e`, runs in the deploy workflow. journeys: home/themes, DM play + undo + forced roll, TV display sync, new-from-starter → add scenes → Ctrl+K → play, folders collapse/expand. Also: save slot → reload → continue, wizard-built logic with Test this, nested folders. 8 journeys.)*
- [x] **ED-15 Problems panel.** Files: `src/editor/ProblemsPanel.tsx`. Debounced (300 ms) validation, count badge in top bar, click → select & center node, canvas outlines nodes with errors (red) / warnings (amber). Tooltip noting checks are structural only (gates ignored).

**Milestone M3:** Kaden can author a full campaign (characters, items, tags, gates, odds, logic via the wizard) and the problems panel catches broken paths.

## Phase 7: Random encounters

- [x] **E-18 Encounter insertion.** Files: `engine/encounters.ts`, `__resolveChoice` encounterRoll path, `resolveCombatManually` action.
  Tests (showcase): forest road roll hit → in an encounter, returnStack has 'forest-road'; `$return` comes back; enemy counts with torch (−2) and wolves-enraged (+2), floor 0; goblin chief only eligible after `fled-goblin-chief`; unique not repeated; nested encounter via triggerEncounter restores outer activeEncounter; DM override picks a specific entry / noEncounter; no eligible entries → continue normally; initiator = actors of the choice that triggered it.

- [x] **ED-23 Folders.** Visual folders on the canvas (`adventure.editor.folders`: name, color, collapsed, nodeIds, parentId for nesting). Select nodes → "New folder" (name it); rename inline; drag nodes in/out; collapse to one labeled box (edges to/from inside nodes attach to the box); color picker. Editor-only: no gameplay effect. *(Done: create from shift-/box-selection, rename, color, collapse to one box with edges re-routed, drag the folder to move its scenes, folder select in the scene panel. Nesting: folder from scenes that already share a folder goes inside it; "Inside folder" select in the folder panel; collapsing an outer folder hides its sub-folders; deleting a folder lifts its sub-folders up.)*
- [x] **ED-24 Beats & explore editing.** NodePanel: beats list (text, effects, showIf; reorder); ChoicePanel: kind (action/explore), once, fromBeat, target dropdown offers "Stay here" ($stay) and "Return to the path" ($return); gateDisplay (show reason / hide reason / hide choice / let them try and fail) + gateFailOutcome editor.
- [x] **ED-25 Triggers editor.** Trigger list editor (event, when, chance, every, maxFires, effects via the wizard) in: adventure settings (global rules), NodePanel, encounter entries, tags (+ decay countdown), items, classes.
- [x] **ED-26 Lore & scatter.** Library tab: lore entries (title, text, category); scatter rules (things → lore/item + label, rooms by list or tag, spread, chance); items get "Readable note" (text + lore link).
- [x] **ED-27 Currencies & shops.** Library tabs: currencies (name, symbol); shops (greeting, stock lines with price override / limited qty / visibleIf, price multiplier, price modifiers, buyback rate); items get Value; classes/characters get starting money; NodePanel gets "Shop here".
- [x] **ED-16 Encounter pool editor.** *(Pools tab with a form per entry + Edit its scene on the canvas.)* Library tab: pools → entries (weight, modifiers, eligibleIf, unique, tags, enemies with count/range and countModifiers, resolution). Each entry's node opens in a mini canvas or a focused node panel (its choices typically use `$return`, offered as "Return to the path" in target dropdowns).

## Phase 8: Reactions and party (M4: full engine)

- [x] **E-20 Reactions.** Files: `engine/reactions.ts`, hook calls in `interpreter.ts`. Built-in categories per interpreter outline.
  Tests (showcase): Amulet of Warding makes Osric un-pickable by a random curse (targeted) and blocks a direct curse once (consumed); Cleric Faith 50% block (seeded both ways); Undead bane halves necrotic damage; Thorn Mail damages effectSource; redirect; depth limit stops a reaction loop with a warning.

- [x] **ED-17 Reaction editor.** In item, tag and class forms: on / match (categories + effect types) / when / chance / do (block, change amount, redirect, run logic) / consume / priority.

- [x] **E-21 Party actions.** Files: `engine/party.ts`, takenBy 'some' and ranges in `choices.ts`, actorFilter, ghostAllowed.
  Tests: setActingCharacter rules; split only at allow-split nodes when partyMode allows; switchGroup skips all-dead groups; groups re-merge (E-12); transferItem rules; useItem potion heals self and is consumed; "Force the gate together" requires 2–3 actors and sums STR; ghost can take ghost-allowed choice only.

- [x] **P-07 Split groups UI.** "Split party" at allow-split nodes (pick who goes), group tabs to switch, reunion notice.

- [x] **E-25 Golden runs.** Files: `engine/golden.test.ts`. Scripted action lists through the showcase with fixed seeds, asserting final state snapshots (`toMatchSnapshot`) and key log lines. Include: altar with relic + a dead member (firstDied revived at 50%), altar without relic (everyone halved), chalice chosen target, split → separate paths → merge, party wipe → game-over node.

---

## Nice to have (do in any order once M4 is done; ask Kaden which first)

- [x] **TH-01 Theme: worn map / notes on a table.** Kaden's direction: the editor canvas looks like a worn map or a tabletop, and scene cards look like worn paper notes (torn/rough edges, slight rotation, pinned or taped, handwritten-style title font, ink-colored edges/strings for connections). Player/DM screens get a matching parchment look; the TV display stays high-contrast for readability. Keep everything CSS-variable driven with a plain theme toggle for accessibility. Check legibility at 80% zoom and in the TV display before marking done. *(Done: `src/theme.css`, `data-theme` on `<html>`, toggle in the header saved in prefs. Map canvas with grid + vignette, scenes as paper notes with a coloured top strip, ink edges with italic serif labels, parchment cards and serif reading text, candle-lit TV display. Left out on purpose: card rotation and torn edges (they fight React Flow's edge anchoring and hurt legibility).)*

- [x] **DSP-02 Display polish.** Fade transition between scenes; "roll" animation (number ticking to the result + success/fail flash) when a roll log entry arrives; dramatic ending screen per ending kind; fullscreen button; hide cursor after inactivity. *(Done, plus lore cards and the shop on the display. When odds are hidden the roll shows a die and ✓/✗, not the number.)*

- [x] **V-03 Quality warnings.** emptyBranch, zeroWeights, badChanceRange, tagScope, healthDisabled, targetedReactionNotBlock.

- [x] **DM-06 Confirm targets (optional setting).** When on, random/best/etc. target picks become a confirm prompt the DM can change before they apply (implement as converting select → choose with `by: 'dm'` and preselected candidates in the UI; engine change limited to a run-level flag `dmConfirmTargets` → add optional field to RunState v1). *(Done: `RunState.dmConfirmTargets`, action `dmSetConfirmTargets`, `PendingInput.preselected`. Only `select` targets in effects that can pause; only in DM mode. Test: `src/engine/confirm.test.ts`.)*

- [x] **ED-19 Recipes.** Files: `src/templates/recipes/*.json` + picker in the wizard: altar/sacrifice, trap (DEX roll or damage), shop (gold → item), locked door with fallback, blessing/curse (random), returning enemy (set game tag on flee + pool entry eligible on that tag). Inserting a recipe remaps ids and lets the author pick the items/stats/tags it references.

- [x] **ED-20 Test this block.** Button on any effect list: runs it against the "play from here" test party in a throwaway run with a chosen seed and shows the resulting log + state diff.

- [x] **T-01 Starter pack.** Files: `src/templates/starter.json` (stats STR/DEX/CON/INT/WIS/CHA, classes fighter/rogue/cleric/wizard, ~15 common items, statuses poisoned/stunned/blessed/cursed). "New from starter pack" + "Add from starter pack" per category (remaps ids on clash). *(Done: `src/templates/starter.library.json` incl. 4 ready characters; Home → "New from starter pack" (turns health on); Settings → Library files → "Add starter pack". Id clashes keep yours or replace yours; ids are never renamed so internal references stay valid.)*

- [x] **ST-04 Library export/import.** Export/import items, classes, enemies, pools, tags as standalone JSON lists (kind: 'library', own schemaVersion; add schema + migration scaffolding for it). *(Done: `src/schema/library.ts` (Library, extractLibrary, mergeLibrary), `loadLibrary` + `libraryMigrations` in migrations. Sections: stats, tags, classes, characters, items, enemies, pools, currencies, lore, shops. System tags are never exported or replaced.)*

- [x] **ED-22 Shortcuts & polish.** Ctrl+Z/Y (editor), Ctrl+S export, Ctrl+D duplicate node, search nodes (Ctrl+K), quota warning UI. *(Done: Ctrl+Z/Y/S existed; added Ctrl+D duplicate (fresh ids, internal refs rewritten), Ctrl+K scene search, storage-almost-full banner.)*

## Combat (done, Dec 7)

- [x] **CB-01 Round-based combat.** `src/engine/combat.ts`. Encounter entries with `resolution: 'combat'` + `combat` (CombatSpec: victory / optional defeat / optional flee with chance + `fledTag`, `enemiesFirst`, `intro`). Enemies spawn into `state.characters` with `enemy` set (no group) so effects, tags, reactions, triggers and DM overrides all work on them; removed at the end. Round: each living hero in the fighting group acts once (`combatAct`: attack / ability / defend / flee / item), then `__combatEnemy` per enemy, then `__combatRound` (fires afterChoice so statuses tick once per round). Hit = base + perStatPoint × (attack stat − defense stat), clamped (`settings.combat`). Defend halves incoming combat damage until the hero's next turn. Defeat outcome = full wipe → heroes wake at 1 HP; no defeat outcome = normal death/game over. Leaving the fight's scene any other way drops the fight. DM: `combatEndTurn`.
- [x] **CB-02 Abilities.** `adventure.abilities` (AbilityDef: target one/all enemies/allies/self, roll attack/custom/none, damage, effects with `target` binding, missEffects, usesPerCombat). Granted by classes, carried items, tags, enemies. Items can be weapons (`damage`, `attackStat`); enemies get `damage`, `attackStat`, `abilities`, `abilityChance`, `targeting`, reactions, triggers.
- [x] **CB-03 UI.** Fight panel on player/DM screens (target picker with hit % when odds are shown), TV display enemy health bars, editor: Abilities tab, fight editor on encounter entries (visual enemy list, outcomes), combat fields on items/enemies/classes/tags, Settings → Combat. Validation: unknown abilities, fight outcomes to missing scenes, fights without outcomes/enemies/health. Starter pack and showcase updated.
- Also fixed: encounters now close when a choice leads to a regular scene instead of "return to the path"; library forms crashed when opened (missing logic context).

## Procedural dungeons (done, Dec 7)

- [x] **DG-01 Dungeon scenes.** Any scene can carry `dungeon: DungeonConfig` (the editor's "+ Dungeon" button, or the checkbox in the scene panel). `engine/dungeon.ts` → `withDungeons(adventure, runSeed)` generates, per dungeon, N floors of rooms on a random-walk grid (plus loops): entrance, empty, monster (a fight encounter in a generated pool), treasure (search once: money + weighted loot), trap (spot roll vs best stat, else damage), shrine (heal once), stairs down, and a boss + exit on the last floor. Exits go to `exitTo` or a generated victory ending; floor 1's entrance can leave back to the dungeon scene. Room state = node tags dg-seen / dg-cleared / dg-sprung, floor = game tag dg-depth (no log noise for dg-* tags). Pure and cached; the run stores only its seed, so saves stay small and a dungeon is the same after a reload. `config.seed` = same dungeon every run. Themes: dungeon, crypt, cave, sewer (or custom description lines per room kind).
- [x] **DG-02 Standalone runs.** Home → "🏰 New dungeon run": the starter pack with the start scene as a 3-floor dungeon (boss: bandit + 2 goblins), opened on its settings. Play → Enter.
- [x] **DG-03 Map.** DM screen: the whole floor, dim where unexplored. Player screen and TV: explored rooms plus doorways out of them (fog of war). Icons for room kinds; cleared fights show ✓.
- [x] **DG-04 Wiring.** Player store keeps `source` (as authored) and `adventure` (generated for this run); test lab + simulator generate too, and the simulator now fights. Validation understands dungeon scenes (no choices needed, exitTo is an edge, refs checked, config sanity). Tests: determinism, connectivity, room counts, generated content validates, map reveal, fights clear rooms, 60 random dungeon runs in the fuzz suite; E2E "dungeon run".

## Phones / LAN play (done, Dec 7; Kaden's answers)

- [x] **M-01 Transport.** `src/net/transport.ts`: Trystero (WebRTC, matchmaking over public Nostr relays, room password = code, lazy-loaded chunk), `?net=local` BroadcastChannel transport for tabs (tests, E2E, solo tryouts), in-memory hub for unit tests. Works from GitHub Pages.
- [x] **M-02 Host.** `src/net/host.ts`: the DM's browser owns the game (usePlayer), serves `welcome` (playable adventure + trimmed run + lobby) and broadcasts `state` after every change. Room code (6 chars) + QR + copyable link in the DM panel (`HostPanel`).
- [x] **M-03 Roles.** Phones claim unclaimed characters; the DM can reassign or remove players. `permissions.ts`: players act only for their own characters (fights, items, shop, giving, answering prompts when it's their character's call); slides, DM tools and undo stay with the DM.
- [x] **M-04 Phone screen.** `#/join/CODE` (`JoinScreen`): name → pick a character → scene, narration, choices your character can take, your turn in fights, your sheet, shop, dungeon map. Reconnects keep the claim (stable client id).
- [x] **M-05 Group choices.** Anyone can propose; the DM approves/rejects from the panel ("Players' choices need my OK", on by default; off = applies at once). One open proposal per player; proposals clear when the scene changes; a player can take theirs back.
- Kaden's answers: phones show own sheet + scene + own choices; TV stays optional; propose + DM approval; pick from unclaimed, DM can reassign. Not done (Kaden's #4 left at default): private DM→player messages.
- Untested from the sandbox: real internet relays (blocked here). Verified: the Trystero path starts and reports relay errors; the full protocol over the tab transport (E2E) and the in-memory hub (unit).

## Share by link (done, Dec 7)

- [x] **SH-01** `src/share/link.ts`: adventure JSON → deflate-raw (built-in CompressionStream) → base64url in the hash (`#/s/1.<data>`, never sent to the server; "1." = format version). Viewport and test parties are left out. Showcase ≈ 11 k characters.
- [x] **SH-02** Editor toolbar "🔗 Share": link, length, copy; warns past 30 k characters (some chat apps cut links). `#/s/…` opens a preview (title, description, size, problems) with Run as DM / Play / Save / Save and edit. Saving never overwrites a different local adventure with the same id (makes a "(shared copy)"). Damaged or cut-off links explain themselves. Tests: round trip, damaged links, link parsing; E2E "share link".

## Later list, built (Dec 7, "keep going")

- [x] **PM-01 Private messages.** DM → one phone and phone → DM (`whisper` / `note` messages). Never broadcast, never in the run or the TV. DM: "🤫 Private messages" in the hosting panel (unread count); phone: banner "The DM tells only you…" + thread.
- [x] **PC-01 Player-made characters.** `addCharacter` action (DM any time; players when `settings.allowPlayerCharacterCreation`): class base stats + `creationPoints` bonus points (default 3, capped by stat max), class items/money/tags/HP via the shared `buildCharacter`. "➕ New character" on the play/DM screens; "➕ Make a new character" on phones (host makes it and claims it for that phone). Adventures may start with no premade characters.
- [x] **RT-01 Rich text.** `RichText` (safe Markdown subset, React elements only): headings, **bold**, *italic*, lists, quotes, links (https only), images (https or data:image). Used for scene slides, endings, journal, TV, readable-note messages. Editor: formatting hint + "🖼 Insert image" (shrunk to ≤720 px WebP/JPEG in the browser) on scene text, beats and lore. Validation warns when inline pictures pass ~400 KB.
- [x] **RT-02 Conditional text.** `{if <formula>}…{else}…{end}` (nests; formulas as everywhere else). Validation checks the formula and that if/end pair up.

## Mini-games and Undertale-style fights (done, Dec 8)

- [x] **MG-01 Mini-game effect.** `{type:'minigame', game, player?, label?, success, failure?}` pauses the chain (`pendingInput.kind = 'minigame'`, with a seed so every screen builds the same puzzle) until a `minigameResult` arrives. Only the phone that controls that character (or the DM) may answer. Six games in `src/minigames/` (pure seeded logic in `logic.ts`, tested): **dodge** (Undertale bullet box; keys or drag; rain/sweep/sides/aimed/spiral), **timing** (stop the needle), **memory** (4 pads), **slide puzzle** (always solvable), **lights out** (always solvable), **riddle** (forgiving answer matching). Every game but dodge has Give up; the DM can always Pass/Fail.
- [x] **MG-02 Where it shows.** On the phone of whoever controls the character; the DM screen shows "X is playing … on their phone" with Pass/Fail (dodge: hits taken). Unclaimed character or no phones → plays on the main screen. TV shows a banner.
- [x] **MG-03 Undertale-style fights.** Fight style "Dodge": each enemy attack is a dodge round for the hero it targets (damage per hit, halved when defending). Enemies get ACT options (raise or lower mercy, optional effects) and a spare threshold; heroes can 💬 ACT and 🕊 SPARE (yellow when ready); all enemies spared → the fight's 🕊 Pacifist outcome.
- [x] **MG-04 Editor + sample.** Logic wizard "Play a mini-game" (per-game settings), Fight style + Pacifist outcome, enemy "Undertale-style" section (ACTs, spare threshold, dodge settings). New sample **The Funhouse**: six booths and the Ringmaster boss. E2E: Funhouse to the pacifist ending; mini-game on a phone.

## Polish + LAN host (done, Dec 8)

- [x] **PO-01** Friendlier roll lines; phone requests as a pinned banner (chime, tab count); relay editable while hosting; editor toolbar/minimap/auto-pan, double-click and drag-to-empty to add scenes; play keys 1–9 / Space, colored odds, scene fade, "tap to choose who acts".
- [x] **PO-02** Formulas: `and` `or` `not`, `visits.<scene>`, `turns`; live-checked formula fields with a cheat sheet.
- [x] **LAN-01** `lan/server.mjs` + `lan/build.mjs` → `dist/adventure-host.mjs` (one file, app embedded, Node 18+). `lan` transport (SSE + POST) picked automatically when the host serves the page; join QR points at the computer's LAN address. E2E runs the real host with the internet blocked.
- [x] **LAN-02** Phones rejoin by themselves after a reload or a dropped tab (same room within 8 h); Leave button.

## Vesper House sample (done, Dec 10)

- [x] **VH-01** New sample "Vesper House": a haunted house, not a dungeon. Stats Nerve / Wits / Heart; felt-not-shown dread and clock (game tags, quiet clock); 3:00 AM rewind loop (third rewind traps you); shifting upstairs hallway (weighted) and a room that isn't on the blueprints; Polaroid (film) and cassette recorder (random voices); diary pages scattered; rooms change on revisits (visits.*); five mini-games; a mercy finale where ACT options appear only with the matching memory; five endings. Play tests reach every ending; 40 seeds of perfect play reach "Laid to rest".
- [x] **VH-02** Engine/editor: enemy ACT `when` (condition), tag `quiet` (no log lines), adventure `mood` ('haunted': dark candlelit look on DM screen, phones and TV), pacifist outcomes count for reachability, random-rule rolls are DM-only.
- [x] **SC-01** Secret choices + typed commands: a choice can be secret (players don't see it; the DM sees it marked) with trigger words. A "Try something…" box matches forgivingly (synonyms, stop words, plurals); on phones the typed text goes to the DM as a proposal, and a no-match arrives as a free-form request the DM answers "Nothing happens" or dismisses. Optional "stays found". Vesper House has seven secrets.
- [x] **SC-02** Mini-game start timing: right away / when the player taps Start / when the DM starts it. Fight dodge rounds wait for Start; Vesper's flying plates wait for the DM. A DM tool used mid-game no longer replaces the puzzle.
- [x] **BR-01** Branching on the map: a choice that can end up in more than one place (if/otherwise go-tos in its logic, a check, random outcomes, "Depends on…" rows, encounters) is drawn as a stem to a ◇ fork, then one labelled arrow per destination. A go to in a choice's logic now replaces where the choice goes (the main result's scene is no longer entered on the way). New result type "Depends on…" (`branch`: if → scene rows, first true wins, then otherwise); warning when a row has no condition.
- [x] **TG-01** Tag starting value (`start`): the world and/or every character begin the run with the tag (and its number).
- [x] **IN-01** Inspect pop-ups: a choice that stays here can have a description (goto `text`); taking it shows a card with Back on the DM screen, phones and the TV. Any outcome text that stays here pops up the same way. Outcome text now fills in {formulas} like messages do.
- [x] **HT-01** Scene `hideTitle`: players, phones and the TV don't see the title; the DM sees it marked "hidden from players".
- [x] **KW-01** Trigger words field keeps commas while typing (several phrases), shows each phrase as a chip, and explains how Requirements / Effects / Depends on apply to typed commands.
- [x] **KW-02** Typed command groups (`commands` on a choice): each has its own trigger words, an optional condition, and its own result (scene, pop-up text, effects). The map draws a branch per group that leaves; the DM sees them as a ⌨ badge.
- [x] **TG-02** Tag type On/off vs Number in the editor; on/off tags start on/off and read "is on / is off" in conditions. New effect `toggleTag` ("Flip a tag": on ↔ off, a number 0 ↔ 1).
- [x] **CH-01** Choice `afterEffects` ("After the result (before arriving)"): runs once the destination is decided, whichever way it went.
- [x] **TG-03** Tag checks offer "is on / is off" for every tag (on = has it or its number isn't 0); on/off tags show only those; map labels read "is on/off". "Add a tag" only shows a value for number tags.
- [x] **UP-01** "A new version is out — Reload" notice: the build writes version.json; open pages check it every 90 s and when the tab comes back.
- [x] **LD-01** Adventures never get stuck unopenable: blank references (not picked yet) are allowed and reported by the validator; loading repairs a bad value inside a scene (rounds/clamps numbers, else drops the smallest bad piece, never a whole scene/tag/item/character) and Home says what it changed; if it still can't load, Home shows why and keeps Export (as saved) and Delete. Values that would block loading show as errors in the editor's problems list. Home no longer crashes on a list entry without a date.
- [x] **WH-01** Whisper effect: text only the target character's player sees (pop-up \"For X only\"); everyone else sees a cover line (`{whisper.name}`); the TV sees neither; the DM sees both. Pop-ups queue (Back shows the next). Typed command groups log what was typed and title their pop-up by it.
- [x] **PF-01** Platformer mini-game (`platform`): tile levels ('#', '^', 'S', 'G'), keyboard and on-screen ◀ ▶ Jump, lives, damage per fall, optional time limit. Level builder in the mini-game settings (paint tiles, resize, Try it) with a solver that says whether the level can be beaten. Riddle answers field keeps commas while typing.
- [x] **CL-01** The Crimson Labyrinth (Kaden's adventure, `src/templates/projects/`, generated by `tools/generate-crimson-labyrinth.py` from his original): keys, chest, two orb rooms, courtyard, ledges platformer, merchant quest (hand over / lie), trial riddle, altar revive with whisper, two holes, split. Every route is played in `labyrinth.test.ts` and in the browser in `e2e/labyrinth.spec.ts`.
- [x] **RD-01** Choices can reveal where they lead once the party has been there (`revealDestination`: "→ scene" under the label; `visitedLabel`: a different label). Respects hidden titles for players. Labyrinth courtyard paths no longer name their destination; orb room titles hidden from players; merchant scene titled neutrally.
- [x] **UI-01** "Use an item" choices (`useItem`): players pick anything they carry; rows by item or item tag decide what happens (optionally used up); anything else → "Nothing happens" (or your own). Works on phones and through DM approval; each row is an arrow on the map. Labyrinth: vines in the whistling tunnel (blades cut; the powder works but blows back), no "use powder" buttons, Rook and Wren carry a sword and a hatchet.
- [x] **CL-02** Labyrinth: the wooden structure (7 rooms past the cavern), phantoms that appear at random in its rooms (30% on entering, until 4 are destroyed; the room you return to is safe), glow warnings, keep still / back away / fight; ordinary weapons pass through (enemy reactions), the encrusted sword from the well destroys them; fleeing usually works but can get you hit. Validator: encounters a global rule drops in count as returning to the map. Enemy reactions are logged by their own name.
- [x] **CL-03** Labyrinth: a 4×4 trapped maze past the structure (identical rooms, titles hidden from players; scratch marks remembered in the text; six different traps, spotted on entry or searched out; skeleton with a healing flask; a warning at a dead end), then the red pillar: crimson orb opens the way to the ending, blue orb harvests everyone.
- [x] **BF-01** Multi-stage Undertale-style bosses: enemies get `stages` (at an HP threshold it changes form: pop-up text, new name, new dodge patterns/damage/lines/spare threshold, optional heal; a hit can never skip a stage) and `lines` (what it says each turn). ACTs can be limited to stages. Fights can use a strike bar (`attack: 'timing'`: a needle sweeps once, press near the centre; 8–92% scales damage, dead centre is a critical, running off the end misses) — works with keyboard, click and tap. New dodge patterns: ring (expanding ring with one gap), walls (two walls with gaps), bounce (a ricocheting orb). A keyboard-limited dodge bot proves every pattern and every boss stage survivable. Labyrinth: a basin that heals once, then the Warden (3 forms, 60 HP) before the pillar; spare it (pacifist), or beat it; losing wakes you at the basin, refilled. Simulated players: ordinary play wins every time, careless play mostly loses. Also: groups merging during a fight no longer orphan the fight.
- [x] **BF-02** Boss rework after Kaden's playtest ("one stage, a slog, uninteresting", and the DM could walk past it): new dodge mechanics — warned spears (`lances`), the blue soul (`soul: 'blue'`: gravity, jump, hold for higher; touch pad on phones) with floor/ceiling `bones`, blue/orange bars (`colors`: blue hurts only if you move, orange only if you stand still), a smaller box that can close in during the round (`box`, `shrinkTo`). Enemies and stages get `attacks`: a scripted sequence, one per turn, each with a warning line shown in the log and above the box. The Warden: 54 HP, three forms with their own attacks (spears → blue soul and bones → closing box with blue/orange), about 6 rounds / 2 minutes for an ordinary player; no route past it (the slope leads to the ring until it's beaten or spared, then straight to the pillar). Dodge bot handles every mechanic; every Warden attack is proven survivable.

- [x] **CL-04** Labyrinth: the maze is gone (Kaden didn't like it). The structure's exit stair leads straight down to the basin, then the Warden, then the pillar. Removed with it: the traps, scratch marks, the skeleton's flask.

## Later (not planned in detail; ask Kaden before starting)


Everything planned so far is built (incl. Dec 7: optional TURN relay in the hosting panel, sent to phones inside the join link; the editor is loaded on demand, main bundle 975 → 612 KB). Ideas noticed along the way:
- **Mini-game level builder (Kaden, Dec 8):** a rudimentary editor for mini-game content: draw your own dodge patterns (bullet emitters, timing), set a slide-puzzle picture or a fixed lights-out layout, maybe simple maze/platform rooms. Saved in the adventure library and referenced from the minigame effect.
- **2D dungeon rendering (Kaden, Dec 8):** optional, off by default (text stays the default). A setting on the dungeon node/run (or campaign-wide) that draws the generated map top-down: DM picks floor/wall textures (tilesets), hall width, room size ranges, maybe lighting/fog of war. Players see their position on the TV/phones; movement still goes through choices.
- **Characters that carry over** between adventures (a campaign of several adventure files).
- **Sound:** ambient tracks per scene and dice sounds on the TV.
