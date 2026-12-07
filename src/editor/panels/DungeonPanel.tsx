/** Settings for a dungeon scene: the generator builds the floors from these when a run starts. */
import { useMemo, useState } from 'react'
import { generateDungeon } from '../../engine'
import type { Adventure, DungeonConfig, StoryNode } from '../../schema'
import { CheckField, NumberField, SelectField, TextField } from '../fields'
import { LogicContext, Num, Pick } from '../logic/common'
import { AmountEditor } from '../logic/AmountChance'

const KINDS = ['empty', 'monster', 'treasure', 'trap', 'shrine'] as const
const DEFAULT_W = { empty: 3, monster: 4, treasure: 2, trap: 1, shrine: 1 }

export function DungeonPanel({ adventure, node, onChange }: { adventure: Adventure; node: StoryNode; onChange: (d: DungeonConfig) => void }) {
  const d = node.dungeon!
  const set = (patch: Partial<DungeonConfig>) => onChange({ ...d, ...patch })
  const [previewSeed, setPreviewSeed] = useState(1)
  const preview = useMemo(() => {
    try {
      const g = generateDungeon(adventure, node, d.seed ?? previewSeed)
      const count = (k: string) => g.nodes.filter((n) => n.generated?.kind === k).length
      return `${g.nodes.length} rooms over ${d.floors} floor${d.floors > 1 ? 's' : ''}: ${count('monster')} fights, ${count('treasure')} treasure, ${count('trap')} traps, ${count('shrine')} shrines${count('boss') ? ', a boss' : ''}.`
    } catch (e) {
      return `Can't generate yet: ${(e as Error).message}`
    }
  }, [adventure, node, d, previewSeed])

  return (
    <LogicContext.Provider value={{ adventure, bindings: [] }}>
      <div className="subcard">
        <h3>🏰 Dungeon</h3>
        <p className="hint">A new dungeon is generated for every run from these settings (or the same one every time if you set a seed). Players see this scene first, then “Enter”.</p>
        <TextField label="Name" value={d.name ?? ''} onChange={(name) => set({ name: name || undefined })} />
        <SelectField
          label="Theme"
          value={d.theme ?? 'dungeon'}
          options={[
            { value: 'dungeon', label: 'Dungeon' },
            { value: 'crypt', label: 'Crypt' },
            { value: 'cave', label: 'Cave' },
            { value: 'sewer', label: 'Sewer' },
          ]}
          onChange={(theme) => theme && set({ theme })}
        />
        <NumberField label="Floors" value={d.floors} min={1} max={20} onChange={(v) => set({ floors: Math.max(1, Math.min(20, v ?? 1)) })} />
        <div className="inline">
          <span>Rooms per floor</span>
          <Num ariaLabel="Fewest rooms" value={d.roomsPerFloor.min} min={2} onChange={(min) => set({ roomsPerFloor: { min: Math.max(2, min), max: Math.max(min, d.roomsPerFloor.max) } })} />
          <span>to</span>
          <Num ariaLabel="Most rooms" value={d.roomsPerFloor.max} min={2} onChange={(max) => set({ roomsPerFloor: { min: Math.min(d.roomsPerFloor.min, max), max: Math.max(2, max) } })} />
        </div>
        <h3>Room mix (weights)</h3>
        <div className="inline" style={{ flexWrap: 'wrap' }}>
          {KINDS.map((k) => (
            <label key={k} className="inline">
              <span>{k}</span>
              <Num ariaLabel={`${k} weight`} value={d.rooms?.[k] ?? DEFAULT_W[k]} min={0} onChange={(w) => set({ rooms: { ...d.rooms, [k]: w } })} />
            </label>
          ))}
        </div>

        <h3>Enemies</h3>
        {d.enemies.map((e, i) => (
          <div className="inline" key={i}>
            <Pick kind="enemy" value={e.enemyId} onChange={(enemyId) => set({ enemies: d.enemies.map((x, k) => (k === i ? { ...x, enemyId } : x)) })} />
            <span>weight</span>
            <Num ariaLabel="Enemy weight" value={e.weight ?? 1} min={0} onChange={(weight) => set({ enemies: d.enemies.map((x, k) => (k === i ? { ...x, weight } : x)) })} />
            <span>from floor</span>
            <Num ariaLabel="From floor" value={e.fromFloor ?? 1} min={1} onChange={(fromFloor) => set({ enemies: d.enemies.map((x, k) => (k === i ? { ...x, fromFloor: fromFloor > 1 ? fromFloor : undefined } : x)) })} />
            <button className="btn small ghost danger" onClick={() => set({ enemies: d.enemies.filter((_, k) => k !== i) })}>
              ✕
            </button>
          </div>
        ))}
        <button className="btn small" disabled={!adventure.enemies.length} onClick={() => set({ enemies: [...d.enemies, { enemyId: adventure.enemies[0].id }] })}>
          + enemy
        </button>
        <div className="inline">
          <span>Per fight</span>
          <Num ariaLabel="Fewest enemies" value={d.enemiesPerRoom?.min ?? 1} min={1} onChange={(min) => set({ enemiesPerRoom: { min, max: Math.max(min, d.enemiesPerRoom?.max ?? 2) } })} />
          <span>to</span>
          <Num ariaLabel="Most enemies" value={d.enemiesPerRoom?.max ?? 2} min={1} onChange={(max) => set({ enemiesPerRoom: { min: Math.min(d.enemiesPerRoom?.min ?? 1, max), max } })} />
          <span>, +1 every</span>
          <Num ariaLabel="More enemies every N floors" value={d.moreEnemiesEvery ?? 2} min={1} onChange={(n) => set({ moreEnemiesEvery: n === 2 ? undefined : n })} />
          <span>floors</span>
        </div>
        <div className="inline">
          <span>Boss on the last floor</span>
          <Pick kind="enemy" value={d.boss?.enemyId} allowEmpty="(no boss)" onChange={(enemyId) => set({ boss: enemyId ? { ...d.boss, enemyId } : undefined })} />
        </div>
        {d.boss && (
          <div className="inline">
            <span>with</span>
            <Num ariaLabel="Boss minions" value={d.boss.minions?.[0]?.count ?? 0} min={0} onChange={(count) => set({ boss: { ...d.boss!, minions: count > 0 ? [{ enemyId: d.boss!.minions?.[0]?.enemyId ?? d.enemies[0]?.enemyId ?? d.boss!.enemyId, count }] : undefined } })} />
            <span>×</span>
            <Pick kind="enemy" value={d.boss.minions?.[0]?.enemyId} allowEmpty="(minion)" onChange={(enemyId) => set({ boss: { ...d.boss!, minions: enemyId ? [{ enemyId, count: d.boss!.minions?.[0]?.count ?? 2 }] : undefined } })} />
          </div>
        )}
        <SelectField
          label="If everyone falls"
          value={d.onWipe ?? 'gameOver'}
          options={[
            { value: 'gameOver', label: 'Game over (normal death rules)' },
            { value: 'expelled', label: 'Wake up outside at 1 HP' },
          ]}
          onChange={(onWipe) => onWipe && set({ onWipe: onWipe === 'gameOver' ? undefined : onWipe })}
        />
        <NumberField label="Flee chance % (0 = no fleeing)" value={d.fleeChance ?? 50} min={0} max={100} onChange={(v) => set({ fleeChance: v === 50 ? undefined : v })} />

        <h3>Loot</h3>
        {(d.loot ?? []).map((l, i) => (
          <div className="inline" key={i}>
            <Pick kind="item" value={l.itemId} onChange={(itemId) => set({ loot: d.loot!.map((x, k) => (k === i ? { ...x, itemId } : x)) })} />
            <span>weight</span>
            <Num ariaLabel="Loot weight" value={l.weight ?? 1} min={0} onChange={(weight) => set({ loot: d.loot!.map((x, k) => (k === i ? { ...x, weight } : x)) })} />
            <span>from floor</span>
            <Num ariaLabel="Loot from floor" value={l.fromFloor ?? 1} min={1} onChange={(fromFloor) => set({ loot: d.loot!.map((x, k) => (k === i ? { ...x, fromFloor: fromFloor > 1 ? fromFloor : undefined } : x)) })} />
            <button className="btn small ghost danger" onClick={() => set({ loot: d.loot!.filter((_, k) => k !== i) })}>
              ✕
            </button>
          </div>
        ))}
        <button className="btn small" disabled={!adventure.items.length} onClick={() => set({ loot: [...(d.loot ?? []), { itemId: adventure.items[0].id }] })}>
          + loot
        </button>
        {(adventure.currencies?.length ?? 0) > 0 && (
          <>
            <CheckField label="Treasure rooms have money" value={!!d.gold} onChange={(on) => set({ gold: on ? { currencyId: adventure.currencies![0].id, min: 3, max: 10, perFloor: 3 } : undefined })} />
            {d.gold && (
              <div className="inline">
                <Num ariaLabel="Least money" value={d.gold.min} min={0} onChange={(min) => set({ gold: { ...d.gold!, min } })} />
                <span>to</span>
                <Num ariaLabel="Most money" value={d.gold.max} min={0} onChange={(max) => set({ gold: { ...d.gold!, max } })} />
                <Pick kind="currency" value={d.gold.currencyId} onChange={(currencyId) => set({ gold: { ...d.gold!, currencyId } })} />
                <span>, +</span>
                <Num ariaLabel="More money per floor" value={d.gold.perFloor ?? 0} min={0} onChange={(perFloor) => set({ gold: { ...d.gold!, perFloor } })} />
                <span>per floor</span>
              </div>
            )}
          </>
        )}

        <h3>Traps and shrines</h3>
        <AmountEditor label="Trap damage" value={d.trapDamage ?? { min: 2, max: 4 }} onChange={(trapDamage) => set({ trapDamage })} noHp />
        <NumberField label="Chance to spot a trap %" value={d.trapAvoidChance ?? 40} min={0} max={100} onChange={(v) => set({ trapAvoidChance: v === 40 ? undefined : v })} />
        <div className="inline">
          <span>+5% per point above 3 of</span>
          <Pick kind="stat" value={d.trapAvoidStat} allowEmpty="(defense stat)" onChange={(trapAvoidStat) => set({ trapAvoidStat: trapAvoidStat || undefined })} />
        </div>
        <NumberField label="Shrines heal" value={d.shrineHeal ?? 5} min={0} onChange={(v) => set({ shrineHeal: v === 5 ? undefined : v })} />

        <h3>Leaving</h3>
        <div className="inline">
          <span>After the last floor, go to</span>
          <Pick kind="node" value={d.exitTo} allowEmpty="(a victory ending)" filter={(n) => n.id !== node.id} onChange={(exitTo) => set({ exitTo: exitTo || undefined })} />
        </div>
        <CheckField label="Same dungeon every run (fixed seed)" value={d.seed !== undefined} onChange={(on) => set({ seed: on ? previewSeed : undefined })} />
        {d.seed !== undefined && <NumberField label="Seed" value={d.seed} onChange={(v) => set({ seed: v ?? 1 })} />}
        <div className="test-box">
          <div className="inline">
            <span className="hint">Preview</span>
            {d.seed === undefined && (
              <button className="btn small ghost" onClick={() => setPreviewSeed((s) => s + 1)}>
                🎲 Reroll
              </button>
            )}
          </div>
          <p className="hint">{preview}</p>
        </div>
      </div>
    </LogicContext.Provider>
  )
}
