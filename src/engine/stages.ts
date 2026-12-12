/**
 * Boss stages: an enemy with `stages` changes form as its HP falls. A hit can't skip a stage —
 * HP stops at the next stage's threshold and the enemy changes (pop-up text, new name, new attacks).
 */
import type { DodgeAttack, EnemyDef, EnemyStage } from '../schema'
import { log, type EngineContext } from './context'

const defOf = (ctx: EngineContext, id: string): EnemyDef | undefined => {
  const c = ctx.state.characters[id]
  return c?.enemy ? ctx.idx.enemies.get(c.enemy.enemyId) : undefined
}

/** The stage the enemy is in (undefined = its first form). */
export function stageOf(ctx: EngineContext, id: string): EnemyStage | undefined {
  const c = ctx.state.characters[id]
  const i = c?.enemy?.stage ?? 0
  return i > 0 ? defOf(ctx, id)?.stages?.[i - 1] : undefined
}

/** The attack for this turn: the stage's sequence or single attack, else the enemy's own (sequence first). */
export function attackFor(ctx: EngineContext, id: string, turn: number): DodgeAttack {
  const st = stageOf(ctx, id)
  const def = defOf(ctx, id)
  const seq = st ? (st.attacks?.length ? st.attacks : st.dodge ? [st.dodge] : def?.attacks?.length ? def.attacks : undefined) : def?.attacks
  if (seq?.length) return seq[turn % seq.length]
  return (st?.dodge ?? def?.dodge) ?? {}
}

/** 1 = first form, 2 = after the first change, … (what ACT `stages` refer to). */
export const stageNumber = (ctx: EngineContext, id: string) => (ctx.state.characters[id]?.enemy?.stage ?? 0) + 1

/**
 * HP after a hit, for an enemy with stages: never below the next stage's threshold (so no stage is skipped).
 * Call before applying the damage; then `maybeAdvanceStage` after.
 */
export function clampToNextStage(ctx: EngineContext, id: string, newHp: number): number {
  const c = ctx.state.characters[id]
  const next = defOf(ctx, id)?.stages?.[c?.enemy?.stage ?? 0]
  return next && newHp < next.atHp ? next.atHp : newHp
}

/** After damage: change form if HP is at or below the next stage's threshold. */
export function maybeAdvanceStage(ctx: EngineContext, id: string): void {
  const c = ctx.state.characters[id]
  if (!c?.enemy || !c.hp || c.hp.current <= 0) return
  const def = defOf(ctx, id)
  const i = c.enemy.stage ?? 0
  const next = def?.stages?.[i]
  if (!next || c.hp.current > next.atHp) return
  c.enemy.stage = i + 1
  if (ctx.state.combat) ((ctx.state.combat.said = 0), (ctx.state.combat.turn = 0)) // its new lines and attacks start from the first
  const before = c.name
  if (next.name) c.name = next.name
  if (next.healTo) c.hp.current = Math.min(c.hp.max, next.healTo)
  log(ctx, { kind: 'message', message: next.text ?? `${before} changes.`, detail: { popup: next.name ?? before } })
}
