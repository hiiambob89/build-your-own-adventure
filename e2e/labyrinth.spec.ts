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

test('The red pillar in the browser', async ({ page }) => {
  await page.getByLabel('Import file').setInputFiles('src/templates/projects/the-crimson-labyrinth.adventure.json')
  await page.locator('.adv-row', { hasText: 'The Crimson Labyrinth' }).getByRole('button', { name: 'Run as DM' }).click()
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

/** Wait for the strike bar's needle to reach `at` (0..100), then strike with Space. Returns where it was. */
async function strikeAt(page: Page, at: number) {
  await expect(page.locator('.attackbar-needle')).toBeVisible()
  return page.evaluate(
    (target) =>
      new Promise<number>((resolve) => {
        const tick = () => {
          const n = document.querySelector<HTMLElement>('.attackbar-needle')
          const left = n ? parseFloat(n.style.left || '0') : 0
          if (left >= target) {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
            resolve(left)
          } else requestAnimationFrame(tick)
        }
        tick()
      }),
    at,
  )
}

test('The Warden: strike bar, spears, blue soul, blue/orange bars; three forms; beating it opens the pillar room', async ({ page }) => {
  test.setTimeout(180_000)
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.getByLabel('Import file').setInputFiles('src/templates/projects/the-crimson-labyrinth.adventure.json')
  await page.locator('.adv-row', { hasText: 'The Crimson Labyrinth' }).getByRole('button', { name: 'Run as DM' }).click()
  await page.getByLabel('Jump to scene').selectOption({ label: 'A basin of still water' })
  await page.getByRole('button', { name: 'Go', exact: true }).click()
  await choose(page, 'Drink from the basin')
  await choose(page, 'Follow the slope down')
  // no way past it, not even a DM-only one
  await expect(page.getByRole('button', { name: /through the arch/ })).toHaveCount(0)
  await choose(page, 'Step into the ring')
  const fight = page.getByLabel('Fight')
  await expect(fight).toBeVisible()
  await expect(fight).toContainText('The Warden')

  // a strike near dead centre: a critical; a late one: weaker
  await fight.locator('fieldset:not([disabled])').getByRole('button', { name: /Attack/ }).first().click()
  await expect(page.getByRole('group', { name: 'Strike' })).toContainText('strike when the line is in the middle')
  await page.screenshot({ path: 'test-results/warden-strikebar.png' })
  const where = await strikeAt(page, 49)
  // near the middle it's a critical or a good hit (a slow frame on a busy test machine can carry the needle a bit further)
  await expect(page.locator('.attackbar-grade')).toHaveText(where < 70 ? /Critical!|Good/ : /Good|Graze/)
  await page.screenshot({ path: 'test-results/warden-strike.png' })
  await expect(page.getByRole('group', { name: 'Strike' })).toHaveCount(0)
  await expect(page.getByText(/lands a critical hit on The Warden|hits The Warden/).first()).toBeVisible()
  // the needle running off the end is a miss
  await fight.locator('fieldset:not([disabled])').getByRole('button', { name: /Attack/ }).first().click()
  await expect(page.locator('.attackbar-grade')).toHaveText('Miss', { timeout: 4000 })
  await expect(page.getByText(/misses The Warden/).first()).toBeVisible()
  // no odds anywhere for players
  await expect(fight).not.toContainText('%')

  // keep fighting: each round ends in a dodge round; at 40 HP it changes form
  const upcoming = page.getByLabel('Mini-game coming up')
  const game = page.getByLabel('Mini-game', { exact: true })
  const card = page.locator('.inspect-card')
  let sawDodge = false
  let sawBlue = false
  let sawColours = false
  let sawForm = false
  for (let i = 0; i < 40 && !sawForm; i++) {
    if (await card.count()) {
      if (await card.getByText('The white mask cracks', { exact: false }).count()) {
        sawForm = true
        await page.screenshot({ path: 'test-results/warden-stage2.png' })
      }
      await card.getByRole('button', { name: 'Back' }).click()
      continue
    }
    if (await upcoming.count()) {
      await upcoming.getByRole('button', { name: 'Start', exact: true }).click()
      await expect(game.locator('canvas')).toBeVisible()
      if (!sawDodge) {
        await page.waitForTimeout(1500)
        await page.screenshot({ path: 'test-results/warden-dodge.png' })
      }
      sawDodge = true
      await game.getByRole('button', { name: 'Pass' }).click()
      continue
    }
    const attack = fight.locator('fieldset:not([disabled])').getByRole('button', { name: /Attack/ }).first()
    if (await attack.isEnabled().catch(() => false)) {
      await attack.click()
      await strikeAt(page, 48)
      await expect(page.getByRole('group', { name: 'Strike' })).toHaveCount(0)
    } else await page.waitForTimeout(150)
  }
  expect(sawForm).toBe(true)
  await expect(fight).toContainText('The Warden, unmasked')

  // finish it: through the last form
  for (let i = 0; i < 160 && (await fight.count()); i++) {
    if (await card.count()) {
      await card.getByRole('button', { name: 'Back' }).click()
      continue
    }
    if (await upcoming.count()) {
      await upcoming.getByRole('button', { name: 'Start', exact: true }).click()
      await expect(game.locator('canvas')).toBeVisible()
      sawDodge = true
      if (!sawBlue && (await game.getByText('Gravity!', { exact: false }).count())) {
        await expect(game.getByText('Bones slide along the floor', { exact: false })).toBeVisible()
        // the blue soul: jump with Space, and the touch pad is there
        sawBlue = true
        await expect(game.getByRole('button', { name: 'Jump' })).toBeVisible()
        await page.waitForTimeout(1200)
        await page.keyboard.down('Space')
        await page.waitForTimeout(150)
        await page.screenshot({ path: 'test-results/warden-blue-soul.png' })
        await page.keyboard.up('Space')
      }
      if (!sawColours && (await game.getByText('blue: stand still').count())) {
        sawColours = true
        await page.waitForTimeout(3500)
        await page.screenshot({ path: 'test-results/warden-colours.png' })
      }
      await game.getByRole('button', { name: 'Pass' }).click()
      continue
    }
    const attack = fight.locator('fieldset:not([disabled])').getByRole('button', { name: /Attack/ }).first()
    if (await attack.isEnabled().catch(() => false)) {
      await attack.click()
      // softer strikes in the later forms, so each one gets its attacks in
      await strikeAt(page, 22)
      await expect(page.getByRole('group', { name: 'Strike' })).toHaveCount(0)
    } else await page.waitForTimeout(150)
  }
  await expect(fight).toHaveCount(0)
  expect(sawDodge).toBe(true) // (strong strikes can change its form before its first attack, so this is checked over the whole fight)
  expect(sawBlue).toBe(true)
  expect(sawColours).toBe(true)
  for (let i = 0; i < 4 && (await card.count()); i++) await card.getByRole('button', { name: 'Back' }).click()
  // it talked on its turns, and warned before each attack
  await expect(page.getByText(/The Warden(, unmasked)?: “(Turn back\.|You have his face\.)”/).first()).toBeVisible()
  await expect(page.getByText(/Your heart is heavy and blue\./).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The red pillar' })).toBeVisible()
  expect(errs).toEqual([])
})

test('The Warden on a phone: tap Attack, tap the strike bar, then dodge on the phone', async ({ browser }) => {
  test.setTimeout(120_000)
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const dm = await ctx.newPage()
  const errs: string[] = []
  dm.on('pageerror', (e) => errs.push(e.message))
  await dm.goto('/?net=local#/')
  await dm.evaluate(() => (localStorage.clear(), localStorage.setItem('cyoa:welcomed', '1')))
  await dm.reload()
  await dm.getByLabel('Import file').setInputFiles('src/templates/projects/the-crimson-labyrinth.adventure.json')
  await dm.locator('.adv-row', { hasText: 'The Crimson Labyrinth' }).getByRole('button', { name: 'Run as DM' }).click()
  await dm.getByRole('button', { name: /Let players join/ }).click()
  const code = (await dm.locator('.host-code').innerText()).trim()
  const phone = await ctx.newPage()
  await phone.addInitScript(() => {
    if (sessionStorage.getItem('dev')) return
    sessionStorage.setItem('dev', '1')
    localStorage.setItem('cyoa:clientId', 'phone-warden')
    localStorage.removeItem('cyoa:lastJoin')
  })
  await phone.setViewportSize({ width: 390, height: 844 })
  phone.on('pageerror', (e) => errs.push(`phone: ${e.message}`))
  await phone.goto(`/?net=local#/join/${code}`)
  await phone.getByLabel('Your name').fill('Sam')
  await phone.getByRole('button', { name: 'Join' }).click()
  await phone.getByRole('button', { name: /Rook/ }).click()
  await dm.getByLabel('Jump to scene').selectOption({ label: 'The hall before the pillar' })
  await dm.getByRole('button', { name: 'Go', exact: true }).click()
  await choose(dm, 'Step into the ring')
  const fight = phone.getByLabel('Fight')
  await expect(fight).toBeVisible()
  await fight.locator('fieldset:not([disabled])').getByRole('button', { name: /Attack/ }).first().click()
  const bar = phone.getByRole('button', { name: /Strike now/ })
  await expect(bar).toBeVisible()
  await phone.waitForTimeout(800) // about when the needle reaches the middle
  await bar.tap().catch(() => bar.click())
  await expect(phone.locator('.attackbar-grade')).toBeVisible()
  await phone.screenshot({ path: 'test-results/warden-phone-strike.png' })
  await expect(phone.getByRole('group', { name: 'Strike' })).toHaveCount(0)
  await expect(dm.getByText(/(hits|grazes|misses|lands a critical hit on) The Warden/).first()).toBeVisible()
  // the other heroes skip; the Warden attacks someone — whoever it is dodges on their screen
  await dm.getByRole('button', { name: /End heroes/ }).click()
  await expect(dm.getByText(/The Warden: “Turn back.”/).first()).toBeVisible()
  await phone.screenshot({ path: 'test-results/warden-phone-after.png' })
  expect(errs).toEqual([])
})

test('Editor: the Warden shows its boss stages; adding a stage and setting the strike bar work', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.getByLabel('Import file').setInputFiles('src/templates/projects/the-crimson-labyrinth.adventure.json')
  await page.locator('.adv-row', { hasText: 'The Crimson Labyrinth' }).getByRole('button', { name: 'Edit', exact: true }).click()
  const nav = page.getByRole('navigation', { name: 'Library' })
  await nav.getByRole('button', { name: /^Enemies/ }).click()
  await page.locator('.editor-right .row-item', { hasText: 'The Warden' }).click()
  const stages = page.locator('.stages-editor')
  await expect(stages.getByLabel('Stage 2', { exact: true })).toBeVisible()
  await expect(stages.getByLabel('Stage 3', { exact: true })).toBeVisible()
  await expect(stages.getByLabel('Stage 2', { exact: true }).getByLabel('New name (blank = same)')).toHaveValue('The Warden, unmasked')
  await stages.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/warden-editor-stages.png', fullPage: true })
  await stages.getByRole('button', { name: '+ Stage' }).click()
  await expect(stages.getByLabel('Stage 4', { exact: true })).toBeVisible()
  await expect(stages.getByLabel('Stage 4', { exact: true }).getByLabel('Starts at HP')).toHaveValue('9')
  await stages.getByRole('button', { name: 'Remove stage 4' }).click()
  await expect(stages.getByLabel('Stage 4', { exact: true })).toHaveCount(0)
  // the ACT limited to the last form shows its stages
  await expect(page.getByLabel('Only in stages (blank = all; 1 = first form)').last()).toHaveValue('3')
  // the fight itself: strike bar
  await nav.getByRole('button', { name: /^Encounter pools/ }).click()
  await page.locator('.editor-right .row-item', { hasText: 'The Warden' }).click()
  await expect(page.getByLabel('Attacking')).toHaveValue('timing')
  await expect(page.getByLabel('Style')).toHaveValue('dodge')
  expect(errs).toEqual([])
})

test('votes: phones vote on choices and on each other’s typed ideas; one each; the DM decides; mute; a room change clears it', async ({ browser }) => {
  test.setTimeout(120_000)
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const dm = await ctx.newPage()
  const errs: string[] = []
  dm.on('pageerror', (e) => errs.push(e.message))
  await dm.goto('/?net=local#/')
  await dm.evaluate(() => (localStorage.clear(), localStorage.setItem('cyoa:welcomed', '1')))
  await dm.reload()
  await dm.getByLabel('Import file').setInputFiles('src/templates/projects/the-crimson-labyrinth.adventure.json')
  await dm.locator('.adv-row', { hasText: 'The Crimson Labyrinth' }).getByRole('button', { name: 'Run as DM' }).click()
  await dm.getByRole('button', { name: /Let players join/ }).click()
  const code = (await dm.locator('.host-code').innerText()).trim()
  const join = async (name: string, who: RegExp) => {
    const p = await ctx.newPage()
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
  const sam = await join('Sam', /Rook/)
  const lee = await join('Lee', /Wren/)
  const banner = dm.getByLabel('Proposals')
  const stepInside = (p: typeof sam) => p.getByRole('button', { name: /^1?\s*Step inside/ })

  await stepInside(sam).click()
  await expect(lee.getByLabel('Votes', { exact: true })).toContainText('Step inside')
  await expect(lee.getByLabel('Votes', { exact: true })).toContainText('1 vote (Sam)')
  await stepInside(lee).click()
  await expect(sam.getByLabel('Votes', { exact: true })).toContainText('2 votes (you, Lee)')
  await expect(banner).toContainText('Sam, Lee')
  await expect(dm.getByLabel('2 votes', { exact: true })).toBeVisible() // the badge on the DM's choice button

  // a typed idea: Lee's vote moves to it, and Sam can vote for it
  await lee.getByLabel('Try something').fill('dance a jig')
  await lee.getByRole('button', { name: 'Try' }).click()
  await expect(sam.getByLabel('Votes', { exact: true })).toContainText('dance a jig')
  await expect(sam.getByLabel('Votes', { exact: true })).not.toContainText('no match') // phones never see what a typed idea matches
  await expect(sam.getByLabel('Votes', { exact: true })).toContainText('Lee’s idea')
  await sam.getByLabel('Votes', { exact: true }).locator('.vote-row', { hasText: 'dance a jig' }).getByRole('button', { name: 'Vote' }).click()
  await expect(lee.getByLabel('Votes', { exact: true }).locator('.vote-row', { hasText: 'dance a jig' })).toContainText('2 votes')
  await expect(lee.getByLabel('Votes', { exact: true })).not.toContainText('Step inside') // nobody votes for it any more
  await dm.screenshot({ path: 'test-results/votes-dm.png' })
  await sam.screenshot({ path: 'test-results/votes-phone.png' })

  // one idea each: a new one replaces the old
  await lee.getByLabel('Try something').fill('whistle')
  await lee.getByRole('button', { name: 'Try' }).click()
  await expect(sam.getByLabel('Votes', { exact: true })).toContainText('whistle')
  await expect(sam.getByLabel('Votes', { exact: true })).not.toContainText('dance a jig')

  // mute: Lee's idea and votes go; Lee can't vote or suggest until unmuted
  await dm.getByLabel('Hosting').getByRole('button', { name: 'Mute' }).nth(1).click()
  await expect(sam.getByLabel('Votes', { exact: true })).toHaveCount(0)
  await expect(lee.getByLabel('Votes', { exact: true })).toContainText('The DM muted you')
  await stepInside(lee).click()
  await expect(lee.getByText('The DM muted you.', { exact: true })).toBeVisible()
  await expect(banner).toHaveCount(0)
  await dm.getByRole('button', { name: '🔇 Unmute' }).click()
  await expect(lee.getByLabel('Votes', { exact: true })).toHaveCount(0)

  // the DM decides; the room changes and everything clears
  await lee.getByLabel('Try something').fill('hum')
  await lee.getByRole('button', { name: 'Try' }).click()
  await stepInside(sam).click()
  await expect(banner.locator('.proposal')).toHaveCount(2)
  await banner.locator('.proposal', { hasText: 'Step inside' }).getByRole('button', { name: /Approve/ }).click()
  await expect(sam.getByRole('heading', { name: 'Entrance hall' }).or(sam.locator('.scene h2'))).toBeVisible()
  await expect(sam.getByLabel('Votes', { exact: true })).toHaveCount(0)
  await expect(banner).toHaveCount(0)
  expect(errs).toEqual([])
  await ctx.close()
})
