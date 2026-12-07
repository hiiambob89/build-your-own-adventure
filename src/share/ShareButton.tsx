/** Editor toolbar: make a share link for the current adventure. */
import { useState } from 'react'
import type { Adventure } from '../schema'
import { encodeAdventure, shareUrl } from './link'

const LONG = 30_000 // some chat apps cut links around here

export function ShareButton({ adventure }: { adventure: Adventure }) {
  const [url, setUrl] = useState<string>()
  const [copied, setCopied] = useState(false)
  const open = async () => {
    setCopied(false)
    setUrl(shareUrl(await encodeAdventure(adventure)))
  }
  return (
    <>
      <button className="btn small ghost" onClick={open} title="Make a link that opens this adventure">
        🔗 Share
      </button>
      {url && (
        <div className="modal-backdrop" onClick={() => setUrl(undefined)}>
          <div className="modal" role="dialog" aria-label="Share link" onClick={(e) => e.stopPropagation()}>
            <h2>Share “{adventure.title}”</h2>
            <p className="member-sub">Anyone with this link can play it, run it, or save their own copy. Your edits after this aren’t included; make a new link to share them.</p>
            <textarea aria-label="Share link" readOnly value={url} rows={4} style={{ width: '100%', fontSize: 12 }} onFocus={(e) => e.target.select()} />
            <p className="member-sub">
              {url.length.toLocaleString()} characters
              {url.length > LONG ? ' — long! Some chat apps cut links this size; if it breaks, send the file instead (Export).' : ''}
            </p>
            <div className="inline">
              <button
                className="btn primary"
                onClick={async () => {
                  await navigator.clipboard?.writeText(url)
                  setCopied(true)
                }}
              >
                {copied ? 'Copied ✓' : 'Copy link'}
              </button>
              <button className="btn ghost" onClick={() => setUrl(undefined)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
