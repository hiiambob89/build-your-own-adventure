/**
 * Small form controls used by the editor panels.
 * JsonField: edit any schema-typed value as JSON; validated with zod on blur (bad JSON never reaches the adventure).
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { z } from 'zod'
import type { Adventure } from '../schema'
import { nodeOptions } from './util'

export function TextField({
  label,
  value,
  onChange,
  multiline,
  placeholder,
  hint,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  multiline?: boolean
  placeholder?: string
  hint?: ReactNode
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {multiline ? (
        <textarea value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <span className="hint">{hint}</span>}
    </label>
  )
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  placeholder,
}: {
  label: string
  value: number | undefined
  onChange: (v: number | undefined) => void
  min?: number
  max?: number
  placeholder?: string
}) {
  return (
    <label className="inline">
      <span>{label}</span>
      <input type="number" value={value ?? ''} min={min} max={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
    </label>
  )
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  inline = true,
}: {
  label: string
  value: T | undefined
  options: { value: T | ''; label: string }[]
  onChange: (v: T | undefined) => void
  inline?: boolean
}) {
  const sel = (
    <select value={value ?? ''} onChange={(e) => onChange((e.target.value || undefined) as T | undefined)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
  return inline ? (
    <label className="inline">
      <span>{label}</span>
      {sel}
    </label>
  ) : (
    <label className="field">
      <span>{label}</span>
      {sel}
    </label>
  )
}

export function CheckField({ label, value, onChange, hint }: { label: string; value: boolean | undefined; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="inline" title={hint}>
      <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

/** Where a choice leads: any scene, plus "Stay here" and (in encounters) "Return to the path". */
export function TargetSelect({
  adventure,
  value,
  onChange,
  label = 'Leads to',
  allowReturn,
}: {
  adventure: Adventure
  value: string
  onChange: (v: string) => void
  label?: string
  allowReturn?: boolean
}) {
  const opts = nodeOptions(adventure)
  const known = value === '$stay' || value === '$return' || opts.some((o) => o.id === value)
  return (
    <label className="inline">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="$stay">↺ Stay here (explore)</option>
        {allowReturn && <option value="$return">↩ Return to the path</option>}
        {!known && <option value={value}>⚠ missing: {value}</option>}
        {opts.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * JSON editor for a schema-typed value. `value === undefined` shows an empty box; clearing the box sets undefined.
 */
export function JsonField<T>({
  label,
  value,
  schema,
  onChange,
  hint,
  example,
  rows = 6,
}: {
  label: string
  value: T | undefined
  schema: z.ZodType<T>
  onChange: (v: T | undefined) => void
  hint?: ReactNode
  example?: unknown
  rows?: number
}) {
  const fmt = (v: T | undefined) => (v === undefined ? '' : JSON.stringify(v, null, 2))
  const [text, setText] = useState(fmt(value))
  const [err, setErr] = useState<string>()
  useEffect(() => {
    setText(fmt(value))
    setErr(undefined)
  }, [value])
  const commit = () => {
    if (text.trim() === '') {
      setErr(undefined)
      if (value !== undefined) onChange(undefined)
      return
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch (e) {
      return setErr(`Not valid JSON: ${(e as Error).message}`)
    }
    const r = schema.safeParse(parsed)
    if (!r.success)
      return setErr(
        r.error.issues
          .slice(0, 4)
          .map((i) => `${i.path.join('.') || '(top)'}: ${i.message}`)
          .join('\n'),
      )
    setErr(undefined)
    onChange(r.data)
  }
  return (
    <label className="field">
      <span>{label}</span>
      <textarea
        className="code"
        rows={rows}
        value={text}
        placeholder={example !== undefined ? `e.g. ${JSON.stringify(example)}` : ''}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) commit()
        }}
        spellCheck={false}
      />
      {err && <span className="err">{err}</span>}
      {hint && <span className="hint">{hint}</span>}
    </label>
  )
}

export function Section({
  title,
  children,
  right,
  collapsible,
  defaultOpen = true,
  badge,
}: {
  title: string
  children: ReactNode
  right?: ReactNode
  collapsible?: boolean
  defaultOpen?: boolean
  badge?: string
}) {
  if (collapsible)
    return (
      <details className="section" open={defaultOpen}>
        <summary>
          <span>{title}</span>
          {badge && <span className="section-badge">{badge}</span>}
          {right}
        </summary>
        <div className="section-body">{children}</div>
      </details>
    )
  return (
    <>
      <h3 style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{title}</span>
        {right}
      </h3>
      {children}
    </>
  )
}
