/**
 * Party management actions.
 */
import { SYSTEM_TAGS } from '../schema'
import { log, type EngineContext } from './context'
import { activeGroup, changeItem, characterName, groupOf, hasTag, inventoryOf, isDead, isGhost, livingMembers } from './state'

export function setActingCharacter(ctx: EngineContext, characterId: string): void {
  const g = activeGroup(ctx)
  if (!g.characterIds.includes(characterId)) {
    log(ctx, { kind: 'system', message: `${characterName(ctx, characterId)} isn't here.` })
    return
  }
  if (isDead(ctx, characterId) && !isGhost(ctx, characterId)) {
    log(ctx, { kind: 'system', message: `${characterName(ctx, characterId)} can't act.` })
    return
  }
  ctx.state.currentActorIds = [characterId]
}

export function splitParty(ctx: EngineContext, characterIds: string[]): void {
  const s = ctx.state
  const g = activeGroup(ctx)
  if (ctx.idx.adventure.settings.partyMode !== 'allowSplit') {
    log(ctx, { kind: 'system', message: "This adventure doesn't allow splitting the party." })
    return
  }
  if (!hasTag(ctx, { scope: 'node', id: g.nodeId }, SYSTEM_TAGS.allowSplit) && !(s.mode === 'dm' && ctx.actor === 'dm')) {
    log(ctx, { kind: 'system', message: "The party can't split up here." })
    return
  }
  const ids = characterIds.filter((id) => g.characterIds.includes(id))
  if (ids.length === 0 || ids.length >= g.characterIds.length) {
    log(ctx, { kind: 'system', message: 'Pick some (not all) of the group to split off.' })
    return
  }
  const n = Math.max(0, ...s.groups.map((x) => Number(x.id.replace(/\D/g, '')) || 0)) + 1
  const ng = { id: `g${n}`, characterIds: ids, nodeId: g.nodeId, returnStack: [...g.returnStack], beat: g.beat }
  g.characterIds = g.characterIds.filter((id) => !ids.includes(id))
  s.groups.push(ng)
  s.activeGroupId = ng.id
  s.currentActorIds = livingMembers(ctx, ng.id).slice(0, 1)
  log(ctx, { kind: 'system', message: `The party splits: ${ids.map((i) => characterName(ctx, i)).join(', ')} go their own way.` })
}

export function switchGroup(ctx: EngineContext, groupId: string): void {
  const s = ctx.state
  const g = s.groups.find((x) => x.id === groupId)
  if (!g) {
    log(ctx, { kind: 'system', message: 'No such group.' })
    return
  }
  const canAct = g.characterIds.some((id) => !isDead(ctx, id) || isGhost(ctx, id))
  if (!canAct && !(s.mode === 'dm' && ctx.actor === 'dm')) {
    log(ctx, { kind: 'system', message: 'Nobody in that group can act.' })
    return
  }
  s.activeGroupId = g.id
  const living = livingMembers(ctx, g.id)
  s.currentActorIds = living.length ? [living[0]] : g.characterIds.filter((id) => isGhost(ctx, id)).slice(0, 1)
  log(ctx, { kind: 'system', message: `Now following ${g.characterIds.map((i) => characterName(ctx, i)).join(', ')}.` })
}

export function transferItemAction(ctx: EngineContext, from: string, to: string, itemId: string, qty: number): void {
  if (ctx.idx.adventure.settings.inventoryMode === 'shared') {
    log(ctx, { kind: 'system', message: 'The party shares one inventory.' })
    return
  }
  if (groupOf(ctx, from)?.id !== groupOf(ctx, to)?.id) {
    log(ctx, { kind: 'system', message: 'They need to be together to hand over items.' })
    return
  }
  if (isDead(ctx, from) || isDead(ctx, to)) {
    log(ctx, { kind: 'system', message: "The dead can't trade items." })
    return
  }
  const moved = -changeItem(ctx, from, itemId, -qty)
  if (!moved) {
    log(ctx, { kind: 'system', message: `${characterName(ctx, from)} doesn't have that.` })
    return
  }
  changeItem(ctx, to, itemId, moved)
  log(ctx, {
    kind: 'effect',
    message: `${characterName(ctx, from)} gives ${moved}× ${ctx.idx.items.get(itemId)?.name ?? itemId} to ${characterName(ctx, to)}.`,
  })
}

export function useItem(ctx: EngineContext, characterId: string, itemId: string): void {
  const item = ctx.idx.items.get(itemId)
  if (!item || (inventoryOf(ctx, characterId)[itemId] ?? 0) <= 0) {
    log(ctx, { kind: 'system', message: `${characterName(ctx, characterId)} doesn't have that.` })
    return
  }
  if (isDead(ctx, characterId)) {
    log(ctx, { kind: 'system', message: "The dead can't use items." })
    return
  }
  if (!item.onUse?.length && !item.consumable) {
    log(ctx, { kind: 'system', message: `${item.name} can't be used like that.` })
    return
  }
  log(ctx, { kind: 'move', message: `${characterName(ctx, characterId)} uses ${item.name}.` })
  const effects = [...(item.onUse ?? [])]
  if (item.consumable) effects.push({ type: 'removeItem', target: { type: 'character', characterId }, itemId, qty: 1 })
  ctx.state.execStack.push({
    effects,
    index: 0,
    bindings: {},
    context: { selfId: characterId, sourceIds: [characterId], reactionDepth: 0, label: `Item: ${item.name}` },
  })
}
