/** Watches HP between renders and returns short-lived "−3" / "+2" effects per combatant, for hit flashes and floating numbers. */
import { useEffect, useRef, useState } from 'react'

export interface HpFx {
  delta: number
  key: number
}
let seq = 0

export function useHpFx(list: { id: string; hp?: { current: number } }[]): Record<string, HpFx> {
  const prev = useRef(new Map<string, number>())
  const [fx, setFx] = useState<Record<string, HpFx>>({})
  const sig = list.map((c) => `${c.id}:${c.hp?.current ?? ''}`).join('|')
  useEffect(() => {
    const next: Record<string, HpFx> = {}
    for (const c of list) {
      if (!c.hp) continue
      const before = prev.current.get(c.id)
      if (before !== undefined && before !== c.hp.current) next[c.id] = { delta: c.hp.current - before, key: ++seq }
      prev.current.set(c.id, c.hp.current)
    }
    const ids = Object.keys(next)
    if (!ids.length) return
    setFx((f) => ({ ...f, ...next }))
    const t = setTimeout(() => setFx((f) => Object.fromEntries(Object.entries(f).filter(([id, v]) => !ids.includes(id) || v.key !== next[id].key))), 1200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])
  return fx
}

/** Class for the card while an effect is showing. */
export const fxClass = (f?: HpFx) => (f ? (f.delta < 0 ? ' fx-hit' : ' fx-heal') : '')
