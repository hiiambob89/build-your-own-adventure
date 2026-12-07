import { expect, test, type Page } from '@playwright/test'

/** Fail the test on any uncaught page error or console error. */
function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return errors
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/')
})

test('home lists the samples and both themes render', async ({ page }) => {
  const errors = watchErrors(page)
  await expect(page.getByText('The Sunken Shrine', { exact: false }).first()).toBeVisible()
  await page.getByRole('button', { name: /Parchment/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'plain')
  await page.getByRole('button', { name: /Plain/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'parchment')
  expect(errors).toEqual([])
})

test('play the showcase: choices, rolls, encounter, undo', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'Run as DM' }).first().click()
  await expect(page.getByRole('heading', { name: 'Village of Fenmoor' })).toBeVisible()
  await page.getByRole('button', { name: 'Take the forest road' }).click()
  await expect(page.getByText(/Encounter check/).first()).toBeVisible()
  await page.getByRole('button', { name: /Undo/ }).click()
  await expect(page.getByRole('heading', { name: 'Village of Fenmoor' })).toBeVisible()
  // DM forces a failure, then takes the river road
  await page.getByRole('button', { name: 'Fail', exact: true }).click()
  await page.getByRole('button', { name: 'Take the river road' }).click()
  await expect(page.getByRole('heading', { name: /River road/ })).toBeVisible()
  expect(errors).toEqual([])
})

test('TV display mirrors the DM window', async ({ page, context }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'Run as DM' }).first().click()
  const tv = await context.newPage()
  const tvErrors = watchErrors(tv)
  await tv.goto('/#/display')
  await expect(tv.getByRole('heading', { name: 'Village of Fenmoor' })).toBeVisible()
  await page.bringToFront()
  await page.getByRole('button', { name: 'Take the river road' }).click()
  await expect(tv.getByRole('heading', { name: /River road/ })).toBeVisible()
  expect([...errors, ...tvErrors]).toEqual([])
})

test('editor: new from starter pack, add scenes, find one, play', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New from starter pack' }).click()
  await expect(page.getByLabel('Adventure title')).toHaveValue('Untitled adventure')
  await page.getByRole('button', { name: '+ Scene' }).click()
  await page.getByLabel('Title', { exact: true }).fill('The cellar')
  await page.keyboard.press('Tab')
  await page.getByRole('button', { name: '+ Ending' }).click()
  // search for a scene with Ctrl+K and jump to it
  await page.locator('.react-flow__pane').click()
  await page.keyboard.press('Control+k')
  await page.getByLabel('Find a scene').fill('cellar')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('The cellar')
  await page.getByRole('button', { name: '▶ Play', exact: true }).click()
  await expect(page.getByText('Brakka').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('folders: group scenes, collapse, expand', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'Edit' }).first().click()
  page.once('dialog', (d) => d.accept('Encounters'))
  for (const t of ['Wolf pack', 'Revenge']) {
    await page.locator('.react-flow__node').filter({ has: page.locator('.snode-title', { hasText: t }) }).first().click({ modifiers: ['Shift'] })
  }
  await page.getByRole('button', { name: '📁 Folder (2)' }).click()
  await expect(page.locator('.folder-label', { hasText: 'Encounters' })).toBeVisible()
  await page.getByLabel('Collapsed (show as one box)').check()
  await expect(page.locator('.folder.collapsed')).toBeVisible()
  await expect(page.locator('.snode-title', { hasText: 'Wolf pack' })).toHaveCount(0)
  await page.getByLabel('Collapsed (show as one box)').uncheck()
  await expect(page.locator('.snode-title', { hasText: 'Wolf pack' })).toHaveCount(1)
  expect(errors).toEqual([])
})

test('DM save slot: save, reload, continue from Home', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'Run as DM' }).first().click()
  await page.getByRole('button', { name: 'Take the river road' }).click()
  await expect(page.getByRole('heading', { name: /River road/ })).toBeVisible()
  await page.getByLabel('Save name').fill('Before the bridge')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.goto('/#/')
  await page.reload()
  await page.getByRole('link', { name: 'Before the bridge' }).click()
  await expect(page.getByRole('heading', { name: /River road/ })).toBeVisible()
  expect(errors).toEqual([])
})

test('logic wizard: add an effect on enter, test it, see it in play', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New from starter pack' }).click()
  await page.locator('.react-flow__node').filter({ has: page.locator('.snode.start') }).first().click()
  await page.getByRole('button', { name: /On enter \(with the first slide\)/ }).click()
  const section = page.locator('.logic-field').filter({ has: page.getByRole('button', { name: /On enter \(with the first slide\)/ }) })
  await section.getByRole('button', { name: '+ Add' }).click()
  await section.getByRole('button', { name: 'Say something (narration)' }).click()
  await section.locator('textarea, input[type="text"], input:not([type])').last().fill('A cold wind blows.')
  await section.getByRole('button', { name: '▶ Test this' }).click()
  await expect(section.locator('.log')).toContainText('A cold wind blows.')
  await page.getByRole('button', { name: '▶ Play', exact: true }).click()
  await expect(page.getByText('A cold wind blows.').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('nested folders: folder inside a folder, collapse the outer one', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'Edit' }).first().click()
  const card = (t: string) => page.locator('.react-flow__node').filter({ has: page.locator('.snode-title', { hasText: t }) }).first()
  page.once('dialog', (d) => d.accept('Wilds'))
  for (const t of ['Wolf pack', 'Revenge', 'Spider nest']) await card(t).click({ modifiers: ['Shift'] })
  await page.getByRole('button', { name: '📁 Folder (3)' }).click()
  await page.locator('.react-flow__pane').click()
  page.once('dialog', (d) => d.accept('Wolves'))
  for (const t of ['Wolf pack', 'Revenge']) await card(t).click({ modifiers: ['Shift'] })
  await page.getByRole('button', { name: '📁 Folder (2)' }).click()
  await expect(page.getByLabel('Inside folder')).toHaveValue(/.+/)
  await expect(page.locator('.folder-label', { hasText: 'Wolves' })).toBeVisible()
  await page.screenshot({ path: 'test-results/nested-folders.png' })
  await page.getByRole('button', { name: 'Fit View' }).click()
  await page.locator('.folder-label', { hasText: 'Wilds' }).locator('.folder-toggle').click()
  await expect(page.locator('.folder-label', { hasText: 'Wolves' })).toHaveCount(0)
  await expect(page.locator('.folder.collapsed')).toContainText('3 scenes')
  expect(errors).toEqual([])
})

test('combat: DM forces the goblin chief, heroes fight, the TV shows enemy health', async ({ page, context }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'Run as DM' }).first().click()
  await page.getByLabel('Force encounter').selectOption('e-chief')
  const tv = await context.newPage()
  await tv.goto('/#/display')
  await page.bringToFront()
  await page.getByRole('button', { name: 'Take the forest road' }).click()
  const fight = page.getByLabel('Fight')
  await expect(fight).toBeVisible()
  await expect(fight).toContainText('Round 1')
  await expect(tv.locator('.d-foe').first()).toBeVisible()
  // first hero attacks the chief
  await fight.getByRole('button', { name: '⚔ Attack' }).first().click()
  await page.getByRole('group', { name: 'Pick a target' }).getByRole('button', { name: /Goblin Chief/ }).click()
  await page.screenshot({ path: 'test-results/combat.png' })
  // the DM ends the turn: enemies act, round 2 begins
  await fight.getByRole('button', { name: 'End heroes’ turn' }).click()
  await expect(fight).toContainText(/Round 2|Victory|escapes/)
  await tv.screenshot({ path: 'test-results/combat-tv.png' })
  expect(errors).toEqual([])
})

test('editor: every library form opens without errors', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'Edit' }).first().click()
  const nav = page.getByRole('navigation', { name: 'Library' })
  for (const tab of ['Stats', 'Tags', 'Classes', 'Characters', 'Abilities', 'Items', 'Enemies', 'Encounter pools', 'Lore', 'Currencies', 'Shops', 'Scatter']) {
    await nav.getByRole('button', { name: new RegExp(`^${tab}`) }).click()
    const rows = page.locator('.editor-right .row-item')
    const n = Math.min(await rows.count(), 3)
    for (let i = 0; i < n; i++) await rows.nth(i).click()
    expect(errors, `while opening ${tab}`).toEqual([])
  }
})

test('dungeon run: new from Home, tweak, play, enter, walk, map and TV map', async ({ page, context }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: '🏰 New dungeon run' }).click()
  await expect(page.getByText('🏰 Dungeon', { exact: true })).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Floors', exact: true }).fill('2')
  await expect(page.getByText(/rooms over 2 floors/)).toBeVisible()
  await page.screenshot({ path: 'test-results/dungeon-editor.png' })
  await page.getByRole('button', { name: 'Run as DM' }).click()
  const tv = await context.newPage()
  await tv.goto('/#/display')
  await page.bringToFront()
  await page.getByRole('button', { name: /^Enter/ }).click()
  await expect(page.getByLabel(/Map of the Old Keep, floor 1 of 2/)).toBeVisible()
  for (let i = 0; i < 4; i++) {
    const go = page.getByRole('button', { name: /^Go (north|south|east|west)$/ })
    if (!(await go.count())) break
    await go.first().click()
    if (await page.getByLabel('Fight').count()) break
  }
  await page.screenshot({ path: 'test-results/dungeon-play.png' })
  await expect(tv.locator('.d-map')).toBeVisible()
  await tv.screenshot({ path: 'test-results/dungeon-tv.png' })
  expect(errors).toEqual([])
})

test('phones: DM hosts, a phone joins, claims a character, proposes a choice, DM approves', async ({ browser }) => {
  // ?net=local: tabs talk over BroadcastChannel (same machine) instead of the internet
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const dm = await ctx.newPage()
  const errors = watchErrors(dm)
  await dm.goto('/?net=local#/')
  await dm.evaluate(() => localStorage.clear())
  await dm.goto('/?net=local#/')
  await dm.getByRole('button', { name: 'Run as DM' }).first().click()
  await dm.getByRole('button', { name: /Let players join/ }).click()
  const code = (await dm.locator('.host-code').innerText()).trim()
  expect(code).toMatch(/^[A-Z0-9]{6}$/)

  const phone = await ctx.newPage()
  await phone.setViewportSize({ width: 390, height: 844 })
  const phoneErrors = watchErrors(phone)
  await phone.goto(`/?net=local#/join/${code}`)
  await phone.getByLabel('Your name').fill('Alex')
  await phone.getByRole('button', { name: 'Join' }).click()
  await expect(phone.getByRole('heading', { name: 'Who are you playing?' })).toBeVisible()
  await phone.getByRole('button', { name: /Mira/ }).click()
  await expect(phone.getByRole('heading', { name: 'Village of Fenmoor' })).toBeVisible()
  await expect(dm.getByLabel('Hosting')).toContainText('Alex')
  await expect(dm.getByLabel('Hosting')).toContainText('Mira')

  await phone.getByRole('button', { name: 'Take the river road' }).click()
  await expect(phone.getByText(/Waiting for the DM/)).toBeVisible()
  await phone.screenshot({ path: 'test-results/phone.png' })
  await dm.getByLabel('Proposals').getByRole('button', { name: 'OK' }).click()
  await expect(phone.getByRole('heading', { name: /River road/ })).toBeVisible()
  await expect(dm.getByRole('heading', { name: /River road/ })).toBeVisible()
  await dm.screenshot({ path: 'test-results/dm-hosting.png' })
  // a private message reaches only that phone
  await dm.getByRole('button', { name: /Private messages/ }).click()
  await dm.getByLabel('Private message').fill('You hear something under the bridge.')
  await dm.getByLabel('Private message').press('Enter')
  await expect(phone.locator('.whisper-new')).toContainText('under the bridge')
  await phone.screenshot({ path: 'test-results/phone-whisper.png' })
  expect([...errors, ...phoneErrors]).toEqual([])
  await ctx.close()
})

test('share link: make a link in the editor, open it fresh, run it as DM, save a copy', async ({ page, context }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'Edit' }).first().click()
  await page.getByRole('button', { name: '🔗 Share' }).click()
  const url = await page.getByRole('dialog', { name: 'Share link' }).getByLabel('Share link').inputValue()
  expect(url).toMatch(/#\/s\/1\./)
  await page.screenshot({ path: 'test-results/share-modal.png' })

  // a friend's browser: fresh storage
  const friend = await context.browser()!.newPage()
  const friendErrors = watchErrors(friend)
  await friend.goto(url)
  await expect(friend.getByLabel('Shared adventure')).toContainText('The Sunken Shrine')
  await friend.screenshot({ path: 'test-results/share-open.png' })
  await friend.getByRole('button', { name: 'Run as DM' }).click()
  await expect(friend.getByRole('heading', { name: 'Village of Fenmoor' })).toBeVisible()
  await friend.goto(url)
  await friend.getByRole('button', { name: 'Save to my adventures' }).click()
  await expect(friend.getByRole('button', { name: /Saved as/ })).toBeVisible()

  // a cut-off link explains itself
  await friend.goto(url.slice(0, url.length - 200))
  await expect(friend.getByRole('heading', { name: 'Couldn’t open this link' })).toBeVisible()
  expect([...errors, ...friendErrors]).toEqual([])
})

test('player-made characters: turn it on in Settings, make one on the play screen', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New from starter pack' }).click()
  await page.getByRole('navigation', { name: 'Library' }).getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Players can make their own characters (from classes)').check()
  await page.getByRole('button', { name: '▶ Play', exact: true }).click()
  await page.getByRole('button', { name: '➕ New character' }).click()
  await page.getByLabel('Character name').fill('Tess')
  await page.getByLabel('Class').selectOption({ label: 'Rogue' })
  await page.getByRole('button', { name: 'More Dexterity' }).click()
  await page.getByRole('button', { name: 'More Dexterity' }).click()
  await page.screenshot({ path: 'test-results/create-character.png' })
  await page.getByRole('button', { name: 'Create character' }).click()
  await expect(page.getByLabel('Party')).toContainText('Tess')
  await expect(page.getByText(/Tess the Rogue joins the party/).first()).toBeVisible()
  expect(errors).toEqual([])
})
