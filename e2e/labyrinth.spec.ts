import { expect, test, type Page } from '@playwright/test'

/** Take a choice, then close any pop-up cards it opened. */
async function choose(page: Page, label: string) {
  await page.getByRole('button', { name: label, exact: true }).first().click()
  const card = page.locator('.inspect-card')
  for (let i = 0; i < 4 && (await card.count()); i++) await card.getByRole('button', { name: 'Back' }).click()
}

test('The Crimson Labyrinth: DM + two phones; the whisper reaches one phone; the ledges platformer runs on the phone', async ({ browser }) => {
  test.setTimeout(180_000)
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const dm = await ctx.newPage()
  const errs: string[] = []
  dm.on('pageerror', (e) => errs.push(e.message))
  await dm.goto('/?net=local#/')
  await dm.evaluate(() => (localStorage.clear(), localStorage.setItem('cyoa:welcomed', '1')))
  await dm.reload()
  await dm.getByLabel('Import file').setInputFiles('src/templates/projects/the-crimson-labyrinth.adventure.json')
  const row = dm.locator('.adv-row', { hasText: 'The Crimson Labyrinth' })
  await row.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(dm.getByRole('button', { name: /No problems/ })).toBeVisible()
  await dm.goto('/?net=local#/')
  await row.getByRole('button', { name: 'Run as DM' }).click()
  await dm.getByRole('button', { name: /Let players join/ }).click()
  const code = (await dm.locator('.host-code').innerText()).trim()
  const join = async (name: string, who: RegExp) => {
    const p = await ctx.newPage()
    // phones in one test browser share storage: give this one its own device id and no "last room"
    await p.addInitScript((id) => {
      if (sessionStorage.getItem('dev')) return
      sessionStorage.setItem('dev', '1')
      localStorage.setItem('cyoa:clientId', id)
      localStorage.removeItem('cyoa:lastJoin')
    }, `phone-${name}`)
    await p.setViewportSize({ width: 390, height: 844 })
    p.on('pageerror', (e) => errs.push(`${name}: ${e.message}`))
    await p.goto(`/?net=local#/join/${code}`)
    await p.getByLabel('Your name').fill(name)
    await p.getByRole('button', { name: 'Join' }).click()
    await p.getByRole('button', { name: who }).click()
    return p
  }
  const rook = await join('Sam', /Rook/)
  const wren = await join('Lee', /Wren/)
  for (const l of [
    'Step inside',
    'Go deeper',
    'Go straight',
    'Read the note',
    'Go back',
    'Go straight',
    'Continue',
    'East',
    'Go to the nook',
    'Go back',
    'Go back',
    'East',
    'Search the rubble',
    'Go back',
    'East',
    'Go to the nook',
    'Unlock it with the copper key',
    'Go back',
    'Go back',
    'East',
  ])
    await choose(dm, l)
  await expect(dm.getByRole('heading', { name: 'A Path (left)' })).toBeVisible()
  await choose(dm, 'Look closely at the door frame')
  await choose(dm, 'Try the iron-locked door')
  await expect(dm.getByRole('heading', { name: /The crimson room/ })).toContainText('hidden from players')
  await expect(rook.getByText('A stone pedestal', { exact: false }).or(rook.getByText('round room'))).toBeVisible()
  await expect(rook.getByRole('heading', { name: /crimson/i })).toHaveCount(0) // phones don't see the colour in the title
  await choose(dm, 'Set the glass orb on the pedestal')
  await choose(dm, 'Leave through the archway')
  await expect(rook.getByRole('heading', { name: 'The courtyard' })).toBeVisible()
  // the trial: the DM passes the riddle here
  await choose(dm, 'Take the narrow passage')
  await choose(dm, 'Answer the door')
  await dm.getByRole('button', { name: 'Pass' }).first().click()
  await expect(dm.getByRole('heading', { name: 'A stripped man' })).toBeVisible()
  await choose(dm, 'Pick up the body')
  await choose(dm, 'Back to the courtyard')
  await choose(dm, 'Take the overgrown path')
  // Rook's phone types it (the DM approves when approval is on)
  await rook.getByRole('textbox', { name: 'Try something' }).fill('lay the body on the altar')
  await rook.getByLabel('Typed commands').getByRole('button', { name: 'Try', exact: true }).click()
  const banner = dm.getByLabel('Proposals')
  if (await banner.getByRole('button', { name: /Approve/ }).count()) await banner.getByRole('button', { name: /Approve/ }).click()
  // Rook: what happened, then the whisper
  const happened = rook.getByRole('dialog', { name: 'Lay body on altar' })
  await expect(happened).toContainText('You lay him on the stone')
  await happened.getByRole('button', { name: 'Back' }).click()
  await expect(rook.getByRole('dialog', { name: 'For Rook only' })).toContainText("don't trust him")
  // Wren: the cover line and the public part only
  await expect(wren.getByText('whispers something only they can hear')).toBeVisible()
  await expect(wren.getByText("don't trust him")).toHaveCount(0)
  await expect(wren.getByRole('dialog', { name: 'Lay body on altar' })).toBeVisible()
  await expect(wren.getByRole('dialog', { name: 'For Rook only' })).toHaveCount(0)
  await rook.getByRole('dialog').getByRole('button', { name: 'Back' }).click()
  const dmCard = dm.locator('.inspect-card')
  for (let i = 0; i < 4 && (await dmCard.count()); i++) await dmCard.getByRole('button', { name: 'Back' }).click()
  // the ledges: the platformer on Rook's phone
  await choose(dm, 'Back to the courtyard')
  // walked paths now say where they lead (on the phone too); the unwalked one doesn't
  await expect(rook.getByRole('button', { name: /Take the overgrown path/ })).toContainText('→ The altar')
  await expect(rook.getByRole('button', { name: /Take the crumbling path/ })).not.toContainText('→')
  await rook.screenshot({ path: 'test-results/lab-courtyard-phone.png' })
  await rook.getByRole('button', { name: /Take the crumbling path/ }).click()
  if (await banner.getByRole('button', { name: /Approve/ }).count()) await banner.getByRole('button', { name: /Approve/ }).click()
  await expect(rook.getByRole('heading', { name: 'The broken ledges' })).toBeVisible()
  await rook.getByRole('button', { name: /Cross the ledges/ }).click()
  if (await banner.getByRole('button', { name: /Approve/ }).count()) await banner.getByRole('button', { name: /Approve/ }).click()
  const up = rook.getByLabel('Mini-game coming up')
  await expect(up).toBeVisible()
  await up.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(rook.getByLabel('Mini-game', { exact: true }).locator('canvas')).toBeVisible()
  expect(errs).toEqual([])
  await ctx.close()
})
