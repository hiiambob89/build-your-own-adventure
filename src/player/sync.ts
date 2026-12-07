/**
 * DM window → TV display window sync over BroadcastChannel (same browser, two windows).
 * The DM window posts the full state after every dispatch; a display that opens asks for the
 * current state and the DM window answers.
 */
import type { Adventure, RunState } from '../schema'

export type SyncMessage =
  | { type: 'state'; adventure: Adventure; run: RunState; showOdds: boolean; playersClick: boolean }
  | { type: 'request' }
  | { type: 'playerAction'; choiceId?: string; advance?: boolean }

export const CHANNEL = 'cyoa-run'

export interface Channel {
  post(m: SyncMessage): void
  onMessage(fn: (m: SyncMessage) => void): () => void
  close(): void
}

export function openChannel(name = CHANNEL): Channel | undefined {
  if (typeof BroadcastChannel === 'undefined') return undefined
  const bc = new BroadcastChannel(name)
  return {
    post: (m) => bc.postMessage(m),
    onMessage: (fn) => {
      const h = (e: MessageEvent) => fn(e.data as SyncMessage)
      bc.addEventListener('message', h)
      return () => bc.removeEventListener('message', h)
    },
    close: () => bc.close(),
  }
}
