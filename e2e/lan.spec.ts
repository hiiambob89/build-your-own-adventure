import { expect, test } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'

/** The LAN host program (dist/adventure-host.mjs, built by `npm run build`): DM and phone both talk to it over HTTP. */
let host: ChildProcess
const PORT = 8092
const BASE = `http://localhost:${PORT}/`
test.beforeAll(async () => {
  host = spawn(process.execPath, ['dist/adventure-host.mjs', '--port', String(PORT)], { stdio: 'pipe' })
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${BASE}net/info`)).ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('LAN host did not start')
})
test.afterAll(() => void host?.kill())

test('LAN host: DM hosts from the host program, a phone joins and plays, no internet', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  // block everything that isn't the host computer: proves no internet is used
  await ctx.route(/^(?!http:\/\/localhost:8092\/).*/, (r) => r.abort())
  const dm = await ctx.newPage()
  const errors: string[] = []
  dm.on('pageerror', (e) => errors.push(String(e)))
  await dm.goto(BASE)
  await expect(dm.getByText('📶 Running on your Wi-Fi')).toBeVisible()
  await dm.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Run as DM' }).click()
  await dm.getByRole('button', { name: /Let players join/ }).click()
  await expect(dm.getByText(/LAN mode/)).toBeVisible()
  const code = (await dm.locator('.host-code').innerText()).trim()

  const phone = await ctx.newPage()
  await phone.setViewportSize({ width: 390, height: 844 })
  phone.on('pageerror', (e) => errors.push(String(e)))
  await phone.goto(`${BASE}#/join/${code}`)
  await phone.getByLabel('Your name').fill('Riley')
  await phone.getByRole('button', { name: 'Join' }).click()
  await phone.getByRole('button', { name: /Osric/ }).click()
  await expect(phone.getByRole('heading', { name: 'Village of Fenmoor' })).toBeVisible()
  await expect(dm.getByLabel('Hosting')).toContainText('Riley')
  await phone.getByRole('button', { name: 'Take the river road' }).click()
  await dm.getByLabel('Proposals').getByRole('button', { name: /Approve/ }).click()
  await expect(phone.getByRole('heading', { name: /River road/ })).toBeVisible()
  // the phone reloads (Wi-Fi blip) and comes back
  await phone.reload()
  await expect(phone.getByRole('heading', { name: /River road/ })).toBeVisible({ timeout: 10000 })
  expect(errors).toEqual([])
  await ctx.close()
})
