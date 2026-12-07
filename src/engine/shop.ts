/**
 * Merchants: buying and selling with currencies.
 */
import type { Adventure, Price, RunState, ShopDef } from '../schema'
import { evaluate } from './conditions'
import { indexAdventure, log, type EngineContext } from './context'
import { modifierTotal } from './odds'
import { createRng } from './rng'
import { activeGroup, changeItem, changeMoney, characterName, currencyLabel, inventoryOf, isDead, moneyOf } from './state'

export interface ShopItemView {
  itemId: string
  name: string
  price?: Price // undefined = not for sale (no price)
  remaining?: number // undefined = unlimited
  affordable: boolean
}

export interface ShopView {
  shop: ShopDef
  buyerId?: string
  items: ShopItemView[]
  sellPrices: Record<string, Price> // itemId -> what the shop pays (only if it buys)
}

function shopById(ctx: EngineContext, id: string): ShopDef | undefined {
  return ctx.idx.adventure.shops?.find((s) => s.id === id)
}

/** Final price for a buyer. */
export function priceFor(ctx: EngineContext, shop: ShopDef, itemId: string, buyerId: string | undefined): Price | undefined {
  const line = shop.stock.find((l) => l.itemId === itemId)
  const base = line?.price ?? ctx.idx.items.get(itemId)?.value
  if (!base) return undefined
  const saved = ctx.state.currentActorIds
  if (buyerId) ctx.state.currentActorIds = [buyerId]
  const pct = modifierTotal(ctx, shop.priceModifiers, { bindings: {}, selfId: buyerId }).total
  ctx.state.currentActorIds = saved
  const amount = Math.max(0, Math.round((base.amount * (shop.priceMultiplier ?? 1) * (100 + pct)) / 100))
  return { currencyId: base.currencyId, amount }
}

function remaining(ctx: EngineContext, shop: ShopDef, itemId: string): number | undefined {
  const line = shop.stock.find((l) => l.itemId === itemId)
  if (line?.qty === undefined) return undefined
  return ctx.state.shopStock?.[shop.id]?.[itemId] ?? line.qty
}

/** The shop at the active group's node, from the acting character's point of view. */
export function shopHere(adventure: Adventure, state: RunState): ShopView | undefined {
  const ctx: EngineContext = { idx: indexAdventure(adventure), state: structuredClone(state), rng: createRng(0), actor: 'view', actionType: 'view' }
  const node = ctx.idx.nodes.get(activeGroup(ctx).nodeId)
  const shop = node?.shopId ? shopById(ctx, node.shopId) : undefined
  if (!shop) return undefined
  const buyerId = ctx.state.currentActorIds[0]
  const items: ShopItemView[] = shop.stock
    .filter((l) => evaluate(ctx, l.visibleIf, { bindings: {} }))
    .map((l) => {
      const price = priceFor(ctx, shop, l.itemId, buyerId)
      const rem = remaining(ctx, shop, l.itemId)
      const have = buyerId && price ? (moneyOf(ctx, buyerId)[price.currencyId] ?? 0) : 0
      return {
        itemId: l.itemId,
        name: ctx.idx.items.get(l.itemId)?.name ?? l.itemId,
        price,
        remaining: rem,
        affordable: !!price && have >= price.amount && rem !== 0,
      }
    })
  const sellPrices: Record<string, Price> = {}
  if (shop.buybackRate !== undefined && buyerId) {
    for (const itemId of Object.keys(inventoryOf(ctx, buyerId))) {
      const v = ctx.idx.items.get(itemId)?.value
      if (v) sellPrices[itemId] = { currencyId: v.currencyId, amount: Math.round(v.amount * shop.buybackRate) }
    }
  }
  return { shop, buyerId, items, sellPrices }
}

function shopOpenHere(ctx: EngineContext, shopId: string): ShopDef | undefined {
  const node = ctx.idx.nodes.get(activeGroup(ctx).nodeId)
  if (node?.shopId !== shopId && !(ctx.state.mode === 'dm' && ctx.actor === 'dm')) return undefined
  return shopById(ctx, shopId)
}

export function buyItem(ctx: EngineContext, shopId: string, itemId: string, characterId: string, qty: number): void {
  const shop = shopOpenHere(ctx, shopId)
  if (!shop) return log(ctx, { kind: 'system', message: "There's no such shop here." })
  if (!ctx.state.characters[characterId] || isDead(ctx, characterId)) return log(ctx, { kind: 'system', message: 'They can’t shop right now.' })
  const line = shop.stock.find((l) => l.itemId === itemId)
  if (!line || !evaluate(ctx, line.visibleIf, { bindings: {} })) return log(ctx, { kind: 'system', message: "That's not for sale." })
  const price = priceFor(ctx, shop, itemId, characterId)
  if (!price) return log(ctx, { kind: 'system', message: "That's not for sale." })
  const rem = remaining(ctx, shop, itemId)
  if (rem !== undefined && rem < qty) return log(ctx, { kind: 'system', message: `Only ${rem} left.` })
  const total = price.amount * qty
  if ((moneyOf(ctx, characterId)[price.currencyId] ?? 0) < total) {
    return log(ctx, { kind: 'system', message: `${characterName(ctx, characterId)} can't afford that (${currencyLabel(ctx, price.currencyId, total)}).` })
  }
  changeMoney(ctx, characterId, price.currencyId, -total)
  changeItem(ctx, characterId, itemId, qty)
  if (rem !== undefined) ((ctx.state.shopStock ??= {})[shop.id] ??= {})[itemId] = rem - qty
  log(ctx, {
    kind: 'effect',
    message: `${characterName(ctx, characterId)} buys ${qty}× ${ctx.idx.items.get(itemId)?.name ?? itemId} for ${currencyLabel(ctx, price.currencyId, total)}.`,
  })
}

export function sellItem(ctx: EngineContext, shopId: string, itemId: string, characterId: string, qty: number): void {
  const shop = shopOpenHere(ctx, shopId)
  if (!shop) return log(ctx, { kind: 'system', message: "There's no such shop here." })
  if (shop.buybackRate === undefined) return log(ctx, { kind: 'system', message: `${shop.name} doesn't buy items.` })
  const v = ctx.idx.items.get(itemId)?.value
  if (!v) return log(ctx, { kind: 'system', message: 'Nobody wants that.' })
  const sold = -changeItem(ctx, characterId, itemId, -qty)
  if (!sold) return log(ctx, { kind: 'system', message: `${characterName(ctx, characterId)} doesn't have that.` })
  const pay = Math.round(v.amount * shop.buybackRate) * sold
  changeMoney(ctx, characterId, v.currencyId, pay)
  const line = shop.stock.find((l) => l.itemId === itemId)
  if (line?.qty !== undefined) ((ctx.state.shopStock ??= {})[shop.id] ??= {})[itemId] = (remaining(ctx, shop, itemId) ?? 0) + sold
  log(ctx, {
    kind: 'effect',
    message: `${characterName(ctx, characterId)} sells ${sold}× ${ctx.idx.items.get(itemId)?.name ?? itemId} for ${currencyLabel(ctx, v.currencyId, pay)}.`,
  })
}
