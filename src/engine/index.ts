export { applyAction, runToRest } from './applyAction'
export { createRun } from './createRun'
export { availableChoices, getChoiceViews, choiceKind, type ChoiceView } from './choices'
export { validateAdventure, type Problem } from './validate'
export { hashAdventure } from './hash'
export { createRng, seedFrom, type Rng } from './rng'
export { indexAdventure, type AdventureIndex } from './context'
export { canPerform } from './permissions'
export { renderForView } from './text'
export { describeCondition, describeTarget } from './conditions'
export { summarizeEffect } from './interpreter'
export { parseFormula, checkFormula } from './formula'
export { placementsHere, type PlacementView } from './lore'
export { shopHere, priceFor, type ShopView, type ShopItemView } from './shop'
export { findUsages, type RefKind } from './walk'

import type { Adventure, RunState } from '../schema'
import { indexAdventure } from './context'
import { createRng as _rng } from './rng'
import { effectiveStat } from './state'
/** Effective stat (with item modifiers) for UI display. */
export function effectiveStatOf(adventure: Adventure, run: RunState, characterId: string, statId: string): number {
  return effectiveStat({ idx: indexAdventure(adventure), state: run, rng: _rng(0), actor: 'view', actionType: 'view' }, characterId, statId)
}
export { getCombatView, type CombatView, type HeroCombatView, type CombatantView } from './combat'
export { withDungeons, playableAdventure, getDungeonMap, defaultDungeonConfig, generateDungeon, type DungeonMapView } from './dungeon'
export * from './commands'
