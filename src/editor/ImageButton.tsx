/** Insert a picture into text: shrunk in the browser (≤720 px, WebP/JPEG) and stored inline as a data URL. */
import { useRef, useState } from 'react'

export async function shrinkImage(file: File, maxSide = 720, quality = 0.8): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * scale))
  const h = Math.max(1, Math.round(bmp.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
  const webp = canvas.toDataURL('image/webp', quality)
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality)
}

export function ImageButton({ onInsert }: { onInsert: (markdown: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string>()
  return (
    <span className="inline">
      <button className="btn small ghost" type="button" onClick={() => ref.current?.click()} title="Add a picture (it's shrunk and saved inside the adventure)">
        🖼 Insert image
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        hidden
        aria-label="Image file"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            const url = await shrinkImage(f)
            const kb = Math.round((url.length * 3) / 4 / 1024)
            onInsert(`\n\n![${f.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '')}](${url})\n`)
            setMsg(`Added (${kb} KB).${kb > 150 ? ' Big pictures make share links long; a URL to an online image keeps them short.' : ''}`)
          } catch {
            setMsg('Couldn’t read that image.')
          }
        }}
      />
      {msg && <span className="hint">{msg}</span>}
    </span>
  )
}
