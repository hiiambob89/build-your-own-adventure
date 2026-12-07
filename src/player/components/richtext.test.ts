import { describe, expect, it } from 'vitest'
import { parseInline, parseRich } from './RichText'

describe('rich text', () => {
  it('inline: bold, italic, links, images; unsafe URLs stay plain text', () => {
    expect(parseInline('a **b** *c* _d_')).toEqual([{ t: 'text', v: 'a ' }, { t: 'b', c: [{ t: 'text', v: 'b' }] }, { t: 'text', v: ' ' }, { t: 'i', c: [{ t: 'text', v: 'c' }] }, { t: 'text', v: ' ' }, { t: 'i', c: [{ t: 'text', v: 'd' }] }])
    expect(parseInline('[x](https://a.b)')[0]).toMatchObject({ t: 'a', href: 'https://a.b' })
    expect(parseInline('[x](javascript:alert(1))')[0]).toMatchObject({ t: 'text' })
    expect(parseInline('![m](data:image/png;base64,AAAA)')[0]).toMatchObject({ t: 'img' })
    expect(parseInline('![m](data:text/html;base64,AAAA)')[0]).toMatchObject({ t: 'text' })
    expect(parseInline('2 * 3 * 4')).toEqual([{ t: 'text', v: '2 * 3 * 4' }])
  })
  it('blocks: headings, lists, quotes, images, paragraphs with line breaks', () => {
    const b = parseRich('# Title\nline one\nline two\n\n- a\n- b\n> said\n![map](https://x.y/m.png)')
    expect(b.map((x) => x.t)).toEqual(['h', 'p', 'ul', 'quote', 'img'])
    expect((b[1] as { c: unknown[] }).c).toContainEqual({ t: 'br' })
    expect(parseRich('plain text')).toEqual([{ t: 'p', c: [{ t: 'text', v: 'plain text' }] }])
  })
})
