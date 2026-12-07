/**
 * Structural validation of an adventure for the editor's problems panel. Ticket V-01..V-03.
 * Pure function of the Adventure; no RunState.
 */
import type { Adventure } from '../schema'

export interface Problem {
  severity: 'error' | 'warning'
  code:
    | 'noStart'
    | 'multipleStarts'
    | 'unreachable'
    | 'cannotFinish'
    | 'deadEnd'
    | 'trappedLoop'
    | 'brokenRef'
    | 'returnOutsideEncounter'
    | 'internalEffect'
    | 'badFormula'
    | 'chooseInCondition'
    | 'emptyBranch'
    | 'zeroWeights'
    | 'badChanceRange'
    | 'tagScope'
    | 'healthDisabled'
    | 'targetedReactionNotBlock'
  message: string
  nodeId?: string
  choiceId?: string
  path?: string // e.g. "nodes[3].choices[0].effects[2].then[0]"
}

/**
 * OUTLINE
 * GRAPH (V-01). Nodes = adventure.nodes ∪ every pool entry node.
 * Edges from each choice: goto.to; check success/failure .to; weighted outcomes .to;
 *   encounterRoll → edge to every entry node of that pool; effects containing gotoNode/endGame/triggerEncounter
 *   (walk nested if/random/roll) → edges to those nodes / pool entry nodes. Same for node.onEnter effects.
 * '$return' edges: from an encounter entry node, '$return' → connect to every target of every choice that can
 *   insert that entry's pool (approximation; document it in the panel tooltip).
 * Checks:
 *   noStart / multipleStarts — exactly one 'start' node among adventure.nodes
 *   unreachable — BFS from start
 *   cannotFinish — reverse BFS from all 'ending' nodes (and gameOverNodeId); unvisited, non-ending → flag
 *   deadEnd — non-ending node with zero choices (and no onEnter gotoNode/endGame)
 *   trappedLoop — Tarjan SCC; SCC (size>1 or self-loop) with no edge leaving it and no ending inside
 * REFERENCES (V-02). Walk every Condition/Effect/Target/Amount/Modifier/Chance/Reaction recursively (write ONE
 *   generic walker `walkLogic(adventure, visitor)` — the editor reuses it for find-usages and rename):
 *   unknown node/item/tag/stat/class/character/enemy/pool/entry ids → brokenRef
 *   '$return' in a non-encounter node → returnOutsideEncounter
 *   any '__*' effect type in an adventure → internalEffect (error)
 *   formulas → checkFormula → badFormula
 *   'choose' target inside a Condition → chooseInCondition (error)
 *   'ref' targets with no earlier `as` of that name in the same chain → brokenRef (warning)
 * QUALITY (V-03). if with empty then AND no else → emptyBranch (warning); random/weighted all weights 0 →
 *   zeroWeights; chance min > max → badChanceRange; tag used on a scope not in TagDef.scopes → tagScope;
 *   damage/heal/revive/percentOf/health condition while healthEnabled false → healthDisabled (warning);
 *   reaction on:'targeted' with do ≠ block → targetedReactionNotBlock (warning).
 * NEWER FEATURES to cover too: '$stay' targets are fine anywhere (no edge); beats' effects/showIf and
 *   triggers (adventure/node/entry/tag/item/class) are walked like other logic; lore/currency/shop ids in
 *   revealLore/knowsLore/giveMoney/takeMoney/hasMoney/placeThing/shopId/scatter/readable are reference-checked;
 *   choice.fromBeat > node.beats.length → warning; a node whose every choice has fromBeat > beats count → deadEnd.
 * Sort: errors first, then by node title.
 */
export function validateAdventure(_adventure: Adventure): Problem[] {
  throw new Error('Not implemented yet (ticket V-01)')
}
