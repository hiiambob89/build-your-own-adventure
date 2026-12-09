// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useHpFx } from './useHpFx'

function Probe({ hp }: { hp: number }) {
  const fx = useHpFx([{ id: 'a', hp: { current: hp } }])
  return <div data-testid="fx">{fx.a ? String(fx.a.delta) : 'none'}</div>
}

describe('useHpFx', () => {
  it('reports damage and healing briefly, nothing on first sight', () => {
    vi.useFakeTimers()
    const { rerender } = render(<Probe hp={10} />)
    expect(screen.getByTestId('fx').textContent).toBe('none')
    rerender(<Probe hp={7} />)
    expect(screen.getByTestId('fx').textContent).toBe('-3')
    act(() => void vi.advanceTimersByTime(1300))
    expect(screen.getByTestId('fx').textContent).toBe('none')
    rerender(<Probe hp={9} />)
    expect(screen.getByTestId('fx').textContent).toBe('2')
    vi.useRealTimers()
  })
})
