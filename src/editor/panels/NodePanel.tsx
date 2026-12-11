import { newId, type Adventure, type Beat, type StoryNode } from '../../schema'
import { ImageButton } from '../ImageButton'
import { defaultDungeonConfig } from '../../engine'
import { DungeonPanel } from './DungeonPanel'
import { CheckField, Section, SelectField, TextField } from '../fields'
import { ConditionField, EffectsField, TriggersField } from '../logic/fields'
import { choiceKindOf, poolOfNode } from '../util'
import { useEditor } from '../store'

export function NodePanel({ adventure, node, onPlayFromHere }: { adventure: Adventure; node: StoryNode; onPlayFromHere: (nodeId: string) => void }) {
  const { updateNode, addChoice, select, moveChoice, deleteNodes, setNodeFolder } = useEditor()
  const folders = adventure.editor?.folders ?? []
  const inFolder = folders.find((f) => f.nodeIds.includes(node.id))
  const set = (patch: Partial<StoryNode>, key?: string) => updateNode(node.id, patch, key)
  const enc = poolOfNode(adventure, node.id)
  const beats = node.beats ?? []
  const setBeat = (i: number, patch: Partial<Beat>) => set({ beats: beats.map((b, k) => (k === i ? { ...b, ...patch } : b)) }, `beat:${node.id}:${i}:${Object.keys(patch)}`)
  const nodeTags = adventure.tags.filter((t) => t.scopes.includes('node'))
  const hasTag = (id: string) => node.tags.some((t) => t.tagId === id)
  const ctx = { adventure, inEncounter: !!enc }

  return (
    <div>
      <h2>{enc ? `Encounter scene (${enc.pool.name})` : 'Scene'}</h2>
      <TextField label="Title" value={node.title} onChange={(v) => set({ title: v })} />
      <CheckField
        label="Hide the title from players"
        value={node.hideTitle}
        onChange={(v) => set({ hideTitle: v || undefined })}
        hint="Players, phones and the TV don't see this scene's title; the DM still does."
      />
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
      <TextField
        label="Text (first slide)"
        value={node.text}
        multiline
        onChange={(v) => set({ text: v })}
        hint={
          <>
            **bold**, *italic*, # heading, - list, &gt; quote · {'{acting.name}'}, {'{enemies.wolf}'}, {'{= formula}'}, {'{if game.alarm > 2}…{else}…{end}'}
          </>
        }
      />
      <ImageButton onInsert={(md) => set({ text: node.text + md })} />
      {!enc && node.type !== 'ending' && (
        <CheckField
          label="🏰 This scene is a dungeon entrance (generated floors)"
          value={!!node.dungeon}
          onChange={(on) => set({ dungeon: on ? (node.dungeon ?? defaultDungeonConfig(adventure)) : undefined })}
        />
      )}
      {node.dungeon && <DungeonPanel adventure={adventure} node={node} onChange={(dungeon) => set({ dungeon }, `dungeon:${node.id}`)} />}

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
            <ImageButton onInsert={(md) => setBeat(i, { text: b.text + md })} />
            <EffectsField title="When reached" value={b.effects} onChange={(v) => setBeat(i, { effects: v })} ctx={ctx} nodeId={node.id} />
            <ConditionField title="Only show if" value={b.showIf} onChange={(v) => setBeat(i, { showIf: v })} ctx={ctx} addLabel="+ Only show this beat if…" />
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

      {(nodeTags.length > 0 || folders.length > 0 || (adventure.shops ?? []).length > 0) && (
        <Section
          title="Details"
          collapsible
          defaultOpen={!!(node.tags.length || node.shopId || inFolder)}
          badge={[node.tags.length && `${node.tags.length} tag${node.tags.length === 1 ? '' : 's'}`, node.shopId && 'shop', inFolder && inFolder.name].filter(Boolean).join(' · ') || undefined}
        >
          {nodeTags.length > 0 && (
            <>
              {nodeTags.map((t) => (
                <CheckField key={t.id} label={t.name} value={hasTag(t.id)} onChange={(on) => set({ tags: on ? [...node.tags, { tagId: t.id }] : node.tags.filter((x) => x.tagId !== t.id) })} />
              ))}
            </>
          )}

          {folders.length > 0 && (
            <SelectField
              label="Folder"
              value={inFolder?.id ?? ''}
              options={[{ value: '', label: '(none)' }, ...folders.map((f) => ({ value: f.id, label: f.name }))]}
              onChange={(v) => setNodeFolder(node.id, v || undefined)}
            />
          )}
          {(adventure.shops ?? []).length > 0 && (
            <SelectField
              label="Shop here"
              value={node.shopId}
              options={[{ value: '', label: '(none)' }, ...(adventure.shops ?? []).map((s) => ({ value: s.id, label: s.name }))]}
              onChange={(v) => set({ shopId: v })}
            />
          )}
        </Section>
      )}

      <Section
        title="Logic"
        collapsible
        defaultOpen
        badge={
          [node.onEnter?.length && `${node.onEnter.length} on enter`, node.triggers?.length && `${node.triggers.length} trigger${node.triggers.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ') ||
          undefined
        }
      >
        <EffectsField title="On enter (with the first slide)" value={node.onEnter} onChange={(v) => set({ onEnter: v })} ctx={ctx} nodeId={node.id} />
        <TriggersField title="Triggers while the party is here" value={node.triggers} onChange={(v) => set({ triggers: v })} ctx={ctx} />
      </Section>

      <div className="inline" style={{ marginTop: 16 }}>
        <button className="btn small primary" onClick={() => onPlayFromHere(node.id)}>
          ▶ Play from here
        </button>
        {!enc && (
          <button className="btn small" title="Ctrl+D" onClick={() => useEditor.getState().duplicateNode(node.id)}>
            ⧉ Duplicate
          </button>
        )}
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
