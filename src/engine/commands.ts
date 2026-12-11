/**
 * Typed commands ("play piano", "look under the bed"): matched against the current scene's choices.
 * Secret choices are found by their trigger words; ordinary choices can also be typed by (part of) their label.
 * Pure text functions plus `findCommandTarget`, which looks at the scene a run is in.
 */
import type { Adventure, Choice, RunState } from '../schema'

const STOP = new Set(['the', 'a', 'an', 'at', 'on', 'in', 'into', 'to', 'with', 'my', 'some', 'of', 'i', 'we', 'it', 'this', 'that', 'please', 'go', 'and', 'then', 'around', 'up', 'for'])
/** Words that mean the same thing for matching. */
const SAME: Record<string, string> = {
  inspect: 'look',
  examine: 'look',
  check: 'look',
  search: 'look',
  x: 'look',
  view: 'look',
  study: 'look',
  investigate: 'look',
  peek: 'look',
  see: 'look',
  observe: 'look',
  watch: 'look',
  grab: 'take',
  get: 'take',
  pick: 'take',
  steal: 'take',
  pocket: 'take',
  speak: 'talk',
  ask: 'talk',
  chat: 'talk',
  say: 'talk',
  tell: 'talk',
  call: 'talk',
  shout: 'talk',
  yell: 'talk',
  whisper: 'talk',
  walk: 'move',
  head: 'move',
  enter: 'move',
  climb: 'move',
  run: 'move',
  leave: 'move',
  exit: 'move',
  hear: 'listen',
  press: 'push',
  shove: 'push',
  yank: 'pull',
  tug: 'pull',
  smash: 'break',
  hit: 'break',
  kick: 'break',
  unlock: 'open',
  light: 'burn',
  ignite: 'burn',
  photograph: 'photo',
  picture: 'photo',
  snap: 'photo',
  polaroid: 'photo',
  camera: 'photo',
}
const stem = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)

/** Lowercase, no punctuation or accents, stop words dropped, synonyms folded together. */
export function commandWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => SAME[w] ?? stem(w))
    .map((w) => SAME[w] ?? w)
}

/**
 * Best choice for what was typed, or undefined.
 * - a trigger phrase matches when every word of it is in what was typed ("piano" matches "play the piano")
 * - a label matches when every typed word is in the label ("play piano" matches "Play something on the piano")
 * Longer matches win; trigger words beat labels.
 */
export function matchCommand(text: string, choices: Pick<Choice, 'id' | 'label' | 'keywords'>[]): string | undefined {
  const said = commandWords(text)
  if (!said.length) return undefined
  const has = new Set(said)
  let best: { id: string; score: number } | undefined
  for (const c of choices) {
    for (const phrase of c.keywords ?? []) {
      const words = commandWords(phrase)
      if (words.length && words.every((w) => has.has(w))) {
        const score = 100 + words.length * 10 - (said.length - words.length)
        if (!best || score > best.score) best = { id: c.id, score }
      }
    }
    const label = new Set(commandWords(c.label))
    if (said.every((w) => label.has(w))) {
      const score = said.length * 10
      if (!best || score > best.score) best = { id: c.id, score }
    }
  }
  return best?.id
}

/** The choice in the run's current scene that this text would take (secret or not, available right now or not). */
export function findCommandTarget(adventure: Adventure, run: RunState, text: string): Choice | undefined {
  const group = run.groups.find((g) => g.id === run.activeGroupId) ?? run.groups[0]
  const node = adventure.nodes.find((n) => n.id === group?.nodeId) ?? adventure.pools.flatMap((p) => p.entries.map((e) => e.node)).find((n) => n.id === group?.nodeId)
  if (!node) return undefined
  const id = matchCommand(text, node.choices)
  return node.choices.find((c) => c.id === id)
}
