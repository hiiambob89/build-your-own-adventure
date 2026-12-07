# src/player

The play UI, both normal mode and DM mode. See docs/PLAN.md, tickets P-* and DM-*.

Planned files:
- `store.ts`: Zustand store: `{ adventure, run, past: RunState[], future: RunState[] }`.
  `dispatch(action)` = `run = applyAction(adventure, run, action, actor)`, pushes the previous run onto `past` (cap 200).
  DM undo/redo pops and pushes these stacks. The UI never edits `run` directly.
- `PlayView.tsx`: node title and rendered text, narration messages since the last move, choice buttons
  (from availableChoices), locked choices with reasons, odds badges, and the actor picker.
- `PartyPanel.tsx`: characters, HP bars, tags, inventory, use/give item, split/switch group.
- `InputPrompt.tsx`: modal for pendingInput (choose targets).
- `dm/`: DmToolbar (force next roll, jump, edit state, undo/redo, confirm-targets toggle), StateEditor, LogPanel.
