> **Note:** this is the original product spec/handoff. The finalized data model lives in `src/schema/` and **wins wherever it differs** from this document: effects, conditions and targets use a `type` discriminator (`{ "type": "addTag", ... }`) instead of single-key objects, the selector filter uses the `self` target, and a few fields were added (internal effects, encounterStack, answer, joinOrder/deathSeq).

# Handoff: Choose-Your-Own-Adventure Builder (GitHub Pages)

## Your job (read first)

You are the **planner**. Do not implement. A cheaper model will build this from your plan, so your output has to be specific enough that a weaker model can't go wrong.

Produce:

1. **Architecture doc**: stack, folder structure, the state/action model, how the editor, player and validator share code.
2. **Complete TypeScript schema** (`src/schema/*.ts`) for the adventure file, run/save state, conditions, effects and actions, plus matching zod validators. This is the most important thing you hand over. Use the draft below as a starting point and tighten it up.
3. **Ordered ticket list**: small tickets (one concern each, roughly under 300 lines changed), each with files touched, interfaces used, acceptance criteria and test cases. Order them so every phase ends with something that runs.
4. **Deviations and open questions**: anything you changed from this doc or couldn't decide. List these explicitly. Don't settle them silently.

Ask the owner (Kaden) before deviating on anything marked **DECIDED**.

---

## Product summary

This is a graph-based choose-your-own-adventure **builder** plus a **player**, deployed as a static GitHub Pages site.

- **Mode 1 (build now):** a single device. You author an adventure in a node-graph editor, then play it either in **normal player mode** or in **DM mode**, where a DM has full control over the run.
- **Mode 2 (later, design for it now):** multiplayer rooms. The first version is **LAN-hosted**: Kaden runs a local server and people on his Wi-Fi join. An optional DM is the admin.

Guiding rule: **every feature is optional.** An adventure made only of nodes and plain choices, with no stats, items, tags or probabilities, must work with zero configuration.

---

## Stack (DECIDED unless you have a strong reason)

- Vite + React + TypeScript
- `@xyflow/react` (React Flow) for the graph editor
- Zustand for app state
- zod for schema validation and migrations on load
- Vitest for tests
- A seeded PRNG (e.g. mulberry32), so every random roll goes through one injectable RNG
- GitHub Actions deploying to GitHub Pages
- Desktop first; mobile only needs to be usable as a player, not as an editor

---

## Core architecture requirements

### 1. All run-state changes go through one reducer (DECIDED)

Every gameplay change (taking a choice, a roll result, an effect being applied, a DM override) is an **Action** passed to a pure function `applyAction(state, action, rng) → { state, logEntries }`.

This one design choice gives us:

- **DM undo**: keep a stack of past states
- **The DM action log**
- **Save/load**: the state is plain JSON
- **Mode 2**: the server runs the same reducer and holds the authoritative state; clients send actions
- **Testability**: seeded RNG plus pure functions

Engine code (`src/engine/`) must have **no React or DOM imports**, so it can later run in Node for the LAN server.

Folder layout (suggested):

```
src/
  schema/      TS types + zod schemas + migrations/ (one file per version step) + fixtures/
  engine/      applyAction, conditions.ts, effects.ts, odds.ts, encounters.ts, party.ts, validate.ts, rng.ts
               (pure; no React/DOM; runs in Node)
  editor/      React Flow canvas, custom node components, side panel, library panels, validation panel
  player/      normal-mode UI, DM-mode UI (overlay/panels on top of the same player view)
  storage/     localStorage autosave, save slots, JSON import/export, load → migrate → validate pipeline
  templates/   starter pack JSON
server/        LAN multiplayer (later): http static + ws, imports src/engine
```

Action types (minimum; finalize in the schema):

```ts
type Action =
  | { type: 'startRun'; adventureId: string; seed?: number; startNodeId?: string; initialState?: Partial<RunState> } // 'play from here'
  | { type: 'setActingCharacter'; characterId: string }
  | { type: 'takeChoice'; choiceId: string; actingCharacterId?: string }
  | { type: 'useItem'; characterId: string; itemId: string }
  | { type: 'transferItem'; fromCharacterId: string; toCharacterId: string; itemId: string; qty: number }
  | { type: 'splitParty'; characterIds: string[] }          // only valid at allow-split nodes
  | { type: 'switchGroup'; groupId: string }
  | { type: 'resolveCombatManually'; outcomeIndex: number }  // combat stub
  | { type: 'provideInput'; resumeToken: string; characterIds: string[] } // answers a 'choose' target; resumes the paused logic
  // DM-only (rejected unless the run is in DM mode / the actor has the DM role)
  | { type: 'dmForceRoll'; result: 'success' | 'failure' | { outcomeIndex: number } | { encounterEntryId: string } } // applies to the next pending roll
  | { type: 'dmJump'; groupId: string; nodeId: string; runOnEnter: boolean }
  | { type: 'dmEditState'; patch: StatePatch }               // stats, hp, items, tags at any scope, group membership
  | { type: 'dmUndo' } | { type: 'dmRedo' };

interface LogEntry {
  seq: number; actionType: string; actor?: 'player' | 'dm' | string;
  kind: 'roll' | 'effect' | 'move' | 'override' | 'system';
  message: string;                        // human-readable: "Lockpick check: 65% (base 40 +25 DEX) — rolled 52 — success"
  detail?: { chance?: number; roll?: number; breakdown?: { label: string; add: number }[]; outcome?: string };
}
```

Undo/redo is implemented in the store wrapper (keep a stack of past `RunState`s; cap it at about 200), not inside the reducer. Design `dmForceRoll` as a "pending override" stored in state that the next roll consumes, so forcing works without a modal pause in the engine.

### 2. Two separate file types, both versioned (DECIDED)

- **Adventure file**: the authored content (graph, items, classes, tags, encounter pools, settings).
- **Save file**: the run state (current node or nodes, characters, tags, inventory, RNG state, log).

Both carry `schemaVersion: number`. Loading runs a **migration chain** (`migrations[n]` upgrades v(n) to v(n+1)) and then zod validation. Old files must always load. Write migration tests from v1 onward.

- Every migration ships with a fixture test: an old file in, the exact expected new file out. Fixtures are never deleted.
- A file whose version is newer than the app's gets a clear "made with a newer version" error, not a crash.
- A failed zod validation shows a readable list of paths and messages.
- **IDs are stable random strings** (nanoid), never array indices. Renames and reorders never break references, and library merges are safe (on an ID clash, prompt or re-ID).
- Save files store `adventureId` plus an adventure content hash. Loading a save against a changed adventure warns and still tries to continue; a missing current node falls back to the start node, with the DM told.

---

## Data model (draft, so tighten and finish it)

### Tags: the universal mechanism (DECIDED)

Tags cover flags, skills, statuses and story memory.

```ts
type TagScope = 'game' | 'character' | 'node' | 'encounter' | 'enemy' | 'item';
type TagKind = 'plain' | 'skill' | 'status';   // 'status' includes system tags like dead/ghost

interface TagDef {
  id: string;
  name: string;
  kind: TagKind;
  scopes: TagScope[];      // where it may be applied
  hasValue?: boolean;      // optional numeric value (counters, skill levels)
  description?: string;
}

interface TagInstance { tagId: string; value?: number; }
```

- **Skills are tags with `kind: 'skill'`.** There is no separate skill system.
- **Persistent story memory uses game-scope tags.** Example: an enemy flees, and an effect adds the game tag `fled:goblin-chief`. A later encounter's conditions or modifiers check for that tag so the chief comes back. This pattern is general: anything that "remembers" something uses tags.
- **System tags** are built in and can't be deleted: `dead`, `ghost`, `allow-split` (node), `ending` (node, see below).

### Stats, classes, characters, items

```ts
interface StatDef { id: string; name: string; min?: number; max?: number; default: number; }
// Stats are author-defined. Health is a built-in stat that can be turned on
// (current/max) and is optional like everything else.

interface ClassDef {
  id: string; name: string; description?: string;
  baseStats: Record<string, number>;
  startingTags: TagInstance[];
  startingItems: { itemId: string; qty: number }[];
}

interface CharacterDef {            // author-created premade characters (DECIDED: author only for now)
  id: string; name: string; classId?: string;
  stats: Record<string, number>; tags: TagInstance[];
  items: { itemId: string; qty: number }[];
}

interface ItemDef {
  id: string; name: string; description?: string;
  tags: TagInstance[];
  consumable?: boolean;
  passiveModifiers?: { statId: string; add: number }[];  // applied while held
  onUse?: Effect[];                                       // consumables, active items
  // Items can also act as keys: gates check hasItem.
}
```

Items support all three behaviors: passive modifiers, consumables and keys for gates.

### Conditions (used by gates, visibility, modifiers, encounter eligibility)

```ts
type Target =
  | 'actingCharacter' | 'anyInGroup' | 'allInGroup' | 'bestInGroup'
  | 'game' | 'currentNode' | { characterId: string };

type Condition =
  | { all: Condition[] } | { any: Condition[] } | { not: Condition }
  | { hasTag: { target: Target; tagId: string; minValue?: number } }
  | { stat: { target: Target; statId: string; op: '<'|'<='|'=='|'>='|'>'; value: number } }
  | { hasItem: { target: Target; itemId: string; minQty?: number } }
  | { isClass: { target: Target; classId: string } }
  | { health: { target: Target; op: '<'|'<='|'=='|'>='|'>'; value: number } };
```

### Effects (DECIDED: nodes and choices must be able to change state)

```ts
type Effect =
  | { addTag: { target: Target; tagId: string; value?: number } }
  | { removeTag: { target: Target; tagId: string } }
  | { modifyStat: { target: Target; statId: string; add: number } }
  | { setStat: { target: Target; statId: string; value: number } }
  | { damage: { target: Target; amount: number | Range } }
  | { heal: { target: Target; amount: number | Range } }
  | { giveItem: { target: Target; itemId: string; qty: number } }
  | { removeItem: { target: Target; itemId: string; qty: number } }
  | { transferItem: { from: Target; to: Target; itemId: string; qty: number } }
  | { revive: { target: Target; hp: Amount } }                       // removes dead/ghost, sets HP
  // ---- logic (DECIDED) ----
  | { if: { when: Condition; then: Effect[]; else?: Effect[] } }     // branching; can nest
  | { random: { options: { weight: number; modifiers?: Modifier[]; effects: Effect[] }[] } } // weighted random branch
  | { roll: { chance: Chance; success: Effect[]; failure?: Effect[] } };                       // a check inside logic
type Range = { min: number; max: number };
```

### Logic: conditional effects, selectors, amounts (DECIDED)

Choices, outcomes, node `onEnter`, item `onUse` and encounter entries all hold `Effect[]`. Because `if`, `random` and `roll` are effects, **any of them can contain logic**. Effects run in order, top to bottom. Every branch taken is logged ("Altar: Holy Relic found → revived Mira at 50% HP").

**Targets get a selector form** on top of the shorthand strings, so logic can say things like "a random dead party member" or "everyone in this encounter":

```ts
type Target =
  | 'actingCharacter' | 'anyInGroup' | 'allInGroup' | 'bestInGroup' | 'game' | 'currentNode'
  | { characterId: string }
  | {
      pick: 'all' | 'random' | 'first' | 'best' | 'worst';   // best/worst need `by`
      from: 'group' | 'party' | 'encounter';                  // encounter = every character in the active encounter (the active group)
      filter?: Condition;                                     // evaluated per candidate; inside it, 'actingCharacter' means the candidate (call it `self` in the UI)
      by?: { statId: string } | 'hp';
      count?: number;                                         // with 'random' / 'best' / 'worst': pick N (default 1)
      includeDead?: boolean;                                  // default false; set true (or filter on hasTag dead) to target the dead
    };
```

**More targets (DECIDED: logic must be expansive):**

```ts
type Target = /* everything above */
  | 'initiator'                         // the character who took the choice that started the current encounter or logic chain;
                                        // stored as activeEncounter.initiatorId, and outside encounters it equals actingCharacter
  | { ref: string }                     // a character remembered earlier in this logic chain via `as` (see below)
  | { choose: {                         // ask a human to pick
      by: 'actingPlayer' | 'dm' | 'dmOrPlayer';   // dmOrPlayer: the DM if one is present, otherwise the acting player
      from: 'group' | 'party' | 'encounter';
      filter?: Condition; includeDead?: boolean;
      count?: number | { min: number; max: number };
      prompt: string;                   // "Who drinks from the chalice?"
    } }
  | { nodeId: string } | { encounterEntryId: string } | { poolId: string }; // for tag effects on world objects
```

- **Remembering a pick:** any effect whose target picks characters can carry `as: "victim"`. Later effects in the same chain use `{ ref: "victim" }`. Example: *pick a random party member as victim → damage victim 5 → add tag cursed to victim*. To remember beyond the chain, put a tag on that character (e.g. `marked-by-witch`), and later conditions or selectors filter on the tag.
- **Human-chosen targets pause the engine (DECIDED architecture).** When a `choose` target is reached, `applyAction` stops and stores `pendingInput: { kind: 'chooseTarget', prompt, candidates, count, by, resumeToken }` in `RunState`. The UI shows a picker to the right person. The new action `{ type: 'provideInput'; resumeToken; characterIds }` resumes the chain where it stopped. To make that possible, effect execution is an **explicit program counter / continuation** (a stack of `{ effects, index, bindings }` frames), not plain recursion. The reducer stays pure and the whole paused state stays serializable, which is also what Mode 2 needs. The DM can always answer or override a pending input.
- **The DM can retarget anything:** in DM mode, every resolved target selection (random, best, first) is shown in the log with an "override" option before it's committed, if the DM has turned on "confirm targets". Otherwise the DM can undo and force the pick.

`choose` is just one option. The engine only pauses when an author actually uses it; every other selector resolves automatically.

**Selection strategies (DECIDED: expansive).** The selector's `pick` accepts:

```ts
pick:
  | 'all' | 'random' | 'first'
  | 'best' | 'worst'                       // with by:
  | 'firstDied' | 'lastDied'               // uses deathSeq, recorded when the dead tag is applied (cleared on revive)
  | 'firstJoined' | 'lastActed'            // party order, or most recent actor
by?: { statId: string } | 'hp' | 'maxHp' | 'hpPercent' | { tagValue: string } | { itemQty: string } | { formula: string } // formula evaluated per candidate, with `self.*`
```

Ties break by party order. Combine with `filter` and `count` for anything else, e.g. "the 2 lowest-HP living characters without the tag *blessed*". Add `deathSeq?: number` per character and a `lastActorId` to `RunState`.

### Reactions: items and tags that block, change or redirect effects (DECIDED)

Anything can interfere with an effect. Effects can carry **categories**: `effect.categories?: string[]` (e.g. `curse`, `fire`, `poison`, `damage`, `targeted`). Built-in categories are added automatically (`damage`, `heal`, `revive`, `itemLoss`, `tagAdd`, `targeted` when a selector picked the character), and authors can add their own.

Items, tags and classes can define **reactions**:

```ts
interface Reaction {
  id: string; name: string;
  on: 'targeted' | 'beforeEffect' | 'afterEffect';
  match: { categories?: string[]; effectTypes?: Effect['type'][]; sourceTag?: string };
  when?: Condition;                    // extra condition (e.g. only while at full HP)
  chance?: Chance;                     // optional, e.g. a 50% dodge
  do:
    | { block: true }                  // targeted: drop this candidate from selection; beforeEffect: cancel the effect for this target
    | { modifyAmount: { multiply?: number; add?: number; formula?: string } } // resistance or weakness
    | { redirect: Target }             // a bodyguard takes the hit
    | { effects: Effect[] };           // run any logic (a thorns item damages the initiator, etc.)
  consume?: { itemQty?: number; removeTag?: boolean };  // a one-use ward
  priority?: number;                   // lower runs first; ties go item → tag → class
}
// added to: ItemDef.reactions?, TagDef.reactions?, ClassDef.reactions?
```

Engine order for each target of each effect: **targeted** reactions run during selection (they can remove the candidate, so the next candidate gets picked), then **beforeEffect** reactions (can block, change or redirect), then the effect applies, then **afterEffect** reactions. A redirected effect does not trigger `targeted` reactions again, which prevents infinite loops. Keep a hard depth limit on effects triggered by reactions (e.g. 10); hitting the limit logs a warning. Every reaction that fires is logged ("Amulet of Warding blocked the curse on Mira"). The wizard can build reactions in the item, tag and class editors using the same blocks.

### Who takes a choice (DECIDED)

A choice can be taken by one character, several, or the whole group. Who took it is available to all logic.

```ts
interface Choice {
  /* ...existing fields... */
  takenBy?: 'one' | 'group' | 'some' | { min: number; max: number };  // default 'one'
  actorFilter?: Condition;             // who is allowed to be an actor (e.g. only Rogues, only the living)
}
// Action change:
{ type: 'takeChoice'; choiceId: string; actorIds?: string[] }  // the player or DM names the actors
```

- In normal mode, the player picks the actor or actors from whoever is allowed. In DM mode, the DM can take any choice **as** any character, subgroup or the whole group, and can ignore `takenBy` and `actorFilter` (that's logged as an override).
- New target `'actors'` (everyone who took the choice). `'actingCharacter'` = the first actor. `'initiator'` = the first actor of the choice that started the encounter (the whole actor set is also stored as `activeEncounter.initiatorIds`, with the target `'initiators'`).
- Odds and formulas can aggregate over the actors: `Modifier.perStatPoint.aggregate?: 'sum' | 'avg' | 'max' | 'min'` (default `max` when there are several), and in formulas `actors.sum(STR)`, `actors.avg(INT)`, `actors.count`. So "three people push the boulder together" gets better odds than one, if the author wants that.
- Conditions get `{ actorCount: { op, value } }` and `{ actorsInclude: { characterId | classId | tagId } }`.

**Cross-encounter and world effects:** tags at any scope are the shared memory that lets one part of the story affect another.

- Tag effects can target the game, characters, nodes, encounter entries and pools: `addTag`, `removeTag`, plus `modifyTag: { target, tagId, add }` for counters (e.g. `alarm-level +1`, `village-reputation −2`).
- Everything that reads conditions reads those tags too: choice visibility and gates, odds modifiers, encounter weights and eligibility, enemy counts, and `if` blocks. Example: *killing the wolf mother sets game tag `wolves-enraged`, and the Forest pool's wolf entries get +30 weight and +2 count while it's set.* Example: *a scene adds tag `burned` to the bridge node, and that node's crossing choices check it.*
- Conditions compare tag values: `{ tagValue: { target, tagId, op, value } }`. Add this to `Condition`.
- **Logic can also move the story:**
  - `{ gotoNode: { nodeId, group?: 'active' | 'all' } }` jumps somewhere. The rest of the chain finishes first, and the last gotoNode wins.
  - `{ triggerEncounter: { poolId | entryId } }` starts an encounter right now, using the return stack.
  - `{ endGame: { endingNodeId } }` ends the run.

**Formulas (DECIDED: include them in the logic phase):** `Amount`, `Chance.base`, weights and counts also accept `{ formula: string }`, e.g. `"initiator.STR * 2 + game.alarm-level"` or `"max(1, victim.hp / 2)"`.

- Variables: `initiator.*`, `acting.*`, `<ref>.*`, `game.<tag>`, `node.<tag>`, `encounter.enemies.<enemyId>`, `party.count`, `party.alive`. A stat name means effective stat; `hp` and `maxHp` mean health; a tag name means that tag's value (0 if absent).
- Functions: `min`, `max`, `floor`, `ceil`, `round`, `abs`, `clamp`, `rand(a, b)` (uses the run RNG).
- **Never use `eval` or `new Function`.** Write a small parser (tokenizer + Pratt parser → AST) and evaluator. Parse when the adventure loads and the formula is edited, so typos show as validation errors with the position. Use whole-number math, rounding down unless a function says otherwise.
- The wizard offers "Fixed / Range / % of HP / Formula" for every amount. The formula field autocompletes variables from the adventure's stats, tags and refs.

Rules: if a selector matches nobody, the effect is skipped and that's logged; it's not an error. `random` uses the run RNG. For `removeItem` with a multi-candidate target and no `pick`, the item is taken from the **first holder** in group order. Write this rule into the schema docs.

**Amounts** can be relative:

```ts
type Amount =
  | number | Range
  | { percentOf: 'currentHp' | 'maxHp'; value: number; round?: 'down' | 'up' | 'nearest' } // default 'down', minimum 1 when value > 0
  | { stat: { target: Target; statId: string }; multiplier?: number };                     // e.g. damage = attacker's STR
```

`damage`, `heal`, `modifyStat` and `revive` take `Amount`. A percentage is computed **per target**: half of each person's own current HP.

**Worked example: the altar** (a choice "Use the altar" in an encounter):

```json
{ "if": {
    "when": { "hasItem": { "target": "anyInGroup", "itemId": "holy-relic" } },
    "then": [
      { "removeItem": { "target": "anyInGroup", "itemId": "holy-relic", "qty": 1 } },
      { "revive": { "target": { "pick": "random", "from": "party", "includeDead": true,
                                "filter": { "hasTag": { "target": "actingCharacter", "tagId": "dead" } } },
                    "hp": { "percentOf": "maxHp", "value": 50 } } }
    ],
    "else": [
      { "damage": { "target": { "pick": "all", "from": "encounter" },
                    "amount": { "percentOf": "currentHp", "value": 50 } } }
    ] } }
```

If nobody is dead, the revive matches nothing: the relic is still used up and that's logged. Authors who don't want that can nest another `if` (e.g. `if anyone dead → … else → "the altar stays silent"`). Show this pattern in the showcase adventure.

### Logic wizard (DECIDED: authors never have to touch JSON)

A guided builder, opened from any effects list (choice, outcome, node on-enter, item on-use, encounter):

1. **Pick a block:** *Do something* (effect), *If / otherwise* (`if`), *Random* (`random`), *Roll a check* (`roll`).
2. **Do something** → pick the action (give/take item, change stat, add/remove/change tag, damage, heal, revive, transfer item, go to scene, trigger encounter, end game) → pick **who or what** (the initiator, the acting character, everyone in the group, everyone in the encounter, a random party member, the best/worst by a stat, a specific character, **let the player choose**, **let the DM choose**, someone remembered earlier in this chain, the world/game, a scene, an encounter or pool; plus optional filters like "only dead ones" or "only those with the tag X"; plus an optional "remember as ___" name) → pick **what and how much** (dropdowns of the defined items, stats and tags; amount as a fixed number, a range, or % of current/max HP).
3. **If / otherwise** → build the condition with the same "who + what" pickers ("anyone in the group has Holy Relic", "acting character's STR ≥ 5", "game has tag fled:goblin-chief"), combine with AND/OR/NOT, then fill the *then* and *otherwise* branches with more blocks. Nesting is allowed.
4. **Random** → add branches with weights; each branch holds blocks.
5. **Roll a check** → the same chance editor as choices (base % + modifiers), with success and failure branches.

UX requirements:
- Blocks render as an **indented, readable sentence tree**, editable in place, with drag to reorder:
  > **If** anyone in the group has *Holy Relic* →
  > take 1 *Holy Relic* from them · revive a random dead party member at 50% max HP
  > **Otherwise** → everyone in the encounter loses 50% of current HP
- Every block also has a one-line summary, used on canvas badges and edge tooltips.
- **Recipes:** a few prebuilt logic templates to start from: altar/sacrifice (the example above), trap (roll DEX or take damage), shop (if has gold → swap gold for item), locked door with fallback, blessing/curse (random). Recipes live in `templates/`.
- Copy/paste blocks between choices and nodes.
- Validation covers logic too: unknown IDs inside nested blocks, an empty `then`, a `random` with every weight at zero, and `percentOf` used on stats when health is disabled.
- **Test this block** button: runs the logic against the "play from here" test party with a chosen seed and shows the log, without changing anything.

### Probability model (DECIDED by planner, keep it simple)

**Success checks:** `chance = clamp(base + Σ modifiers, min, max)`, rolled as d100.

```ts
interface Chance {
  base: number;                 // 0–100
  modifiers?: Modifier[];
  min?: number; max?: number;   // default 0 / 100
}
type Modifier =
  | { kind: 'perStatPoint'; target: Target; statId: string; perPoint: number; above?: number }
  | { kind: 'ifCondition'; when: Condition; add: number };
```

**Weighted paths:** each outcome has `weight` plus the same kind of modifiers, then everything is normalized. Don't build an expression language in v1. Leave room in the schema (a `kind` discriminator) so `{ kind: 'expression' }` can be added later.

### Nodes and choices

```ts
type NodeType = 'start' | 'story' | 'encounter' | 'ending';

interface StoryNode {
  id: string; type: NodeType; title: string;
  text: string;                 // plain text in v1; markdown, images and conditional text variants come later
  position: { x: number; y: number };
  tags: TagInstance[];          // includes 'allow-split' to permit party splitting here
  onEnter?: Effect[];
  choices: Choice[];
  ending?: { kind: 'victory' | 'defeat' | 'neutral' };   // when type === 'ending'
}

interface Choice {
  id: string; label: string;
  visibleIf?: Condition;        // hidden entirely if false
  enabledIf?: Condition;        // gate: shown but locked if false (show the reason)
  ghostAllowed?: boolean;       // ghosts may take this choice
  effects?: Effect[];           // applied when taken, before resolution
  resolution:
    | { kind: 'goto'; to: NodeRef }
    | { kind: 'check'; chance: Chance; success: Outcome; failure: Outcome }
    | { kind: 'weighted'; outcomes: (Outcome & { weight: number; modifiers?: Modifier[] })[] };
  encounterRoll?: { poolId: string; chance: Chance };   // random encounter insertion
  showOdds?: 'shown' | 'hidden';                        // overrides the campaign default
}

interface Outcome { to: NodeRef; effects?: Effect[]; text?: string; }
type NodeRef = string | '$return';   // '$return' resumes after an inserted encounter
```

### Encounter pools and random insertion

```ts
interface EncounterPool { id: string; name: string; entries: EncounterEntry[]; }

interface EncounterEntry {
  id: string; weight: number; modifiers?: Modifier[];
  eligibleIf?: Condition;       // e.g. requires game tag 'fled:goblin-chief'
  unique?: boolean;             // no repeats in a run
  node: StoryNode;              // an encounter node; its choices may use '$return'
  enemies?: EnemyGroup[];
  resolution: 'probabilistic' | 'combat';   // 'combat' is a STUB in v1
}

interface EnemyGroup {
  enemyId: string;
  count: number | Range;
  countModifiers?: { when: Condition; add: number }[];  // e.g. holding a certain item means fewer enemies
}
interface EnemyDef { id: string; name: string; stats: Record<string, number>; tags: TagInstance[]; }
```

**How insertion works (DECIDED):** when a choice with `encounterRoll` is taken, roll the chance. On a hit, pick a weighted entry from the eligible entries, push the choice's original target onto a **return stack**, and go to the encounter node. When an encounter choice resolves to `$return`, pop the stack and continue. Nested insertions are allowed because it is a stack.

**Combat (DECIDED):** v1 resolves encounters probabilistically through checks and weighted outcomes on the encounter's choices. Define a `CombatResolver` interface and a `resolution: 'combat'` path that currently shows "combat not implemented" and lets the DM or player pick the outcome by hand. The real combat system plugs in there later. Survivors and fleeing enemies are tracked through game-scope tags, as described in the tags section.

### Campaign settings

```ts
interface CampaignSettings {
  inventoryMode: 'shared' | 'individual';    // individual: characters can give/transfer items
  partyMode: 'together' | 'allowSplit';      // allowSplit: splitting only at nodes tagged 'allow-split'
  defaultShowOdds: 'shown' | 'hidden';
  healthEnabled: boolean;
  deathAtZeroHealth: boolean;                // applies 'dead' tag at 0 HP
  ghostsEnabled: boolean;                    // dead characters get 'ghost' and may take ghostAllowed choices
  gameOverNodeId?: string;                   // where to go if every character is dead; otherwise a built-in game-over screen
  allowPlayerCharacterCreation: boolean;     // LATER phase, schema field only for now
}
```

### Run state (the save file body)

```ts
interface RunState {
  schemaVersion: number;
  adventureId: string; adventureHash: string;
  mode: 'normal' | 'dm';
  rng: { seed: number; state: number };          // PRNG state persisted, so reload continues the same sequence
  gameTags: TagInstance[];
  nodeTags: Record<string, TagInstance[]>;       // runtime tags added to nodes (adventure-authored node tags are not copied)
  characters: Record<string, {
    stats: Record<string, number>;               // base stats; effective = base + passive item modifiers
    hp?: { current: number; max: number };
    tags: TagInstance[];
    items: Record<string, number>;               // used when inventoryMode = 'individual'
  }>;
  sharedItems: Record<string, number>;           // used when inventoryMode = 'shared'
  groups: { id: string; characterIds: string[]; nodeId: string; returnStack: NodeRef[] }[];
  activeGroupId: string;
  actingCharacterId?: string;
  activeEncounter?: { groupId: string; entryId: string; enemies: { enemyId: string; count: number }[] };
  usedUniqueEncounters: string[];
  pendingOverride?: DmForceRoll;                 // consumed by the next roll
  pendingInput?: { kind: 'chooseTarget'; prompt: string; candidates: string[]; count: number | Range;
                   by: 'actingPlayer' | 'dm' | 'dmOrPlayer'; resumeToken: string };
  execStack?: { effects: Effect[]; index: number; bindings: Record<string, string[]> }[]; // paused logic continuation
  // activeEncounter also carries initiatorId
  status: 'playing' | 'ended' | 'gameOver';
  endingNodeId?: string;
  log: LogEntry[];
}
```

---

## Engine internals (DECIDED behavior; implement exactly)

### Resolving `takeChoice`, step by step

1. **Validate:** the choice belongs to the active group's current node, `visibleIf` and `enabledIf` pass, and the acting character is alive (or a ghost, and the choice is `ghostAllowed`). Otherwise return the state unchanged plus a `system` log entry. Never throw for user errors.
2. Apply `choice.effects`.
3. **Encounter roll:** if `encounterRoll` is set, roll it (a pending DM override applies first). On a hit, work out the choice's normal target (do the step 4 roll now, so its outcome effects apply and it's logged), push that target onto the group's `returnStack`, insert the encounter (see below), and skip to step 6 with the encounter node.
4. **Resolve:** `goto` uses its target. `check` rolls d100 against the computed chance and applies the success or failure outcome's effects. `weighted` picks by normalized weight and applies that outcome's effects.
5. If the target is `$return`, pop the group's `returnStack`. An empty stack is an authoring error: log it and stay on the current node.
6. **Enter the node:** set the group's `nodeId`, apply `onEnter`, then run the post-effect checks in this order: death and ghost tagging, party wipe, then group merge. If the node is an `ending` (and the last group has finished, or every group is at an ending), set `status = 'ended'`.
7. Log every roll with the full breakdown, every effect, and every move.

Effects with a group-level target (`anyInGroup`, `allInGroup`) apply to **every living member** of the active group. `bestInGroup` as an effect target applies to the member with the highest value of the relevant stat; if the effect has no stat, apply it to the acting character. Write this down in the schema docs.

### Odds math

```
effectiveStat(c, s) = c.stats[s] + Σ passiveModifiers of items held (individual inventory) or shared items (shared inventory)
modifierValue:
  perStatPoint → perPoint × max(0, effectiveStat(target, statId) − (above ?? 0))
  ifCondition  → add if evaluate(when) else 0
chance  = clamp(base + Σ modifierValue, min ?? 0, max ?? 100)
roll    = rng.int(1, 100);   success = roll ≤ chance
weights = outcomes.map(o => max(0, o.weight + Σ modifierValue(o.modifiers)));  pick ∝ weights (all zero → first outcome + log a warning)
Range   = rng.int(min, max) inclusive
```

Targets for stat lookups: `actingCharacter` uses that character; `bestInGroup` takes the max across living members; `anyInGroup` in a condition means at least one member passes; `allInGroup` means every living member passes. Ranges, counts and HP are integers. HP is clamped to [0, max].

The player UI shows odds as `65%` when they're shown. In DM mode, odds are always shown along with the breakdown.

### Encounter insertion

1. Filter the pool's entries: `eligibleIf` is true, and the entry isn't a unique that's already in `usedUniqueEncounters`.
2. If nothing is eligible, log it and continue to the normal target without an encounter.
3. Compute the modified weights and pick an entry (a DM override can name the entry).
4. Roll enemy counts: `count` (number or range) + Σ `countModifiers` whose conditions pass, floored at 0. Store them in `activeEncounter`, and expose the counts to the encounter node's text (`{enemies.wolf}` interpolation is fine in v1).
5. Mark uniques as used, push the return target, and enter the encounter node.

Because `returnStack` is a stack, nesting works.

### Party splitting and merging

- `splitParty` is valid only when `partyMode = 'allowSplit'` and the current node has the `allow-split` tag (authored or runtime). The chosen characters move into a new group at the same node, with a **copy** of the return stack.
- `switchGroup` changes `activeGroupId`. The acting character must belong to the active group; reset it to that group's first living member.
- After every move, merge any groups that share a `nodeId` **and** have identical return stacks. The merged group keeps the lower group ID.
- Shared inventory stays shared even while split. With individual inventories, `transferItem` requires both characters to be in the same group.

### Death, ghosts, game over

- After effects run, any character with HP ≤ 0 (when `healthEnabled && deathAtZeroHealth`) gets `dead`, plus `ghost` if `ghostsEnabled`.
- Removing `dead` with an effect revives the character. If HP is still 0, set it to 1.
- Dead characters without the ghost tag can't be the acting character. Ghosts can only take `ghostAllowed` choices.
- A **party wipe** means every character is dead, counting ghosts as dead for this check. On a wipe, go to `gameOverNodeId` if it's set; otherwise set `status = 'gameOver'` and show the built-in screen.
- A group whose members are all dead is skipped by `switchGroup` unless it has ghosts.

### Validation algorithms (structural only; gates are ignored)

Build a directed graph. The edges for a choice are every possible target: `goto.to`, both check outcomes, every weighted outcome, and an edge into each node of the choice's `encounterRoll` pool. Each encounter node's `$return` edges are treated as edges back to every node that can insert that pool's targets (approximating is fine: connect `$return` to the targets of the inserting choices).

| Check | Algorithm |
| --- | --- |
| Unreachable | BFS from the start node |
| Can't reach an ending | Reverse BFS from every `ending` node; anything not visited is flagged |
| Dead end | A non-ending node with zero choices |
| Trapped loop | Tarjan's SCC; flag any SCC with more than one node (or a self-loop) that has no edge leaving it and no ending inside |
| Broken reference | Unknown node, item, tag, class, stat, enemy or pool ID anywhere; `$return` on a non-encounter node; more or fewer than exactly one start node |
| Warnings | A check with an empty chance range (min > max); a weighted choice whose weights are all zero; a tag used in a scope its `TagDef` doesn't allow |

Run validation debounced (about 300 ms) on edit. Results are `{ severity, nodeId?, choiceId?, message }[]`. Clicking a result selects and centers the node on the canvas.

---

## Gameplay rules

- **Acting character:** in normal mode, the player chooses which character takes each action. Gates and checks targeting `actingCharacter` use that character.
- **Party splitting:** only at nodes tagged `allow-split` (when `partyMode = 'allowSplit'`). The run state holds **multiple groups**, each with its own current node and return stack. The player switches between groups while they're separated. Groups automatically **merge when they reach the same node**. Spell out in your plan exactly how merge and turn switching work.
- **Death:** at 0 HP (if enabled), apply the `dead` tag. Dead characters can't act. If ghosts are enabled, also apply `ghost`; ghosts can only take `ghostAllowed` choices. Any effect can remove `dead` or `ghost` (revival). If every character is dead, go to `gameOverNodeId` or the built-in game-over screen.
- **Odds visibility:** a per-choice `showOdds` overrides `defaultShowOdds`.

## DM mode (DECIDED: the DM can do basically everything)

- Pick which character acts
- Force any roll result (success or failure, or a specific weighted outcome or encounter)
- Jump to any node
- Edit any state live: stats, health, items, tags at any scope, group membership
- Undo/redo, using the reducer's state stack
- A complete action log of every roll, with chance and result, every effect and every override
- Every DM intervention is itself an Action and is logged

---

## Features added Dec 7 (all implemented in the engine; see src/schema + src/engine/scenarios.test.ts)

- **Beats / slides in a node:** node text = slide 0 (with onEnter); `beats[]` are further slides with text, effects, showIf, advanced by Continue (`advanceBeat`). Choices appear at the last slide unless `fromBeat` says otherwise. Lets the DM describe a room before its event fires.
- **Exploring inside a room:** target `$stay` = don't leave, don't re-run onEnter, keep the beat. `once` choices vanish after use. `kind: 'explore'` (auto for all-`$stay` choices) shows them under "Look around". Room state = node tags.
- **Gate display:** per choice (default from settings): show reason / hide reason / hide the choice / **try and fail** (looks normal; failing runs `gateFailOutcome`). Gates are checked against whoever would take the choice.
- **Triggers:** `{ on: event, when, chance, every, maxFires, effects }` on the adventure (global), nodes, encounter entries, tags, items, classes. Events: gameStart, before/afterChoice, enter/leaveNode, encounterStart/End, characterDied/Revived. Tag `decay` countdowns (e.g. poisoned 3 → 0). Used for DoTs, regen, flooding rooms, encounter hazards.
- **Lore:** lore library + journal (`revealLore`, `knowsLore`), readable note items (`readItem`), and **scatter rules** placing notes/items into random rooms at run start (picked up via `takePlacement`).
- **Teleport & placeThing:** move specific characters to a room (subsets split off), drop items/lore into rooms (optionally taking from a character).
- **Currency & shops:** currencies, wallets (or shared purse), starting money, `giveMoney`/`takeMoney`/`hasMoney`, `*.money.<id>` in formulas, item values, shops on nodes with stock/limited qty/price multiplier/price modifiers/buyback (`buyItem`/`sellItem`).
- **DM physical dice:** override `rollValue` = the next check uses the DM's d100 result. Chance defaults are now **0–100%** (no forced 5/95 floor/ceiling).
- **Folders:** editor-only visual grouping of nodes (`adventure.editor.folders`), named, colored, collapsible, nestable.

## TV / table display window (DECIDED, high priority)

The main use is Kaden as DM on his laptop, with players watching a TV or a screen share. `#/display` is a clean, big-text, player-facing view synced from the DM window via BroadcastChannel (a second window dragged to the TV). It shows the scene, narration, visible choices, party HP and player prompts, and never shows DM-only information (odds breakdowns, log, controls). See ticket DSP-01.

## Editor requirements

- React Flow canvas: create, connect, move and delete nodes; edges come from choices
- **Ending nodes** are their own node type with a distinct color (Kaden asked for color, and the type is also needed for validation)
- Side panel for editing the selected node or choice (text, effects, conditions, chances)
- Library panels for stats, tags, classes, characters, items, enemies, encounter pools and campaign settings
- **Templates:** a built-in starter pack (common stats, a few classes, common items and statuses) the author can add from or start a new adventure with
- Cycles are allowed

### Validation panel (structural only, gates are ignored, and the panel should say so)

- **Dead ends:** non-ending nodes with no choices
- **Unreachable:** nodes not reachable from start (treat encounter pool nodes as reachable through their pool)
- **Can't reach an ending:** nodes with no path to any ending node (do a reverse BFS from the endings)
- **Trapped cycles:** strongly connected components with no exit edge and no ending inside
- **Dangling references:** missing node, item, tag, class or pool IDs, or `$return` used outside an encounter context

Highlight problems on the canvas, and let the user click a problem to jump to that node.

### Testing tools (DECIDED)

- **Seeded runs:** set or display the seed, so a run can be replayed exactly
- **Play from here:** start a test run at any node with editable starting state

---

## Persistence

- **localStorage:** editor autosave, plus named save slots for runs
- **JSON export/import:** full adventure files and save files
- **Library export/import** (items, classes, encounters, tags as standalone JSON lists): a lower-priority phase
- **Share by URL** (adventure compressed into the URL, e.g. lz-string): a later phase

---

## Mode 2: LAN multiplayer (LATER, but the architecture must allow it)

- A small Node server (`/server`) that serves the built app over HTTP on the LAN and runs a WebSocket server. It imports `src/engine/` and holds the authoritative run state.
- **Important:** the GitHub Pages copy (HTTPS) **cannot** connect to `ws://192.168.x.x` because browsers block mixed content. LAN players must load the app **from the local server's URL**, not from Pages. Plan for that.
- Rooms with a join code. An optional DM role with the full DM powers. Players claim characters. Clients send Actions, and the server validates them, applies them and broadcasts the state.
- Turn flow: the client sends `{ roomCode, playerId, action }`. The server checks permissions (does the player control that character? Is this a DM-only action?), runs `applyAction` (**only the server rolls**), and broadcasts the new state (full state is fine on a LAN) plus the new log entries.
- **Open question:** with no DM, who decides choices that affect the whole party: a vote or a party leader? Ask Kaden before you plan this phase.
- Online hosting (WebRTC with the DM's browser as host, or Supabase/Firebase) comes after LAN. It uses the same action flow.

### What to do now so Mode 2 is cheap later

- Keep the engine pure and serializable (already required)
- Every UI interaction dispatches an `Action`, and nothing mutates `RunState` directly
- Permission checks live in one function `canPerform(state, actor, action)`, even if v1 always allows

---

## Editor UX details (defaults; refine them)

- **Custom node components** colored by type: start (green), story (neutral), encounter (amber), ending (red/gold/grey by ending kind). Each card shows the title, the first line of text, a choice count and badges (has effects, has gates, encounter roll, allow-split).
- **Edges** are labeled with the choice label. Check outcomes are drawn as two edges marked ✓/✗, and weighted outcomes show their weights. Dragging from a node's handle onto empty canvas creates a new node plus a choice.
- **The condition and effect editors** are structured forms (dropdowns that pick from the defined stats, tags and items), not raw JSON. A raw-JSON "advanced" toggle is fine as an escape hatch.
- **The chance editor** shows a live preview: "with the current test party: 65%".
- **Keyboard:** Delete, Ctrl+Z/Y for editor undo (a separate stack from DM undo), Ctrl+S to export.
- Editor autosave writes to localStorage on a debounce. Warn if the data gets close to the roughly 5 MB localStorage quota.

## Testing requirements

- Engine unit tests for every condition, effect, odds case, insertion, split/merge and death rule, all with fixed seeds
- Golden-run tests: a sample adventure plus a seed plus an action list must produce an exact final state and log
- Migration fixture tests (see above)
- Validation tests: one small graph per check
- Ship two **sample adventures** in `templates/`: a minimal one with plain choices only, and a feature showcase that uses every system. Use them for the golden tests and as a demo.

## Phasing (suggested, refine it)

1. **Scaffold:** Vite, TypeScript, Pages deploy, schema, zod, migration framework, seeded RNG
2. **Editor core:** nodes and plain choices on React Flow, the text panel, start/ending nodes, autosave, JSON export/import
3. **Player core:** play an adventure made only of plain choices from start to ending. This is the first milestone where the whole loop works.
4. **State:** stats, health, tags, items, classes, characters; effects; conditions on gates and visibility
5. **Probability:** checks, weighted outcomes, odds visibility, the roll log
5b. **Logic:** `if`/`random`/`roll` effects, target selectors, relative amounts, the logic wizard and sentence tree, recipes, "test this block"
6. **Encounters:** pools, random insertion, the return stack, enemy groups, the combat stub
7. **Party:** shared vs individual inventory, item transfer, splitting and merging, death, ghosts
8. **DM mode:** overrides, live editing, undo/redo, the full log
9. **Validation panel and testing tools**
10. **Templates and starter pack, library import/export**
11. **Later:** markdown, images and conditional text; player character creation; URL sharing; LAN multiplayer; the real combat system; an expression-based probability system

---

## Original spec (Kaden's handwritten notes, transcribed)

> **Build your own adventure.** 2 main modes. **First and most important:** A graph-based choose-your-own-adventure builder with a player that can be played normally as a player, and an open player the DM uses for full control. **Second:** Probably server-based. There's a DM player (optional), players come in, they join a room and play the adventure together, with an admin DM player optionally.
>
> **What the builder needs:** Stats, which are optional. Create players, classes, item pool, etc. Tags that can be given to players. Graph representation of the story, a node per area, encounter, etc., like a choose-your-own-adventure. Also health and skills for players. For the choices/splits, some can be assigned probabilities of success, probabilities of different paths, or probabilities or gates based on stats, health, classes, skills, items, or tags. On a probability roll or whatever, the game can insert an encounter or probability on the fly from a pool of events/encounters, and things inside encounters/events, like the number of enemies, can be influenced by probability or items. Export program as JSON, backwards compatible. Load JSON, backwards compatible. Import/export item pool/classes/encounter/etc. JSON lists (maybe). Highlight paths that don't connect to an end (or to another node/path that does). Allow cycles. All features are optional to use.
>
> **The Player:** Controlled by DM in mode 1. Can select which player does what action, etc. Can override things, etc.
