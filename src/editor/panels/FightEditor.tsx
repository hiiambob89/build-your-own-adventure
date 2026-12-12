/** Encounter editor parts: a visual enemy list and the fight outcomes (victory / defeat / flee). */
import type { Adventure, CombatSpec, EncounterEntry, Outcome } from '../../schema'
import { CheckField, SelectField, TextField } from '../fields'
import { LogicContext, Num, Pick } from '../logic/common'
import { ChanceField, EffectsField } from '../logic/fields'

export function EnemyGroupsEditor({ adventure, value, onChange }: { adventure: Adventure; value: EncounterEntry['enemies']; onChange: (v: EncounterEntry['enemies']) => void }) {
  const list = value ?? []
  const set = (i: number, patch: Partial<NonNullable<EncounterEntry['enemies']>[number]>) => onChange(list.map((g, k) => (k === i ? { ...g, ...patch } : g)))
  return (
    <LogicContext.Provider value={{ adventure, bindings: [] }}>
      <h3>Enemies</h3>
      {list.map((g, i) => {
        const min = typeof g.count === 'number' ? g.count : g.count.min
        const max = typeof g.count === 'number' ? g.count : g.count.max
        const setCount = (a: number, b: number) => set(i, { count: a === b ? a : { min: Math.min(a, b), max: Math.max(a, b) } })
        return (
          <div className="inline" key={i}>
            <Num ariaLabel="Fewest" value={min} min={0} onChange={(n) => setCount(n, Math.max(n, max))} />
            <span>to</span>
            <Num ariaLabel="Most" value={max} min={0} onChange={(n) => setCount(Math.min(min, n), n)} />
            <span>×</span>
            <Pick kind="enemy" value={g.enemyId} onChange={(enemyId) => set(i, { enemyId })} />
            <button className="btn small ghost danger" onClick={() => onChange(list.filter((_, k) => k !== i).length ? list.filter((_, k) => k !== i) : undefined)}>
              ✕
            </button>
          </div>
        )
      })}
      {adventure.enemies.length ? (
        <button className="btn small" onClick={() => onChange([...list, { enemyId: adventure.enemies[0].id, count: 1 }])}>
          + enemies
        </button>
      ) : (
        <p className="hint">Make enemies in the Enemies tab first.</p>
      )}
    </LogicContext.Provider>
  )
}

function OutcomeEditor({ adventure, title, value, onChange }: { adventure: Adventure; title: string; value: Outcome; onChange: (o: Outcome) => void }) {
  return (
    <div className="subcard">
      <h3>{title}</h3>
      <LogicContext.Provider value={{ adventure, bindings: [] }}>
        <div className="inline">
          <span>Then go to</span>
          <select aria-label={`${title}: destination`} value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })}>
            <option value="$return">↩ back to the path</option>
            {adventure.nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))}
          </select>
        </div>
      </LogicContext.Provider>
      <TextField label="Text shown" value={value.text ?? ''} onChange={(text) => onChange({ ...value, text: text || undefined })} />
      <EffectsField title="Effects (e.g. loot, tags)" value={value.effects} onChange={(effects) => onChange({ ...value, effects })} ctx={{ adventure }} />
    </div>
  )
}

export function FightEditor({ adventure, value, onChange }: { adventure: Adventure; value: CombatSpec | undefined; onChange: (v: CombatSpec | undefined) => void }) {
  const spec: CombatSpec = value ?? { victory: { to: '$return' } }
  const set = (patch: Partial<CombatSpec>) => onChange({ ...spec, ...patch })
  return (
    <div>
      <p className="hint">
        Heroes act once per round (Attack, an ability, Defend, an item, or Flee), then the enemies act. You set how each way of ending the fight plays out. Hit chances and default damage are in
        Settings → Combat.
      </p>
      <TextField label="Opening line" value={spec.intro ?? ''} onChange={(intro) => set({ intro: intro || undefined })} />
      <SelectField
        label="Style"
        value={spec.style ?? 'classic'}
        options={[
          { value: 'classic', label: 'Classic (enemy attacks roll to hit)' },
          { value: 'dodge', label: 'Dodge — Undertale-style (players dodge each attack)' },
        ]}
        onChange={(style) => set({ style: style === 'dodge' ? 'dodge' : undefined })}
      />
      {spec.style === 'dodge' && (
        <p className="hint">
          Each enemy attack becomes a short bullet-dodge mini-game for the hero it targets. Damage is per hit (halved when defending). Tune each enemy under its Undertale-style section.
        </p>
      )}
      <SelectField
        label="Attacking"
        value={spec.attack ?? 'roll'}
        options={[
          { value: 'roll', label: 'Roll to hit (stats vs defense)' },
          { value: 'timing', label: 'Strike bar — press at the right moment; dead centre is a critical' },
        ]}
        onChange={(attack) => set({ attack: attack === 'timing' ? 'timing' : undefined })}
      />
      <CheckField label="Ambush (enemies act first)" value={spec.enemiesFirst} onChange={(enemiesFirst) => set({ enemiesFirst: enemiesFirst || undefined })} />
      <OutcomeEditor adventure={adventure} title="🏆 Victory" value={spec.victory} onChange={(victory) => set({ victory })} />
      <CheckField
        label="Defeat is not death (everyone wakes at 1 HP)"
        value={!!spec.defeat}
        onChange={(on) => set({ defeat: on ? { to: '$return', text: 'You wake up later, battered.' } : undefined })}
      />
      {spec.defeat ? (
        <OutcomeEditor adventure={adventure} title="💀 Defeat" value={spec.defeat} onChange={(defeat) => set({ defeat })} />
      ) : (
        <p className="hint">Without a defeat outcome, a full wipe uses the normal death and game-over rules.</p>
      )}
      <CheckField label="Pacifist ending (every enemy spared)" value={!!spec.pacifist} onChange={(on) => set({ pacifist: on ? { to: '$return', text: 'Nobody had to get hurt.' } : undefined })} />
      {spec.pacifist && <OutcomeEditor adventure={adventure} title="🕊 Pacifist" value={spec.pacifist} onChange={(pacifist) => set({ pacifist })} />}
      <CheckField label="The party can flee" value={!!spec.flee} onChange={(on) => set({ flee: on ? { chance: { base: 50 }, outcome: { to: '$return' } } : undefined })} />
      {spec.flee && (
        <>
          <ChanceField title="Chance to flee" value={spec.flee.chance} onChange={(chance) => set({ flee: { ...spec.flee!, chance } })} ctx={{ adventure, hasSelf: true }} />
          <OutcomeEditor adventure={adventure} title="🏃 Fled" value={spec.flee.outcome} onChange={(outcome) => set({ flee: { ...spec.flee!, outcome } })} />
          <LogicContext.Provider value={{ adventure, bindings: [] }}>
            <div className="inline">
              <span>Remember survivors with game tag</span>
              <Pick kind="tag" value={spec.flee.fledTag} allowEmpty="(none)" onChange={(fledTag) => set({ flee: { ...spec.flee!, fledTag: fledTag || undefined } })} />
            </div>
          </LogicContext.Provider>
          <p className="hint">The tag's value is how many enemies were left, so another encounter can bring them back ("Only if" that tag is set).</p>
        </>
      )}
    </div>
  )
}
