/**
 * Placeholders in node text. Ticket E-23.
 *   {acting.name} {initiator.name} {<binding>.name}  character names
 *   {enemies.<enemyId>}  count in the active encounter
 *   {= <formula>}  any formula, e.g. {= game.alarm-level * 10}
 * Unknown placeholders render as-is (so authors see the typo) and validation warns.
 */
import { notImplemented, type EngineContext } from './context'

export function renderText(_ctx: EngineContext, _text: string): string {
  return notImplemented('E-23')
}
