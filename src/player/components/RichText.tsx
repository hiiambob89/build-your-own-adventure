/**
 * A small, safe Markdown subset for scene text, beats, lore and notes. Builds React elements only
 * (no innerHTML), so shared adventures can't inject anything.
 *
 *   # Heading / ## / ###     - list item     > quote     ![alt](image)     blank line = new paragraph
 *   **bold**   *italic* or _italic_   [link](https://…)
 * Images: https://… or data:image/… (the editor's "Insert image" makes small data URLs).
 */
import type { ReactNode } from 'react'

export type Inline = { t: 'text'; v: string } | { t: 'b'; c: Inline[] } | { t: 'i'; c: Inline[] } | { t: 'a'; href: string; c: Inline[] } | { t: 'img'; src: string; alt: string } | { t: 'br' }
export type Block = { t: 'p'; c: Inline[] } | { t: 'h'; level: 1 | 2 | 3; c: Inline[] } | { t: 'ul'; items: Inline[][] } | { t: 'quote'; c: Inline[] } | { t: 'img'; src: string; alt: string }

const SAFE_IMG = /^(https?:\/\/[^\s)]+|data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+)$/
const SAFE_LINK = /^https?:\/\/[^\s)]+$/

export function parseInline(s: string): Inline[] {
  const out: Inline[] = []
  let buf = ''
  const flush = () => {
    if (buf) out.push({ t: 'text', v: buf })
    buf = ''
  }
  let i = 0
  while (i < s.length) {
    const rest = s.slice(i)
    let m: RegExpMatchArray | null
    if ((m = rest.match(/^!\[([^\]]*)\]\(([^)\s]+)\)/)) && SAFE_IMG.test(m[2])) {
      flush()
      out.push({ t: 'img', alt: m[1], src: m[2] })
      i += m[0].length
    } else if ((m = rest.match(/^\[([^\]]+)\]\(([^)\s]+)\)/)) && SAFE_LINK.test(m[2])) {
      flush()
      out.push({ t: 'a', href: m[2], c: parseInline(m[1]) })
      i += m[0].length
    } else if ((m = rest.match(/^\*\*(?=\S)([\s\S]*?\S)\*\*/))) {
      flush()
      out.push({ t: 'b', c: parseInline(m[1]) })
      i += m[0].length
    } else if ((m = rest.match(/^\*(?=\S)([^*]*?\S)\*/)) || (m = rest.match(/^_(?=\S)([^_]*?\S)_/))) {
      flush()
      out.push({ t: 'i', c: parseInline(m[1]) })
      i += m[0].length
    } else if (s[i] === '\n') {
      flush()
      out.push({ t: 'br' })
      i++
    } else {
      buf += s[i]
      i++
    }
  }
  flush()
  return out
}

export function parseRich(text: string): Block[] {
  const blocks: Block[] = []
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  let para: string[] = []
  const endPara = () => {
    if (para.length) blocks.push({ t: 'p', c: parseInline(para.join('\n')) })
    para = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()
    let m: RegExpMatchArray | null
    if (!trimmed) endPara()
    else if ((m = trimmed.match(/^(#{1,3})\s+(.*)$/))) {
      endPara()
      blocks.push({ t: 'h', level: m[1].length as 1 | 2 | 3, c: parseInline(m[2]) })
    } else if ((m = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/)) && SAFE_IMG.test(m[2])) {
      endPara()
      blocks.push({ t: 'img', alt: m[1], src: m[2] })
    } else if (/^[-*]\s+/.test(trimmed)) {
      endPara()
      const items: Inline[][] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) items.push(parseInline(lines[i++].trim().replace(/^[-*]\s+/, '')))
      i--
      blocks.push({ t: 'ul', items })
    } else if (trimmed.startsWith('>')) {
      endPara()
      const q: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) q.push(lines[i++].trim().replace(/^>\s?/, ''))
      i--
      blocks.push({ t: 'quote', c: parseInline(q.join('\n')) })
    } else para.push(line)
  }
  endPara()
  return blocks
}

function renderInline(xs: Inline[]): ReactNode[] {
  return xs.map((x, k) => {
    switch (x.t) {
      case 'text':
        return x.v
      case 'b':
        return <strong key={k}>{renderInline(x.c)}</strong>
      case 'i':
        return <em key={k}>{renderInline(x.c)}</em>
      case 'a':
        return (
          <a key={k} href={x.href} target="_blank" rel="noopener noreferrer nofollow">
            {renderInline(x.c)}
          </a>
        )
      case 'img':
        return <img key={k} src={x.src} alt={x.alt} className="rich-img inline" loading="lazy" />
      case 'br':
        return <br key={k} />
    }
  })
}

/** True when the text uses any formatting (plain text renders as before). */
export const hasFormatting = (s: string) => /(^|\n)\s*(#{1,3}\s|[-*]\s|>)|\*\*|!\[|\[[^\]]+\]\(|(^|\s)[*_]\S/.test(s)

export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks = parseRich(text)
  return (
    <div className={`rich${className ? ` ${className}` : ''}`}>
      {blocks.map((b, k) => {
        switch (b.t) {
          case 'p':
            return <p key={k}>{renderInline(b.c)}</p>
          case 'h':
            return b.level === 1 ? <h3 key={k}>{renderInline(b.c)}</h3> : b.level === 2 ? <h4 key={k}>{renderInline(b.c)}</h4> : <h5 key={k}>{renderInline(b.c)}</h5>
          case 'ul':
            return (
              <ul key={k}>
                {b.items.map((it, j) => (
                  <li key={j}>{renderInline(it)}</li>
                ))}
              </ul>
            )
          case 'quote':
            return <blockquote key={k}>{renderInline(b.c)}</blockquote>
          case 'img':
            return <img key={k} src={b.src} alt={b.alt} className="rich-img" loading="lazy" />
        }
      })}
    </div>
  )
}
