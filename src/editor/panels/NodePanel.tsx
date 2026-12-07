import { z } from 'zod'
import { EffectSchema, newId, TriggerSchema, type Adventure, type Beat, type StoryNode } from '../../schema'
import { CheckField, JsonField, Section, SelectField, TextField } from '../fields'
import { choiceKindOf, poolOfNode } from '../util'
import { useEditor } from '../store'

const Effects = z.array(EffectSchema)
const Triggers = z.array(TriggerSchema)
const EFFECT_EXAMPLE = [{ type: 'message', text: 'A cold wind blows.' }]

export function NodePanel({ adventure, node, onPlayFromHere }: { adventure: Adventure; node: StoryNode; onPlayFromHere: (nodeId: string) => void }) {
  const { updateNode, addChoice, select, moveChoice, deleteNodes } = useEditor()
  const set = (patch: Partial<StoryNode>, key?: string) => updateNode(node.id, patch, key)
  const enc = poolOfNode(adventure, node.id)
  const beats = node.beats ?? []
  const setBeat = (i: number, patch: Partial<Beat>) => set({ beats: beats.map((b, k) => (k === i ? { ...b, ...patch } : b)) }, `beat:${node.id}:${i}:${Object.keys(patch)}`)
  const nodeTags = adventure.tags.filter((t) => t.scopes.includes('node'))
  const hasTag = (id: string) => node.tags.some((t) => t.tagId === id)

  return (
    <div>
      <h2>{enc ? `Encounter scene (${enc.pool.name})` : 'Scene'}</h2>
      <TextField label="Title" value={node.title} onChange={(v) => set({ title: v })} />
      {!enc && (
        <SelectField
          label="Type"
          value={node.type}
          options={[
            { value: 'start', label: 'Start' },
            { value: 'story', label: 'Story' },
            { value: 'ending', label: 'Ending' },
          ]}
          onChange={(v) => v && set(v === 'ending' ? { type: v, ending: node.ending ?? { kind: 'neutral' } } : { type: v })}
        />
      )}
      {node.type === 'ending' && (
        <SelectField
          label="Ending"
          value={node.ending?.kind ?? 'neutral'}
          options={[
            { value: 'victory', label: 'Victory' },
            { value: 'defeat', label: 'Defeat' },
            { value: 'neutral', label: 'Neutral' },
          ]}
          onChange={(v) => v && set({ ending: { kind: v } })}
        />
      )}
      <TextField label="Text (first slide)" value={node.text} multiline onChange={(v) => set({ text: v })} hint="Placeholders: {acting.name}, {enemies.wolf}, {= formula}" />

      <Section
        title={`Beats (${beats.length})`}
        right={
          <button className="btn small" onClick={() => set({ beats: [...beats, { id: newId(), text: '' }] })}>
            + Beat
          </button>
        }
      >
        <div className="hint" style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
          Extra slides the DM reveals with Continue. Put the room’s event on a beat so the description comes first.
        </div>
        {beats.map((b, i) => (
          <div className="subcard" key={b.id}>
            <div className="inline" style={{ justifyContent: 'space-between' }}>
              <b>Beat {i + 1}</b>
              <span>
                <button className="btn small ghost" disabled={i === 0} onClick={() => set({ beats: swap(beats, i, i - 1) })}>
                  ↑
                </button>
                <button className="btn small ghost" disabled={i === beats.length - 1} onClick={() => set({ beats: swap(beats, i, i + 1) })}>
                  ↓
                </button>
                <button className="btn small ghost danger" onClick={() => set({ beats: beats.filter((_, k) => k !== i) })}>
                  Remove
                </button>
              </span>
            </div>
            <TextField label="Text" value={b.text} multiline onChange={(v) => setBeat(i, { text: v })} />
            <JsonField label="Effects when reached" value={b.effects} schema={Effects} onChange={(v) => setBeat(i, { effects: v })} example={EFFECT_EXAMPLE} rows={3} />
          </div>
        ))}
      </Section>

      <Section
        title={`Choices (${node.choices.length})`}
        right={
          <button className="btn small" onClick={() => addChoice(node.id)}>
            + Choice
          </button>
        }
      >
        <div className="row-list">
          {node.choices.map((c, i) => (
            <div key={c.id} className="row-item" onClick={() => select({ kind: 'choice', nodeId: node.id, id: c.id })}>
              <span>{choiceKindOf(c) === 'explore' ? '🔍' : '›'}</span>
              <span className="grow">{c.label}</span>
              {c.enabledIf && <span className="muted">🔒</span>}
              <button className="btn small ghost" disabled={i === 0} onClick={(e) => (e.stopPropagation(), moveChoice(node.id, c.id, -1))}>
                ↑
              </button>
              <button className="btn small ghost" disabled={i === node.choices.length - 1} onClick={(e) => (e.stopPropagation(), moveChoice(node.id, c.id, 1))}>
                ↓
              </button>
            </div>
          ))}
        </div>
      </Section>

      {nodeTags.length > 0 && (
        <Section title="Scene tags">
          {nodeTags.map((t) => (
            <CheckField
              key={t.id}
              label={t.name}
              value={hasTag(t.id)}
              onChange={(on) => set({ tags: on ? [...node.tags, { tagId: t.id }] : node.tags.filter((x) => x.tagId !== t.id) })}
            />
          ))}
        </Section>
      )}

      {(adventure.shops ?? []).length > 0 && (
        <SelectField
          label="Shop here"
          value={node.shopId}
          options={[{ value: '', label: '(none)' }, ...(adventure.shops ?? []).map((s) => ({ value: s.id, label: s.name }))]}
          onChange={(v) => set({ shopId: v })}
        />
      )}

      <Section title="Logic">
        <JsonField label="On enter (runs on arrival, with the first slide)" value={node.onEnter} schema={Effects} onChange={(v) => set({ onEnter: v })} example={EFFECT_EXAMPLE} rows={4} />
        <JsonField
          label="Triggers while the party is here"
          value={node.triggers}
          schema={Triggers}
          onChange={(v) => set({ triggers: v })}
          example={[{ id: 't1', name: 'Rising water', on: 'afterChoice', effects: [{ type: 'modifyTag', target: 'currentNode', tagId: 'flood', add: 1 }] }]}
          rows={4}
        />
      </Section>

      <div className="inline" style={{ marginTop: 16 }}>
        <button className="btn small primary" onClick={() => onPlayFromHere(node.id)}>
          ▶ Play from here
        </button>
        {!enc && (
          <button
            className="btn small danger"
            onClick={() => {
              if (confirm(`Delete "${node.title}"? Choices pointing here will show up as problems.`)) deleteNodes([node.id])
            }}
          >
            Delete scene
          </button>
        )}
      </div>
    </div>
  )
}

function swap<T>(arr: T[], i: number, j: number): T[] {
  const a = [...arr]
  ;[a[i], a[j]] = [a[j], a[i]]
  return a
}
