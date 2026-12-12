import { expect, test, type Page } from '@playwright/test'

/** Take a choice, then close any pop-up cards it opened. */
async function choose(page: Page, label: string) {
  // exact label, or the label plus "→ where it leads" once they've been there
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  await page
    .getByRole('button', { name: new RegExp(`^${esc}( → .*)?$`) })
    .first()
    .click()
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
  await dm.getByRole('button', { name: 'Pass' }).first().click() // the DM waves them across
  expect(errs).toEqual([])
  await ctx.close()
})

test.beforeEach(async ({ page }) => {
  await page.goto('/#/')
  await page.evaluate(() => (localStorage.clear(), localStorage.setItem('cyoa:welcomed', '1')))
  await page.reload()
})

test('The wooden structure: a phantom appears; ordinary weapons pass through it; running works', async ({ page }) => {
  test.setTimeout(120_000)
  await page.getByLabel('Import file').setInputFiles('src/templates/projects/the-crimson-labyrinth.adventure.json')
  await page.locator('.adv-row', { hasText: 'The Crimson Labyrinth' }).getByRole('button', { name: 'Run as DM' }).click()
  await page.getByLabel('Jump to scene').selectOption({ label: 'The gatehouse' })
  await page.getByRole('button', { name: 'Go', exact: true }).click()
  // walk back and forth until a phantom shows up
  for (let i = 0; i < 40 && !(await page.getByRole('heading', { name: 'A phantom' }).count()); i++) {
    const inGate = await page.getByRole('heading', { name: 'The gatehouse' }).count()
    await choose(page, inGate ? 'Go through the left door' : 'Back to the gatehouse')
  }
  await expect(page.getByRole('heading', { name: 'A phantom' })).toBeVisible()
  await page.screenshot({ path: 'test-results/phantom.png' })
  await choose(page, 'Fight it')
  const fight = page.getByLabel('Fight')
  await expect(fight).toBeVisible()
  // attack until one lands (attacks can miss): a hit does nothing
  const through = page.getByText('Your weapon passes straight through it', { exact: false })
  for (let i = 0; i < 12 && !(await through.count()); i++) {
    const attack = fight.getByRole('button', { name: /Attack/ }).first()
    if (await attack.isEnabled().catch(() => false)) {
      await attack.click()
      await fight
        .getByRole('button', { name: /^Phantom/ })
        .first()
        .click()
    } else await page.getByRole('button', { name: /End heroes/ }).click()
  }
  await expect(through.first()).toBeVisible()
  await expect(fight).toContainText('Phantom')
  await page.screenshot({ path: 'test-results/phantom-fight.png' })
  for (let i = 0; i < 6 && (await page.getByLabel('Fight').count()); i++) {
    const flee = page.getByLabel('Fight').getByRole('button', { name: /Flee/ }).first()
    if (await flee.isEnabled()) await flee.click()
    else await page.getByRole('button', { name: /End heroes/ }).click()
  }
  await expect(page.getByLabel('Fight')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /The gatehouse|The long hall/ })).toBeVisible()
})

test('The maze and the red pillar in the browser', async ({ page }) => {
  await page.getByLabel('Import file').setInputFiles('src/templates/projects/the-crimson-labyrinth.adventure.json')
  await page.locator('.adv-row', { hasText: 'The Crimson Labyrinth' }).getByRole('button', { name: 'Run as DM' }).click()
  await page.getByLabel('Jump to scene').selectOption({ label: 'Corridors A1' })
  await page.getByRole('button', { name: 'Go', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Corridors A1/ })).toContainText('hidden from players')
  await choose(page, 'Scratch a mark on the wall')
  await choose(page, 'Go east')
  await choose(page, 'Go west')
  await expect(page.getByText('Someone has scratched an X into the wall here.', { exact: false })).toBeVisible()
  await page.screenshot({ path: 'test-results/maze.png' })
  await page.getByLabel('Jump to scene').selectOption({ label: 'The red pillar' })
  await page.getByRole('button', { name: 'Go', exact: true }).click()
  await choose(page, 'Read the inscription')
  await page.getByRole('button', { name: /Place something in the cup/ }).click()
  const picker = page.getByRole('group', { name: /Use what for/ })
  await expect(picker.getByRole('button', { name: 'Short sword' })).toBeVisible()
  await picker.getByRole('button', { name: 'Short sword' }).click()
  await expect(page.getByRole('dialog')).toContainText('Nothing happens.')
  await page.screenshot({ path: 'test-results/pillar.png' })
})
