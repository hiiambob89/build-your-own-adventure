import { RichText } from './RichText'
import { useState } from 'react'
import type { Action } from '../../schema'
import type { PlayView } from '../viewModel'

export function JournalPanel({ view }: { view: PlayView }) {
  if (!view.journal.length) return null
  return (
    <section className="card" aria-label="Journal">
      <h3>Journal ({view.journal.length})</h3>
      <ul className="list-plain">
        {view.journal.map((l) => (
          <li key={l.id}>
            <details className="lore">
              <summary>
                {l.title} <span className="chip">{l.category}</span>
              </summary>
              <RichText text={l.text} />
            </details>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ShopPanel({ view, dispatch, disabled }: { view: PlayView; dispatch: (a: Action) => void; disabled: boolean }) {
  const shop = view.shop
  const [tab, setTab] = useState<'buy' | 'sell'>('buy')
  if (!shop) return null
  const buyer = view.party.find((c) => c.id === shop.buyerId)
  const label = view.fmtMoney
  const sellable = buyer ? buyer.items.filter((i) => shop.sellPrices[i.id]) : []
  return (
    <section className="card" aria-label="Shop">
      <h3>{shop.shop.name}</h3>
      {shop.shop.greeting && <p className="member-sub">“{shop.shop.greeting}”</p>}
      <p className="member-sub">
        Shopping as <b>{buyer?.name ?? 'nobody'}</b>
        {buyer && buyer.money.length > 0 ? ` · ${buyer.money.map((m) => m.label).join(', ')}` : ''}
        {view.purse ? ` · purse: ${view.purse.map((m) => m.label).join(', ') || '0'}` : ''}
      </p>
      {shop.shop.buybackRate !== undefined && (
        <div className="dm-row" style={{ margin: '6px 0' }}>
          <button className={`btn small${tab === 'buy' ? ' primary' : ''}`} onClick={() => setTab('buy')}>
            Buy
          </button>
          <button className={`btn small${tab === 'sell' ? ' primary' : ''}`} onClick={() => setTab('sell')}>
            Sell
          </button>
        </div>
      )}
      <ul className="list-plain">
        {tab === 'buy' &&
          shop.items.map((it) => (
            <li key={it.itemId} className="item-row">
              <span className="name">
                {it.name}
                {it.remaining !== undefined && <span className="member-sub"> ({it.remaining} left)</span>}
              </span>
              <span className="member-sub">{label(it.price)}</span>
              <button
                className="btn small"
                disabled={disabled || !it.affordable || !buyer}
                onClick={() => dispatch({ type: 'buyItem', shopId: shop.shop.id, itemId: it.itemId, characterId: buyer!.id, qty: 1 })}
              >
                Buy
              </button>
            </li>
          ))}
        {tab === 'sell' &&
          (sellable.length ? (
            sellable.map((it) => (
              <li key={it.id} className="item-row">
                <span className="name">{it.name}</span>
                <span className="member-sub">{label(shop.sellPrices[it.id])}</span>
                <button
                  className="btn small"
                  disabled={disabled}
                  onClick={() => dispatch({ type: 'sellItem', shopId: shop.shop.id, itemId: it.id, characterId: buyer!.id, qty: 1 })}
                >
                  Sell
                </button>
              </li>
            ))
          ) : (
            <li className="member-sub">Nothing to sell.</li>
          ))}
      </ul>
    </section>
  )
}

export function InputPrompt({ view, dm, onAnswer }: { view: PlayView; dm: boolean; onAnswer: (ids: string[]) => void }) {
  const p = view.pendingInput
  const [sel, setSel] = useState<string[]>(p?.preselected ?? [])
  if (!p) return null
  const min = typeof p.count === 'number' ? p.count : p.count.min
  const max = typeof p.count === 'number' ? p.count : p.count.max
  const playersCanAnswer = p.by !== 'dm'
  if (!dm && !playersCanAnswer) {
    return (
      <div className="modal-backdrop">
        <div className="modal" role="dialog" aria-label="Waiting">
          <h2>{p.prompt}</h2>
          <p className="member-sub">Waiting for the DM to choose…</p>
        </div>
      </div>
    )
  }
  const single = max === 1
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-label={p.prompt}>
        <h2>{p.prompt}</h2>
        {!single && <p className="member-sub">Pick {min === max ? min : `${min}–${max}`}.</p>}
        <div className="choices">
          {p.candidates.map((id) =>
            single ? (
              <button key={id} className={`btn choice${p.preselected?.includes(id) ? ' primary' : ''}`} onClick={() => onAnswer([id])}>
                {p.candidateNames[id]}
                {p.preselected?.includes(id) ? ' (picked)' : ''}
              </button>
            ) : (
              <label key={id} className="actor-picker">
                <input type="checkbox" checked={sel.includes(id)} onChange={(e) => setSel(e.target.checked ? [...sel, id] : sel.filter((x) => x !== id))} />
                {p.candidateNames[id]}
              </label>
            ),
          )}
        </div>
        {!single && (
          <button className="btn primary" style={{ marginTop: 12 }} disabled={sel.length < Math.min(min, p.candidates.length) || sel.length > max} onClick={() => onAnswer(sel)}>
            Confirm
          </button>
        )}
      </div>
    </div>
  )
}
