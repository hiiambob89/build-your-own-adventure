/** An adventure can ask for a mood while it's being played (DM screen, phones, TV). Removed again when play ends. */
import { useEffect } from 'react'

export type Mood = 'default' | 'haunted'
export function useMood(mood: Mood | undefined) {
  useEffect(() => {
    const root = document.documentElement
    if (!mood || mood === 'default') return
    root.dataset.mood = mood
    return () => {
      delete root.dataset.mood
    }
  }, [mood])
}
