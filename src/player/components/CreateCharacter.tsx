/** Make a character from a class: name, class, and a few bonus stat points. Used on the play/DM screens and on phones. */
import { useState } from 'react'
import type { Adventure } from '../../schema'

export interface NewCharacter {
  name: string
  classId?: string
  bonus: Record<string, number>
}

export function CreateCharacterForm({ adventure, dm = false, onCreate, onCancel }: { adventure: Adventure; dm?: boolean; onCreate: (c: NewCharacter) => void; onCancel?: () => void }) {
  const [name, setName] = useState('')
  const [classId, setClassId] = useState(adventure.classes[0]?.id ?? '')
  const [bonus, setBonus] = useState<Record<string, number>>({})
  const budget = adventure.settings.creationPoints ?? 3
  const spent = Object.values(bonus).reduce((a, b) => a + b, 0)
  const cls = adventure.classes.find((c) => c.id === classId)
  const left = budget - spent
  return (
    <div className="create-char" aria-label="New character">
      <label className="field">
        <span>Name</span>
        <input aria-label="Character name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Tess" />
      </label>
      {adventure.classes.length > 0 && (
        <label className="field">
          <span>Class</span>
          <select aria-label="Class" value={classId} onChange={(e) => setClassId(e.target.value)}>
            {adventure.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {cls?.description && <p className="member-sub">{cls.description}</p>}
      {adventure.stats.length > 0 && (
        <>
          <div className="member-sub">
            Bonus points: {left} of {budget} left{dm ? ' (the DM can go over)' : ''}
          </div>
          <div className="create-stats">
            {adventure.stats.map((st) => {
              const base = cls?.baseStats[st.id] ?? st.default
              const add = bonus[st.id] ?? 0
              const atMax = st.max !== undefined && base + add >= st.max
              return (
                <div key={st.id} className="create-stat">
                  <span>{st.name}</span>
                  <button className="btn small ghost" aria-label={`Less ${st.name}`} disabled={!add} onClick={() => setBonus({ ...bonus, [st.id]: add - 1 })}>
                    −
                  </button>
                  <b>{base + add}</b>
                  <button className="btn small ghost" aria-label={`More ${st.name}`} disabled={(!dm && left <= 0) || atMax} onClick={() => setBonus({ ...bonus, [st.id]: add + 1 })}>
                    +
                  </button>
                </div>
              )
            })}
          </div>
        </>
      )}
      <div className="inline">
        <button className="btn primary" disabled={!name.trim() || (!dm && left < 0)} onClick={() => onCreate({ name: name.trim(), classId: classId || undefined, bonus })}>
          Create character
        </button>
        {onCancel && (
          <button className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </div>
  )
}
