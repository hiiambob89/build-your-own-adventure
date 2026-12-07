# src/editor

The node-graph editor (React Flow). See docs/PLAN.md, tickets ED-*.

Planned files:
- `store.ts`: Zustand store holding the current Adventure, selection, and editor undo/redo (separate from DM undo).
  All edits go through small named mutators (`addNode`, `updateChoice`, …) that produce a new Adventure object
  (immutable updates), so React Flow and validation re-render correctly.
- `Canvas.tsx`: React Flow canvas; custom node components per type; edges come from choices.
- `nodes/`: `StoryNodeCard.tsx` (one component, styled by type) showing the title, first line of text, choice count and badges.
- `panels/`: NodePanel, ChoicePanel, library panels (Stats, Tags, Classes, Characters, Items, Enemies, Pools, Settings).
- `logic/`: the logic wizard + sentence tree (ED-10..ED-13): ConditionEditor, EffectListEditor, TargetPicker,
  AmountEditor, ChanceEditor, ReactionEditor, FormulaInput.
- `ProblemsPanel.tsx`: validateAdventure output, click to focus a node.
