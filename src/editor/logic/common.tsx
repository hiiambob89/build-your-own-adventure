/**
 * Shared bits for the visual logic editors: context (adventure + bindings in scope), pickers, the JSON escape hatch.
 */
import { createContext, useContext, useState, type ReactNode } from 'react'
import type { z } from 'zod'
import type { NameLookup } from '../../engine/conditions'
import type { Adventure } from '../../schema'
import { JsonField } from '../fields'

export interface LogicCtx {
  adventure: Adventure
  /** names remembered earlier in this chain (`as`), offered as targets */
  bindings: string[]
  /** inside an encounter scene ('$return' allowed) */
  inEncounter?: boolean
  /** `self` is meaningful here (filters, reactions, item onUse, tag/item/class triggers) */
  hasSelf?: boolean
}
export const LogicContext = createContext<LogicCtx | undefined>(undefined)
export function useLogic(): LogicCtx {
  const c = useContext(LogicContext)
  if (!c) throw new Error('LogicContext missing')
  return c
}

export function namesFor(a: Adventure): NameLookup {
  return (kind, id) => {
    switch (kind) {
      case 'stat':
        return a.stats.find((x) => x.id === id)?.name ?? id
      case 'tag':
        return a.tags.find((x) => x.id === id)?.name ?? id
      case 'item':
        return a.items.find((x) => x.id === id)?.name ?? id
      case 'class':
        return a.classes.find((x) => x.id === id)?.name ?? id
      case 'character':
        return a.characters.find((x) => x.id === id)?.name ?? id
      case 'node':
        return a.nodes.find((x) => x.id === id)?.title ?? a.pools.flatMap((p) => p.entries).find((e) => e.node.id === id)?.node.title ?? id
      case 'pool':
        return a.pools.find((x) => x.id === id)?.name ?? id
      case 'entry':
        return a.pools.flatMap((p) => p.entries).find((e) => e.id === id)?.name ?? id
      case 'lore':
        return a.lore?.find((x) => x.id === id)?.title ?? id
      case 'currency':
        return a.currencies?.find((x) => x.id === id)?.name ?? id
    }
  }
}

export type PickKind = 'stat' | 'tag' | 'item' | 'class' | 'character' | 'node' | 'pool' | 'entry' | 'lore' | 'currency' | 'enemy' | 'ability'

export function optionsFor(a: Adventure, kind: PickKind, filter?: (x: { id: string }) => boolean): { id: string; label: string }[] {
  const pick = <T extends { id: string }>(xs: T[], label: (x: T) => string) => xs.filter((x) => !filter || filter(x)).map((x) => ({ id: x.id, label: label(x) }))
  switch (kind) {
    case 'stat':
      return pick(a.stats, (x) => x.name)
    case 'tag':
      return pick(a.tags, (x) => `${x.name}${x.kind === 'skill' ? ' (skill)' : x.kind === 'status' ? ' (status)' : ''}`)
    case 'item':
      return pick(a.items, (x) => x.name)
    case 'class':
      return pick(a.classes, (x) => x.name)
    case 'character':
      return pick(a.characters, (x) => x.name)
    case 'node':
      return [...pick(a.nodes, (x) => x.title), ...a.pools.flatMap((p) => p.entries.map((e) => ({ id: e.node.id, label: `${p.name}: ${e.node.title}` })))]
    case 'pool':
      return pick(a.pools, (x) => x.name)
    case 'entry':
      return a.pools.flatMap((p) => p.entries.map((e) => ({ id: e.id, label: `${p.name}: ${e.name}` })))
    case 'lore':
      return pick(a.lore ?? [], (x) => x.title)
    case 'currency':
      return pick(a.currencies ?? [], (x) => x.name)
    case 'enemy':
      return pick(a.enemies, (x) => x.name)
    case 'ability':
      return pick(a.abilities ?? [], (x) => x.name)
  }
}

/** Dropdown of adventure things (items, tags, …). Shows a warning entry if the id is unknown. */
export function Pick({ kind, value, onChange, label, filter, allowEmpty }: { kind: PickKind; value: string | undefined; onChange: (id: string) => void; label?: string; filter?: (x: { id: string }) => boolean; allowEmpty?: string }) {
  const { adventure } = useLogic()
  const opts = optionsFor(adventure, kind, filter)
  const known = !value || opts.some((o) => o.id === value)
  const sel = (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={label ?? kind}>
      {(allowEmpty !== undefined || !value) && <option value="">{allowEmpty ?? `Choose ${kind}…`}</option>}
      {!known && <option value={value}>⚠ missing: {value}</option>}
      {opts.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  )
  return label ? (
    <label className="inline">
      <span>{label}</span>
      {sel}
    </label>
  ) : (
    sel
  )
}

export function Num({ value, onChange, label, min, max, step, ariaLabel }: { value: number | undefined; onChange: (v: number) => void; label?: string; min?: number; max?: number; step?: number; ariaLabel?: string }) {
  const input = <input type="number" value={value ?? ''} min={min} max={max} step={step} aria-label={ariaLabel ?? label} onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))} />
  return label ? (
    <label className="inline">
      <span>{label}</span>
      {input}
    </label>
  ) : (
    input
  )
}

export function Txt({ value, onChange, label, placeholder, wide }: { value: string | undefined; onChange: (v: string) => void; label?: string; placeholder?: string; wide?: boolean }) {
  const input = <input value={value ?? ''} placeholder={placeholder} aria-label={label} onChange={(e) => onChange(e.target.value)} style={wide ? { flex: 1 } : undefined} />
  return label ? (
    <label className="inline">
      <span>{label}</span>
      {input}
    </label>
  ) : (
    input
  )
}

export function Sel<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  const sel = (
    <select value={value} aria-label={label} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
  return label ? (
    <label className="inline">
      <span>{label}</span>
      {sel}
    </label>
  ) : (
    sel
  )
}

/** Visual editor with a "JSON" escape hatch toggle. */
export function WithJson<T>({ title, value, schema, onChange, children, defaultOpen = true }: { title: string; value: T | undefined; schema: z.ZodType<T>; onChange: (v: T | undefined) => void; children: ReactNode; defaultOpen?: boolean }) {
  const [json, setJson] = useState(false)
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="logic-field">
      <div className="logic-head">
        <button className="logic-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? '▾' : '▸'} {title}
        </button>
        {open && (
          <button className="btn small ghost" onClick={() => setJson(!json)} title="Edit as JSON">
            {json ? 'Visual' : '{ }'}
          </button>
        )}
      </div>
      {open && (json ? <JsonField label="" value={value} schema={schema} onChange={onChange} rows={8} /> : children)}
    </div>
  )
}
