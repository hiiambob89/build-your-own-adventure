import type { Adventure, CampaignSettings } from '../../schema'
import { CheckField, NumberField, SelectField, TextField } from '../fields'
import { useEditor } from '../store'
import { LibraryFiles } from './LibraryFiles'

export function SettingsPanel({ adventure }: { adventure: Adventure }) {
  const { update } = useEditor()
  const s = adventure.settings
  const set = (patch: Partial<CampaignSettings>) => update((a) => ({ ...a, settings: { ...a.settings, ...patch } }), `settings:${Object.keys(patch)}`)
  return (
    <div>
      <h2>Adventure settings</h2>
      <TextField label="Title" value={adventure.title} onChange={(v) => update((a) => ({ ...a, title: v }), 'title')} />
      <TextField label="Description" multiline value={adventure.description ?? ''} onChange={(v) => update((a) => ({ ...a, description: v || undefined }), 'desc')} />
      <TextField label="Author" value={adventure.author ?? ''} onChange={(v) => update((a) => ({ ...a, author: v || undefined }), 'author')} />
      <h3>Party</h3>
      <SelectField label="Inventory" value={s.inventoryMode} options={[{ value: 'shared', label: 'Shared by the party' }, { value: 'individual', label: 'Per character' }]} onChange={(v) => v && set({ inventoryMode: v })} />
      <SelectField label="Party" value={s.partyMode} options={[{ value: 'together', label: 'Always together' }, { value: 'allowSplit', label: 'Can split at marked scenes' }]} onChange={(v) => v && set({ partyMode: v })} />
      <h3>Health</h3>
      <CheckField label="Health on" value={s.healthEnabled} onChange={(v) => set({ healthEnabled: v })} />
      <NumberField label="Default max HP" value={s.defaultMaxHp} min={1} onChange={(v) => set({ defaultMaxHp: v ?? 10 })} />
      <CheckField label="Death at 0 HP" value={s.deathAtZeroHealth} onChange={(v) => set({ deathAtZeroHealth: v })} />
      <CheckField label="Ghosts (dead can take ghost-allowed choices)" value={s.ghostsEnabled} onChange={(v) => set({ ghostsEnabled: v })} />
      <SelectField
        label="If everyone dies"
        value={s.gameOverNodeId ?? ''}
        options={[{ value: '', label: 'Built-in game over' }, ...adventure.nodes.filter((n) => n.type === 'ending').map((n) => ({ value: n.id, label: n.title }))]}
        onChange={(v) => set({ gameOverNodeId: v })}
      />
      <h3>Odds & choices</h3>
      <SelectField label="Show odds" value={s.defaultShowOdds} options={[{ value: 'hidden', label: 'Hidden' }, { value: 'shown', label: 'Shown' }]} onChange={(v) => v && set({ defaultShowOdds: v })} />
      <NumberField label="Min chance %" value={s.defaultChanceMin} min={0} max={100} onChange={(v) => set({ defaultChanceMin: v ?? 0 })} />
      <NumberField label="Max chance %" value={s.defaultChanceMax} min={0} max={100} onChange={(v) => set({ defaultChanceMax: v ?? 100 })} />
      <SelectField
        label="Locked choices"
        value={s.defaultGateDisplay ?? 'showReason'}
        options={[
          { value: 'showReason', label: 'Show why' },
          { value: 'hideReason', label: 'Locked, no reason' },
          { value: 'hidden', label: 'Hidden' },
          { value: 'tryAndFail', label: 'Try and fail' },
        ]}
        onChange={(v) => v && set({ defaultGateDisplay: v })}
      />
      <NumberField label="Reaction/trigger depth limit" value={s.reactionDepthLimit} min={1} onChange={(v) => set({ reactionDepthLimit: v ?? 10 })} />
      <LibraryFiles adventure={adventure} />
    </div>
  )
}
