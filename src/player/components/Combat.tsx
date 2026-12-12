/** The fight panel: enemies with health, then one row per hero with their actions for this round. */
import { useState } from 'react'
import type { CombatantView, CombatView, HeroCombatView } from '../../engine'
import type { Action } from '../../schema'
import { fxClass, useHpFx, type HpFx } from './useHpFx'
import { AttackBar } from './AttackBar'

type Pending = { heroId: string; act: 'attack' | 'ability' | 'spare'; abilityId?: string; side: 'enemy' | 'ally'; label: string }

function Pop({ f }: { f?: HpFx }) {
  if (!f) return null
  return (
    <span key={f.key} className={`hp-pop ${f.delta < 0 ? 'hit' : 'heal'}`} aria-hidden="true">
      {f.delta > 0 ? '+' : ''}
      {f.delta}
    </span>
  )
}

function Hp({ c }: { c: CombatantView }) {
  if (!c.hp) return null
  const low = c.hp.current <= c.hp.max / 3
  return (
    <>
      <div className={`hpbar${low ? ' low' : ''}`} aria-label={`HP ${c.hp.current} of ${c.hp.max}`}>
        <div style={{ width: `${Math.max(0, c.hp.current / c.hp.max) * 100}%` }} />
      </div>
      <span className="member-sub">
        HP {Math.max(0, c.hp.current)}/{c.hp.max}
      </span>
    </>
  )
}

function Tags({ c }: { c: CombatantView }) {
  if (!c.tags.length) return null
  return (
    <div className="chips">
      {c.tags.map((t) => (
        <span key={t.id} className="chip status">
          {t.name}
          {t.value !== undefined ? ` ${t.value}` : ''}
        </span>
      ))}
    </div>
  )
}

export function CombatPanel({ combat, dm, showOdds, disabled, dispatch }: { combat: CombatView; dm: boolean; showOdds: boolean; disabled: boolean; dispatch: (a: Action) => void }) {
  const [pending, setPending] = useState<Pending>()
  const [strike, setStrike] = useState<{ heroId: string; targetId: string; label: string }>()
  const fx = useHpFx([...combat.enemies, ...combat.heroes])
  const livingEnemies = combat.enemies.filter((e) => !e.dead && !e.spared)
  const actable = livingEnemies.filter((e) => e.acts.length)
  const mercyFight = combat.enemies.some((e) => e.acts.length)
  const livingHeroes = combat.heroes.filter((h) => !h.dead)
  const act = (a: Omit<Extract<Action, { type: 'combatAct' }>, 'type'>) => {
    setPending(undefined)
    dispatch({ type: 'combatAct', ...a })
  }
  const odds = (h: HeroCombatView, targetId: string) => {
    if (!showOdds || !pending) return ''
    const map = pending.act === 'attack' ? h.attack.chance : h.abilities.find((a) => a.id === pending.abilityId)?.chance
    return map?.[targetId] !== undefined ? ` · ${map[targetId]}%` : ''
  }
  const waitingHero = pending && combat.heroes.find((h) => h.id === pending.heroId)

  return (
    <div className="card combat" aria-label="Fight">
      <div className="combat-head">
        <h3>⚔ Fight · Round {combat.round}</h3>
        {dm && (
          <button className="btn small ghost" disabled={disabled || combat.phase !== 'heroes'} onClick={() => dispatch({ type: 'combatEndTurn' })} title="Heroes who haven't acted skip this round">
            End heroes’ turn
          </button>
        )}
      </div>
      <div className="combat-enemies">
        {combat.enemies.map((e) => {
          const canSpare = !e.dead && !e.spared && e.mercy >= e.spareAt
          return (
            <div key={e.id} className={`combatant enemy${e.dead ? ' dead' : ''}${e.spared ? ' spared' : ''}${canSpare ? ' spareable' : ''}${fxClass(fx[e.id])}`}>
              <Pop f={fx[e.id]} />
              <div className="member-head">
                <strong>{e.name}</strong>
                {e.dead && <span className="member-sub">defeated</span>}
                {e.spared && <span className="member-sub">🕊 spared</span>}
                {canSpare && <span className="member-sub spare-ready">can be spared</span>}
              </div>
              <Hp c={e} />
              {(e.acts.length > 0 || e.mercy > 0) && !e.dead && !e.spared && (
                <div className="mercybar" aria-label={`Mercy ${Math.min(e.mercy, e.spareAt)} of ${e.spareAt}`}>
                  <div style={{ width: `${e.spareAt ? Math.min(1, e.mercy / e.spareAt) * 100 : 100}%` }} />
                </div>
              )}
              <Tags c={e} />
            </div>
          )
        })}
      </div>

      {strike ? (
        <AttackBar
          key={`${strike.heroId}-${strike.targetId}-${combat.round}`}
          label={strike.label}
          onCancel={() => setStrike(undefined)}
          onStrike={(power) => {
            setStrike(undefined)
            act({ actorId: strike.heroId, act: 'attack', targetIds: [strike.targetId], power })
          }}
        />
      ) : pending && waitingHero ? (
        <div className="combat-pick" role="group" aria-label="Pick a target">
          <span>
            {pending.label}: pick {pending.side === 'enemy' ? 'an enemy' : 'an ally'}
          </span>
          {(pending.side === 'enemy' ? livingEnemies : livingHeroes).map((t) => (
            <button
              key={t.id}
              className={`btn small primary${pending.act === 'spare' && 'mercy' in t && t.mercy >= t.spareAt ? ' spare-ready' : ''}`}
              disabled={disabled}
              onClick={() =>
                pending.act === 'attack' && combat.attackStyle === 'timing'
                  ? (setPending(undefined), setStrike({ heroId: pending.heroId, targetId: t.id, label: `${pending.label} ${t.name}` }))
                  : act({ actorId: pending.heroId, act: pending.act, abilityId: pending.abilityId, targetIds: [t.id] })
              }
            >
              {t.name}
              {odds(waitingHero, t.id)}
            </button>
          ))}
          <button className="btn small ghost" onClick={() => setPending(undefined)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="combat-pick idle" aria-hidden="true">
          {combat.phase === 'enemies' ? 'Enemies are acting…' : 'Pick an action for each hero.'}
        </div>
      )}

      <div className="combat-heroes">
        {combat.heroes.map((h) => {
          const ready = !h.dead && !h.acted && combat.phase === 'heroes'
          return (
            <div key={h.id} className={`combatant hero${h.dead ? ' dead' : ''}${ready ? ' ready' : ''}${fxClass(fx[h.id])}`}>
              <Pop f={fx[h.id]} />
              <div className="member-head">
                <strong>{h.name}</strong>
                <span className="member-sub">{h.dead ? 'down' : h.defending ? '🛡 defending' : h.acted ? '✓ done' : 'ready'}</span>
              </div>
              <Hp c={h} />
              <Tags c={h} />
              {/* always rendered (greyed out once the hero has acted) so cards keep their size and nothing below jumps */}
              <fieldset className={`combat-actions${ready ? '' : ' inactive'}`} disabled={!ready}>
                <button
                  className="btn small"
                  disabled={disabled || !livingEnemies.length}
                  onClick={() => {
                    const label = `${h.name} attacks${h.attack.with ? ` (${h.attack.with})` : ''}`
                    // timing fights with one foe: straight to the strike bar
                    if (combat.attackStyle === 'timing' && livingEnemies.length === 1) setStrike({ heroId: h.id, targetId: livingEnemies[0].id, label })
                    else setPending({ heroId: h.id, act: 'attack', side: 'enemy', label })
                  }}
                >
                  ⚔ Attack
                </button>
                {h.abilities.map((a) => {
                  const usedUp = a.usesLeft === 0
                  const direct = a.target === 'self' || a.target === 'allEnemies' || a.target === 'allAllies'
                  return (
                    <button
                      key={a.id}
                      className="btn small"
                      disabled={disabled || usedUp}
                      title={a.description}
                      onClick={() =>
                        direct
                          ? act({ actorId: h.id, act: 'ability', abilityId: a.id })
                          : setPending({ heroId: h.id, act: 'ability', abilityId: a.id, side: a.target === 'enemy' ? 'enemy' : 'ally', label: `${h.name}: ${a.name}` })
                      }
                    >
                      ✦ {a.name}
                      {a.usesLeft !== undefined ? ` (${a.usesLeft})` : ''}
                    </button>
                  )
                })}
                {actable.length > 0 && (
                  <select
                    aria-label={`${h.name}: ACT`}
                    value=""
                    disabled={disabled}
                    onChange={(e) => {
                      const [targetId, actId] = e.target.value.split('|')
                      if (actId) act({ actorId: h.id, act: 'act', actId, targetIds: [targetId] })
                    }}
                  >
                    <option value="">💬 ACT…</option>
                    {actable.map((en) => (
                      <optgroup key={en.id} label={en.name}>
                        {en.acts.map((x) => (
                          <option key={x.id} value={`${en.id}|${x.id}`}>
                            {x.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                )}
                {mercyFight && (
                  <button
                    className={`btn small${livingEnemies.some((e) => e.mercy >= e.spareAt) ? ' spare-ready' : ''}`}
                    disabled={disabled || !livingEnemies.length}
                    onClick={() =>
                      livingEnemies.length === 1
                        ? act({ actorId: h.id, act: 'spare', targetIds: [livingEnemies[0].id] })
                        : setPending({ heroId: h.id, act: 'spare', side: 'enemy', label: `${h.name} spares` })
                    }
                  >
                    🕊 Spare
                  </button>
                )}
                <button className="btn small ghost" disabled={disabled} onClick={() => act({ actorId: h.id, act: 'defend' })}>
                  🛡 Defend
                </button>
                {h.items.length > 0 && (
                  <select aria-label={`${h.name}: use an item`} value="" disabled={disabled} onChange={(e) => e.target.value && act({ actorId: h.id, act: 'item', itemId: e.target.value })}>
                    <option value="">Use item…</option>
                    {h.items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ×{it.qty}
                      </option>
                    ))}
                  </select>
                )}
                {combat.canFlee && (
                  <button className="btn small ghost" disabled={disabled} onClick={() => act({ actorId: h.id, act: 'flee' })}>
                    🏃 Flee
                  </button>
                )}
              </fieldset>
            </div>
          )
        })}
      </div>
    </div>
  )
}
