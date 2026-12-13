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
  await page.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Village of Fenmoor' })).toBeVisible()
  await page.getByRole('button', { name: 'Take the forest road' }).click()
  await expect(page.getByText(/Random encounter:/).first()).toBeVisible()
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
  await page.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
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
  await page.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Edit', exact: true }).click()
  page.once('dialog', (d) => d.accept('Encounters'))
  for (const t of ['Wolf pack', 'Revenge']) {
    await page
      .locator('.react-flow__node')
      .filter({ has: page.locator('.snode-title', { hasText: t }) })
      .first()
      .click({ modifiers: ['Shift'] })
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
  await page.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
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
  await page
    .locator('.react-flow__node')
    .filter({ has: page.locator('.snode.start') })
    .first()
    .click()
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
  await page.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Edit', exact: true }).click()
  const card = (t: string) =>
    page
      .locator('.react-flow__node')
      .filter({ has: page.locator('.snode-title', { hasText: t }) })
      .first()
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
  await page.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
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
  await page
    .getByRole('group', { name: 'Pick a target' })
    .getByRole('button', { name: /Goblin Chief/ })
    .click()
  await page.screenshot({ path: 'test-results/combat.png' })
  // the DM ends the turn: enemies act, round 2 begins
  await fight.getByRole('button', { name: 'End heroes’ turn' }).click()
  await expect(fight).toContainText(/Round 2|Victory|escapes/)
  await tv.screenshot({ path: 'test-results/combat-tv.png' })
  expect(errors).toEqual([])
})

test('editor: every library form opens without errors', async ({ page }) => {
  const errors = watchErrors(page)
  await page.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Edit', exact: true }).click()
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
  await dm.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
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
  await dm.screenshot({ path: 'test-results/dm-proposal.png' })
  await dm
    .getByLabel('Proposals')
    .getByRole('button', { name: /Approve/ })
    .click()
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
  await page.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Edit', exact: true }).click()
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
  await page.getByLabel('Players can add their own characters (when there aren’t enough)').check()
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

test('rich text: formatting, conditional text and an inserted image show on the play screen', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New from starter pack' }).click()
  await page
    .locator('.react-flow__node')
    .filter({ has: page.locator('.snode.start') })
    .first()
    .click()
  const text = page.getByLabel('Text (first slide)')
  await text.fill('# The Gate\nThe gate is **locked**.\n{if party.max(STR) >= 100}Nobody here could lift it.{else}Someone strong could force it.{end}\n\n- rusty chain\n- old sign')
  await page.getByLabel('Image file').first().setInputFiles('e2e/fixtures-map.png')
  await expect(page.getByText(/Added \(\d+ KB\)/)).toBeVisible()
  await page.getByRole('button', { name: '▶ Play', exact: true }).click()
  const scene = page.getByLabel('Scene')
  await expect(scene.locator('strong')).toHaveText('locked')
  await expect(scene.locator('h3')).toHaveText('The Gate')
  await expect(scene.locator('li')).toHaveCount(2)
  await expect(scene).toContainText('Someone strong could force it.')
  await expect(scene).not.toContainText('Nobody here')
  await expect(scene.locator('img.rich-img')).toBeVisible()
  const w = await scene.locator('img.rich-img').evaluate((img: HTMLImageElement) => img.naturalWidth)
  expect(w).toBeLessThanOrEqual(720) // shrunk from 1200
  await page.screenshot({ path: 'test-results/rich-text.png' })
  expect(errors).toEqual([])
})

test('mini-games and an Undertale-style boss: the Funhouse sample, played to the pacifist ending', async ({ page }) => {
  const errors = watchErrors(page)
  const row = page.locator('.adv-row', { hasText: 'The Funhouse' })
  await row.getByRole('button', { name: 'Run as DM' }).click()
  await expect(page.getByRole('heading', { name: 'The Midway' })).toBeVisible()
  // riddle: a wrong answer, then the right one
  await page.getByRole('button', { name: 'Try the Sphinx Ticket Booth' }).click()
  const game = page.getByLabel('Mini-game')
  await expect(game).toContainText('The more you take')
  await game.getByLabel('Your answer').fill('shadows')
  await game.getByRole('button', { name: 'Answer' }).click()
  await expect(game).toContainText('2 tries left')
  await game.getByLabel('Your answer').fill('Footsteps!')
  await game.getByRole('button', { name: 'Answer' }).click()
  await expect(game).toContainText('Success!')
  await expect(page.getByText(/You win a ticket/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Back to the midway' }).click()
  // timing: give up → fail, then retry and let the DM pass it
  await page.getByRole('button', { name: 'Try the Strongman Bell' }).click()
  await expect(game.getByRole('button', { name: 'Stop!' })).toBeVisible()
  await game.getByRole('button', { name: 'Give up' }).click()
  await expect(game).toContainText('Failed')
  await page.getByRole('button', { name: 'Back to the midway' }).click()
  await page.getByRole('button', { name: 'Try the Strongman Bell' }).click()
  await game.getByRole('button', { name: 'Pass' }).click()
  await page.getByRole('button', { name: 'Back to the midway' }).click()
  // a puzzle board renders (lights out), DM passes it
  await page.getByRole('button', { name: 'Try the Lantern Gallery' }).click()
  await expect(game.getByRole('button', { name: /Light 1 / })).toBeVisible()
  await game.getByRole('button', { name: /Light 1 / }).click()
  await page.screenshot({ path: 'test-results/minigame-lights.png' })
  await game.getByRole('button', { name: 'Pass' }).click()
  await page.getByRole('button', { name: 'Back to the midway' }).click()
  // the boss: ACT until it can be spared, survive a dodge round, then SPARE
  await page.getByRole('button', { name: 'Enter the Big Top' }).click()
  const fight = page.getByLabel('Fight')
  await expect(fight).toBeVisible()
  await expect(fight.getByLabel(/Mercy 0 of 100/)).toBeVisible()
  await fight.getByLabel('Pip: ACT').selectOption({ label: 'Applaud' })
  await fight.getByLabel('Bruno: ACT').selectOption({ label: 'Juggle' })
  // the Ringmaster attacks: the dodge round waits until the player is ready
  const upcoming = page.getByLabel('Mini-game coming up')
  await expect(upcoming).toBeVisible()
  await expect(page.getByLabel('Mini-game', { exact: true })).toHaveCount(0)
  await upcoming.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(game.locator('canvas')).toBeVisible()
  await page.screenshot({ path: 'test-results/minigame-dodge.png' })
  await game.getByRole('button', { name: 'Pass' }).click()
  await expect(fight).toContainText('Round 2')
  await fight.getByLabel('Pip: ACT').selectOption({ label: 'Applaud' })
  await expect(fight).toContainText('can be spared')
  await fight.locator('fieldset:not([disabled])').getByRole('button', { name: '🕊 Spare' }).click()
  await expect(page.getByRole('heading', { name: 'Standing Ovation' })).toBeVisible()
  expect(errors).toEqual([])
})

test('phones: a mini-game pops up on the phone of the player who made the choice; the DM sees who is playing', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const dm = await ctx.newPage()
  const errors = watchErrors(dm)
  await dm.goto('/?net=local#/')
  await dm.evaluate(() => localStorage.clear())
  await dm.goto('/?net=local#/')
  await dm.locator('.adv-row', { hasText: 'The Funhouse' }).getByRole('button', { name: 'Run as DM' }).click()
  await dm.getByRole('button', { name: /Let players join/ }).click()
  const code = (await dm.locator('.host-code').innerText()).trim()
  const phone = await ctx.newPage()
  await phone.setViewportSize({ width: 390, height: 844 })
  const phoneErrors = watchErrors(phone)
  await phone.goto(`/?net=local#/join/${code}`)
  await phone.getByLabel('Your name').fill('Sam')
  await phone.getByRole('button', { name: 'Join' }).click()
  await phone.getByRole('button', { name: /Bruno/ }).click()
  await expect(phone.getByRole('heading', { name: 'The Midway' })).toBeVisible()
  await phone.getByRole('button', { name: 'Try the Sphinx Ticket Booth' }).click()
  await dm
    .getByLabel('Proposals')
    .getByRole('button', { name: /Approve/ })
    .click()
  // Bruno chose it, so Bruno's phone gets the riddle; the DM gets a "playing on their phone" card
  const game = phone.getByLabel('Mini-game')
  await expect(game).toContainText('The more you take')
  await expect(dm.getByLabel('Mini-game in progress')).toContainText('Bruno is playing Riddle on their phone')
  await phone.screenshot({ path: 'test-results/phone-minigame.png' })
  await game.getByLabel('Your answer').fill('footprints')
  await game.getByRole('button', { name: 'Answer' }).click()
  await expect(dm.getByText(/You win a ticket/).first()).toBeVisible()
  await expect(dm.getByLabel('Mini-game in progress')).toHaveCount(0)
  expect([...errors, ...phoneErrors]).toEqual([])
  await ctx.close()
})

test('relay can be pasted while hosting; restarting keeps the room code', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto('/?net=local#/')
  await page.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
  await page.getByRole('button', { name: /Let players join/ }).click()
  const code = (await page.locator('.host-code').innerText()).trim()
  await page.getByText('Phones can’t connect?').click()
  const box = page.getByLabel('Relay settings')
  await expect(box).toBeEditable()
  await box.fill(`const iceServers = [
  { urls: "stun:stun.relay.metered.ca:80" },
  { urls: "turn:global.relay.metered.ca:80", username: "u", credential: "p" },
];`)
  await expect(page.getByText('✓ 2 relay addresses saved')).toBeVisible()
  await page.getByRole('button', { name: 'Restart hosting with this relay' }).click()
  await expect(page.locator('.host-code')).toHaveText(code)
  await expect(page.getByRole('button', { name: 'Restart hosting with this relay' })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.length)).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('a tab left open across a deploy: the editor file is gone, New adventure reloads and still opens the editor', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  let failed = 0
  // the first request for the editor's code file 404s, like a renamed file after a deploy
  await page.route(/\/assets\/EditorView-[^/]+\.js$/, (route) => (failed++ === 0 ? route.fulfill({ status: 404, body: 'gone' }) : route.continue()))
  await page.goto('/')
  await page.getByRole('button', { name: 'New adventure' }).click()
  await expect(page.locator('nav[aria-label="Library"]')).toBeVisible({ timeout: 10000 })
  expect(failed).toBeGreaterThan(1)
  await expect(page.locator('.crash')).toHaveCount(0)
})

test('any crash shows a recovery screen instead of a blank page', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.clear()
    // junk where the saved-adventure list and an adventure should be
    localStorage.setItem('cyoa:v1:adventures', '{"bad": true}')
    localStorage.setItem('cyoa:v1:adventure:x', '{"nodes": 5}')
    localStorage.setItem('cyoa:v1:prefs', '"nope"')
  })
  await page.goto('/#/')
  await page.waitForTimeout(500)
  expect((await page.locator('#root').innerText()).trim().length).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'New adventure' }).click()
  await page.waitForTimeout(800)
  const text = (await page.locator('#root').innerText()).trim()
  expect(text.length).toBeGreaterThan(0)
})

test('nothing jumps during a fight: the fight panel keeps its place and size through attacks and dodge rounds', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => (localStorage.clear(), localStorage.setItem('cyoa:welcomed', '1')))
  await page.reload()
  await page.locator('.adv-row', { hasText: 'Funhouse' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
  for (const b of ['Try the Strongman Bell', 'Try the Fortune Teller', 'Try the Sphinx Ticket Booth']) {
    await page.getByRole('button', { name: b }).click()
    await page.getByLabel('Mini-game').getByRole('button', { name: 'Pass', exact: true }).click()
    await page.getByRole('button', { name: 'Back to the midway' }).click()
  }
  await page.getByRole('button', { name: 'Enter the Big Top' }).click()
  const fight = page.getByLabel('Fight')
  await expect(fight).toBeVisible()
  const place = async () => {
    const b = (await fight.boundingBox())!
    return { y: Math.round(b.y + (await page.evaluate(() => scrollY))), h: Math.round(b.height) }
  }
  const start = await place()
  const seen: { y: number; h: number; when: string }[] = []
  for (let i = 0; i < 8; i++) {
    const game = page.getByLabel('Mini-game')
    if (await game.count()) {
      seen.push({ ...(await place()), when: `dodge round ${i}` })
      await game.getByRole('button', { name: 'Pass', exact: true }).click()
    } else {
      const attack = fight.locator('fieldset:not([disabled]) button', { hasText: 'Attack' }).first()
      await attack.click()
      seen.push({ ...(await place()), when: `picking a target ${i}` })
      await fight
        .getByRole('group', { name: 'Pick a target' })
        .getByRole('button', { name: /Ringmaster/ })
        .click()
    }
    await page.waitForTimeout(150)
    seen.push({ ...(await place()), when: `after action ${i}` })
  }
  const moved = seen.filter((s) => Math.abs(s.y - start.y) > 2 || Math.abs(s.h - start.h) > 2)
  expect(moved, `fight panel started at y=${start.y} h=${start.h}`).toEqual([])
})

test('Vesper House in the browser: haunted mood, the shifting hallway, three memories, ACT and SPARE to "Laid to rest"', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = watchErrors(page)
  await page.goto('/')
  await page.evaluate(() => (localStorage.clear(), localStorage.setItem('cyoa:welcomed', '1')))
  await page.reload()
  await page.locator('.adv-row', { hasText: 'Vesper House' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-mood', 'haunted')
  await expect(page.getByRole('heading', { name: 'Linden Row, 11:52 PM' })).toBeVisible()
  await page.screenshot({ path: 'test-results/vesper-1-porch.png' })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Go inside' }).click()
  const heading = () => page.locator('[aria-label="Scene"] h1, [aria-label="Scene"] h2').first().innerText()
  const game = page.getByLabel('Mini-game')
  const pass = async () => {
    await game.getByRole('button', { name: 'Pass', exact: true }).click()
    await expect(game).toHaveCount(0)
  }
  const got = { nursery: false, study: false, bedroom: false, key: false }
  let shotHall = false
  for (let step = 0; step < 80; step++) {
    if (await game.count()) {
      if (await game.getByLabel('Your answer').count()) {
        await game.getByLabel('Your answer').fill('Abel')
        await game.getByRole('button', { name: 'Answer' }).click()
        await expect(game).toHaveCount(0, { timeout: 3000 })
      } else await pass()
      continue
    }
    const found = page.locator('.inspect-card')
    if (await found.count()) {
      await found.getByRole('button', { name: 'Back' }).click()
      continue
    }
    const cont = page.locator('[aria-label="Scene"]').getByRole('button', { name: 'Continue' })
    if (await cont.count()) {
      await cont.click()
      continue
    }
    if (await page.getByLabel('Fight').count()) break
    const h = await heading()
    const btn = (name: string | RegExp) => page.locator('[aria-label="Choices"], [aria-label="Look around"]').getByRole('button', { name })
    const click = async (name: string | RegExp) => {
      await btn(name).first().click()
      await page.waitForTimeout(120)
    }
    if (h === 'The foyer') await click(got.nursery && got.study && got.bedroom && !got.key ? 'The kitchen' : 'Go upstairs')
    else if (h === 'The kitchen') await click(got.key ? 'Back to the foyer' : 'Go down to the cellar')
    else if (h === 'The cellar') {
      if (!got.key) {
        await click(/Reach into the jar/)
        got.key = true
      } else await click('Back up to the kitchen')
    } else if (h === 'The upstairs hallway') {
      if (!shotHall) (await page.screenshot({ path: 'test-results/vesper-2-hallway.png' }), (shotHall = true))
      if (got.nursery && got.study && got.bedroom) await click(got.key ? 'Climb to the attic' : 'Back downstairs')
      else {
        const want = !got.nursery ? 'nursery' : !got.study ? 'study' : 'bedroom'
        if (await btn(`Go back to the ${want}`).count()) await click(`Go back to the ${want}`)
        else await click('Walk down the hall')
      }
    } else if (h === 'The nursery') {
      if (!got.nursery) {
        await click('Wind the music box')
        await pass()
        got.nursery = true
      } else await click('Back into the hall')
    } else if (h === 'The study') {
      if (!got.study) {
        await click('Put the photograph back together')
        await page.screenshot({ path: 'test-results/vesper-3-slide.png' })
        await pass()
        got.study = true
      } else await click('Back into the hall')
    } else if (h === "Eleanor's bedroom") {
      if (!got.bedroom) {
        await click('Look into the mirror')
        await page.screenshot({ path: 'test-results/vesper-4-mirror.png' })
        await game.getByLabel('Your answer').fill('Abel')
        await game.getByRole('button', { name: 'Answer' }).click()
        await expect(game).toHaveCount(0, { timeout: 3000 })
        got.bedroom = true
      } else await click('Back into the hall')
    } else if (h === 'The red room') await click(/Back into the hall/)
    else if (h === '3:00 AM') await click('Start again')
    else await click(/Back/)
  }
  const fight = page.getByLabel('Fight')
  await expect(fight).toBeVisible()
  await page.screenshot({ path: 'test-results/vesper-5-eleanor.png' })
  for (const act of ['Hum the lullaby', 'Show her the photograph', 'Say his name']) {
    if (await game.count()) await pass()
    const sel = fight.locator('fieldset:not([disabled]) select[aria-label$=": ACT"]').first()
    await sel.selectOption({ label: act })
    await page.waitForTimeout(150)
  }
  for (let i = 0; i < 6 && !(await page.getByRole('heading', { name: 'Laid to rest' }).count()); i++) {
    if (await game.count()) {
      await pass()
      continue
    }
    await fight.locator('fieldset:not([disabled])').getByRole('button', { name: '🕊 Spare' }).first().click()
    await page.waitForTimeout(150)
  }
  await expect(page.getByRole('heading', { name: 'Laid to rest' })).toBeVisible()
  await page.screenshot({ path: 'test-results/vesper-6-ending.png' })
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-mood', 'haunted')
  expect(errors).toEqual([])
})

test('typed commands and DM-started mini-games: a phone finds a secret, asks something odd, and the plates wait for the DM', async ({ browser }) => {
  test.setTimeout(90_000)
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const dm = await ctx.newPage()
  const errors = watchErrors(dm)
  await dm.goto('/?net=local#/')
  await dm.evaluate(() => (localStorage.clear(), localStorage.setItem('cyoa:welcomed', '1')))
  await dm.reload()
  await dm.locator('.adv-row', { hasText: 'Vesper House' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
  await dm.getByRole('button', { name: 'Continue' }).click()
  await dm.getByRole('button', { name: 'Go inside' }).click()
  // the DM sees secrets, marked
  await expect(dm.getByText('🤫 secret: “wind clock”')).toBeVisible()
  await dm.getByRole('button', { name: /Let players join/ }).click()
  const code = (await dm.locator('.host-code').innerText()).trim()
  const phone = await ctx.newPage()
  await phone.setViewportSize({ width: 390, height: 844 })
  const phoneErrors = watchErrors(phone)
  await phone.goto(`/?net=local#/join/${code}`)
  await phone.getByLabel('Your name').fill('Sam')
  await phone.getByRole('button', { name: 'Join' }).click()
  await phone.getByRole('button', { name: /Theo Marsh/ }).click()
  await expect(phone.getByRole('heading', { name: 'The foyer' })).toBeVisible()
  // the phone never sees the secret; typing finds it
  await expect(phone.getByText('Wind the grandfather clock back')).toHaveCount(0)
  await phone.getByRole('textbox', { name: 'Try something' }).fill('wind the clock back')
  await phone.getByLabel('Typed commands').getByRole('button', { name: 'Try', exact: true }).click()
  const banner = dm.getByLabel('Proposals')
  await expect(banner).toContainText('“wind the clock back” → Wind the grandfather clock back')
  await dm.screenshot({ path: 'test-results/typed-dm-banner.png' })
  await banner.getByRole('button', { name: /Approve/ }).click()
  await expect(phone.getByText(/bought some time/)).toBeVisible()
  // something that matches nothing: the DM can answer "nothing happens"
  await phone.getByRole('textbox', { name: 'Try something' }).fill('lick the wallpaper')
  await phone.getByLabel('Typed commands').getByRole('button', { name: 'Try', exact: true }).click()
  await expect(banner).toContainText('“lick the wallpaper” (no match)')
  await banner.getByRole('button', { name: 'Nothing happens' }).click()
  await expect(phone.getByText('“lick the wallpaper”: nothing happens.')).toBeVisible()
  // the plates: on Theo's phone, waiting for the DM
  await phone.getByRole('button', { name: 'The dining room' }).click()
  await banner.getByRole('button', { name: /Approve/ }).click()
  await expect(phone.getByLabel('Mini-game coming up')).toContainText('waiting for the DM to start it')
  await expect(phone.getByLabel('Mini-game', { exact: true })).toHaveCount(0)
  await phone.screenshot({ path: 'test-results/typed-phone-waiting.png' })
  await dm.getByLabel('Mini-game in progress').getByRole('button', { name: 'Start it' }).click()
  await expect(phone.getByLabel('Mini-game', { exact: true }).locator('canvas')).toBeVisible()
  await phone.screenshot({ path: 'test-results/typed-phone-dodge.png' })
  expect([...errors, ...phoneErrors]).toEqual([])
  await ctx.close()
})

test('editor: a choice can be made secret with trigger words; a mini-game block has a start setting', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New adventure' }).click()
  await page.locator('.react-flow__node').first().click()
  await page.getByLabel('Properties').getByRole('button', { name: '+ Choice' }).click()
  await page.getByText('Secret / typed').click()
  await page.getByLabel("Secret: players don't see it (the DM does)").check()
  await page.getByLabel(/Trigger words/).pressSequentially('play piano, piano') // typed key by key: the comma must survive
  await expect(page.getByLabel(/Trigger words/)).toHaveValue('play piano, piano')
  await expect(page.getByLabel('Trigger phrases').locator('.chip')).toHaveText(['play piano', 'piano'])
  await expect(page.locator('.choice-summary')).toContainText('Secret: players find it by typing “play piano”')
  await page.getByLabel('Once found, it shows like a normal choice').check()
  await page.getByRole('button', { name: '+ Add' }).first().click()
  await page.locator('.add-menu button', { hasText: 'Play a mini-game' }).click()
  await expect(page.getByLabel('Starts')).toHaveValue('ready')
  await page.getByLabel('Starts').selectOption('dm')
  expect(errors).toEqual([])
})

test('a choice that can lead to several places branches on the map, one labelled arrow per destination', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByLabel('Import file').setInputFiles('e2e/fixtures-fork.adventure.json')
  await page.locator('.adv-row', { hasText: 'Fork demo' }).getByRole('button', { name: 'Edit', exact: true }).click()
  const flow = page.locator('.react-flow')
  await expect(flow.locator('.react-flow__node-story')).toHaveCount(6)
  // three choices split: logic (if/otherwise), "depends on", and a check
  await expect(flow.locator('.fork-node')).toHaveCount(3)
  const labels = flow.locator('.react-flow__edge-textwrapper')
  await expect(labels.filter({ hasText: /^otherwise$/ })).toHaveCount(2)
  await expect(labels.filter({ hasText: /Dead End Yet\? is off/ })).toHaveCount(1)
  await expect(labels.filter({ hasText: 'first time' })).toHaveCount(1)
  await expect(labels.filter({ hasText: '✓' })).toHaveCount(1)
  await expect(labels.filter({ hasText: '✗' })).toHaveCount(1)
  await page.getByRole('button', { name: /fit view/i }).click()
  await page.screenshot({ path: 'test-results/branching-map.png' })
  // clicking a fork opens its choice
  await flow.locator('.fork-node').first().click()
  await expect(page.getByLabel('Label', { exact: true })).toHaveValue('New choice')
  // switch a plain choice to "Depends on…": a new branch appears per row
  await flow.locator('.react-flow__node-story', { hasText: 'Fork in the passage' }).click()
  await page.getByLabel('Properties').getByText('Right', { exact: true }).click()
  await page.getByRole('radio', { name: '⑂ Depends on…' }).click()
  await page.getByRole('button', { name: '+ Else if' }).click()
  const route2 = page.getByLabel('Route 2')
  await expect(route2.getByRole('button', { name: '+ Set the condition' })).toBeVisible()
  await route2.getByRole('combobox', { name: 'Leads to' }).selectOption({ label: 'Altar Room (ending)' })
  await expect(flow.locator('.fork-node')).toHaveCount(4)
  await expect(page.locator('.choice-summary')).toContainText('Depends:')
  await page.screenshot({ path: 'test-results/branching-depends.png' })
  expect(errors).toEqual([])
})

test('tags: on/off or number, a starting value, and a choice that flips one after its result', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByLabel('Import file').setInputFiles('e2e/fixtures-fork.adventure.json')
  await page.locator('.adv-row', { hasText: 'Fork demo' }).getByRole('button', { name: 'Edit', exact: true }).click()
  await page.locator('nav[aria-label="Library"]').getByRole('button', { name: /Tags/ }).click()
  await page.getByLabel('Properties').getByText('Dead End Yet?', { exact: true }).click()
  await page.getByLabel('Starting value').fill('1')
  await expect(page.getByText('The world starts at 1.')).toBeVisible()
  // switch to on/off: it starts on; back to a number: 1
  await page.getByRole('radio', { name: 'On / off' }).click()
  await expect(page.getByLabel('Starts')).toHaveValue('on')
  await page.getByLabel('Starts').selectOption('off')
  await expect(page.getByText(/starts with it off/)).toBeVisible()
  await page.screenshot({ path: 'test-results/tag-start.png' })
  // a choice: flip the tag after the result
  await page.locator('.react-flow__node-story', { hasText: 'Fork in the passage' }).click()
  await page.getByLabel('Properties').getByText('Right', { exact: true }).click()
  await page.getByText('After the result (before arriving)').click()
  const after = page.locator('.logic-field', { hasText: 'After the result (before arriving)' })
  await after.getByRole('button', { name: '+ Add' }).click()
  await page.locator('.add-menu button', { hasText: 'Flip a tag (on ↔ off)' }).click()
  await expect(after).toContainText('flip')
  // its condition reads "is on / is off" for an on/off tag
  await page.locator('.react-flow__node-story', { hasText: 'Fork in the passage' }).click()
  await page.getByLabel('Properties').getByText('Listen at the wall', { exact: true }).click()
  await expect(page.getByLabel('Compare').first()).toHaveValue('off')
  expect(errors).toEqual([])
})

test('inspect: a choice that stays here pops up its description, Back returns to the scene', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New adventure' }).click()
  await page.locator('.react-flow__node').first().click()
  await page.getByLabel('Properties').getByRole('button', { name: '+ Choice' }).click()
  await page.getByLabel('Label', { exact: true }).fill('Inspect the desk')
  await expect(page.getByLabel('Leads to')).toHaveValue('$stay')
  await page.getByLabel('Description (pops up, then Back)').fill('Ink stains, and a **letter** addressed to you.')
  await expect(page.locator('.choice-summary')).toContainText('Pops up its description')
  await page.getByRole('button', { name: '▶ Play' }).click()
  await page.getByRole('button', { name: /Inspect the desk/ }).click()
  const pop = page.getByRole('dialog', { name: 'Inspect the desk' })
  await expect(pop).toContainText('Ink stains, and a letter addressed to you.')
  await page.waitForTimeout(300) // let the fade finish for the screenshot
  await page.screenshot({ path: 'test-results/inspect-popup.png' })
  await pop.getByRole('button', { name: 'Back' }).click()
  await expect(pop).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Inspect the desk/ })).toBeVisible() // still in the scene
  // Escape closes it too
  await page.getByRole('button', { name: /Inspect the desk/ }).click()
  await expect(pop).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(pop).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a scene title can be hidden from players; the DM still sees it, marked', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New adventure' }).click()
  await page.locator('.react-flow__node').first().click()
  await page.getByLabel('Properties').getByLabel('Title', { exact: true }).fill('The Secret Room')
  await page.getByLabel('Hide the title from players').check()
  await page.getByLabel('Properties').getByRole('button', { name: '+ Choice' }).click()
  await page.getByRole('button', { name: '▶ Play' }).click()
  const scene = page.getByLabel('Scene')
  await expect(scene).toBeVisible()
  await expect(scene.getByText('The Secret Room')).toHaveCount(0)
  await page.getByRole('link', { name: 'Editor' }).click()
  await page.getByRole('button', { name: 'Run as DM' }).click()
  await expect(page.getByLabel('Scene').getByRole('heading', { name: /The Secret Room/ })).toContainText('hidden from players')
  await page.screenshot({ path: 'test-results/hidden-title-dm.png' })
  expect(errors).toEqual([])
})

test('typed commands: one choice, different words do different things', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New adventure' }).click()
  await page.locator('.react-flow__node').first().click()
  await page.getByLabel('Properties').getByRole('button', { name: '+ Choice' }).click()
  await page.getByLabel('Label', { exact: true }).fill('Piano')
  await page.getByText('Secret / typed').click()
  await page.getByText('Typed commands', { exact: true }).click()
  await page.getByRole('button', { name: '+ Typed command' }).click()
  const t1 = page.getByLabel('Typed command 1')
  await t1.getByLabel(/Trigger words/).pressSequentially('play piano, play')
  await t1.getByLabel('Description (pops up, then Back)').fill('A waltz plays itself out.')
  await page.getByRole('button', { name: '+ Typed command' }).click()
  const t2 = page.getByLabel('Typed command 2')
  await t2.getByLabel(/Trigger words/).pressSequentially('look under piano')
  await t2.getByLabel('Description (pops up, then Back)').fill('A small key, taped underneath.')
  await expect(t1.locator('b').first()).toHaveText('“play piano”')
  await page.screenshot({ path: 'test-results/typed-commands-editor.png' })
  await page.getByRole('button', { name: 'Run as DM' }).click()
  await expect(page.getByText('⌨ “play piano” · “look under piano”')).toBeVisible()
  const box = page.getByRole('textbox', { name: 'Try something' })
  await box.fill('play the piano')
  await page.getByLabel('Typed commands').getByRole('button', { name: 'Try', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Play piano' })).toContainText('A waltz plays itself out.')
  await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click()
  await box.fill('look under the piano')
  await page.getByLabel('Typed commands').getByRole('button', { name: 'Try', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Look under piano' })).toContainText('A small key, taped underneath.')
  await page.screenshot({ path: 'test-results/typed-commands-play.png' })
  expect(errors).toEqual([])
})

test('a page left open after a deploy offers to reload', async ({ page }) => {
  await page.route('**/version.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 'newer-build' }) }))
  await page.reload()
  const notice = page.getByRole('status').filter({ hasText: 'A new version is out.' })
  await expect(notice).toBeVisible()
  await notice.getByRole('button', { name: 'Later' }).click()
  await expect(notice).toHaveCount(0)
})

test('a saved adventure with a bad value is repaired on load (and says so); one that cannot load says why', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New adventure' }).click()
  await expect(page.locator('.react-flow__node').first()).toBeVisible()
  await page.goto('/#/')
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('cyoa:v1:adventure:'))!
    const real = JSON.parse(localStorage.getItem(key)!)
    const node = { ...real.nodes[0], title: 'Which Way?' }
    const fixable = {
      ...real,
      id: 'fixable',
      title: 'Fixable one',
      nodes: [{ ...node, choices: [{ id: 'c', label: 'Right', resolution: { type: 'goto', to: '$stay' }, effects: [{ type: 'banana' }] }] }],
    }
    const broken = { ...real, id: 'broken', title: 'Broken one', nodes: [{ ...node, type: 'banana' }] }
    localStorage.setItem(
      'cyoa:v1:adventures',
      JSON.stringify([
        { id: 'fixable', title: 'Fixable one' },
        { id: 'broken', title: 'Broken one' },
      ]),
    ) // no dates: must not crash Home
    localStorage.setItem('cyoa:v1:adventure:fixable', JSON.stringify(fixable))
    localStorage.setItem('cyoa:v1:adventure:broken', JSON.stringify(broken))
  })
  await page.reload()
  const fixRow = page.locator('.adv-row', { hasText: 'Fixable one' })
  const badRow = page.locator('.adv-row', { hasText: 'Broken one' })
  await expect(badRow.getByRole('alert')).toContainText("Can't open this adventure: nodes.0.type")
  await expect(badRow.getByRole('button', { name: 'Edit', exact: true })).toBeDisabled()
  await expect(badRow.getByRole('button', { name: 'Export' })).toBeEnabled() // nothing is lost: it can be downloaded as saved
  await expect(badRow.getByRole('button', { name: 'Delete' })).toBeEnabled()
  await page.screenshot({ path: 'test-results/home-load-problems.png' })
  await expect(fixRow).toContainText('Fixed when loading: removed one bad value')
  await fixRow.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.locator('.react-flow__node-story', { hasText: 'Which Way?' })).toBeVisible()
  expect(errors).toEqual([])
})

test('platformer: keyboard run to the flag wins; a pit costs lives; phone buttons work', async ({ page, browser }) => {
  const errors = watchErrors(page)
  await page.getByLabel('Import file').setInputFiles('e2e/fixtures-obby.adventure.json')
  await page.locator('.adv-row', { hasText: 'Obby demo' }).getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: /Run the ledges/ }).click()
  const game = page.getByLabel('Mini-game', { exact: true })
  await expect(game.locator('canvas')).toBeVisible()
  await expect(game.getByText('Reach the flag')).toBeVisible()
  await page.screenshot({ path: 'test-results/platform-play.png' })
  await page.keyboard.down('ArrowRight')
  await expect(game.getByText('Success!')).toBeVisible({ timeout: 6000 })
  await page.keyboard.up('ArrowRight')
  await expect(page.getByRole('heading', { name: 'Across' })).toBeVisible({ timeout: 6000 })
  // the pit: running straight in loses both lives
  await page.goto('/#/')
  await page.locator('.adv-row', { hasText: 'Obby demo' }).getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: /Try the pit/ }).click()
  await expect(game.getByText('Reach the flag')).toBeVisible()
  await page.keyboard.down('d')
  await expect(game.getByText('Failed')).toBeVisible({ timeout: 8000 })
  await page.keyboard.up('d')
  await expect(page.getByText('Down you go.')).toBeVisible()
  expect(errors).toEqual([])
  // phone: hold the ▶ button
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await phone.goto(page.url().split('#')[0] + '#/')
  await phone.evaluate(() => localStorage.setItem('cyoa:welcomed', '1'))
  await phone.getByLabel('Import file').setInputFiles('e2e/fixtures-obby.adventure.json')
  await phone.locator('.adv-row', { hasText: 'Obby demo' }).getByRole('button', { name: 'Play', exact: true }).click()
  await phone.getByRole('button', { name: /Run the ledges/ }).click()
  const pg = phone.getByLabel('Mini-game', { exact: true })
  await expect(pg.getByText('Reach the flag')).toBeVisible()
  const right = pg.getByRole('button', { name: 'Right' })
  const box = (await right.boundingBox())!
  await phone.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await phone.mouse.down()
  await expect(pg.getByText('Success!')).toBeVisible({ timeout: 6000 })
  await phone.mouse.up()
  await phone.screenshot({ path: 'test-results/platform-phone.png' })
  await phone.close()
})

test('level builder: paint tiles, see if it can be beaten, try it', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByRole('button', { name: 'New adventure' }).click()
  await page.locator('.react-flow__node').first().click()
  await page.getByLabel('Properties').getByRole('button', { name: '+ Choice' }).click()
  const fx = page.locator('.logic-field', { hasText: 'Effects (before the result)' })
  await fx.getByRole('button', { name: '+ Add' }).click()
  await page.locator('.add-menu button', { hasText: 'Play a mini-game' }).click()
  await page.getByLabel('Game').selectOption('platform')
  const lb = page.getByLabel('Level builder')
  await expect(lb.getByRole('status')).toHaveText('✓ Can be beaten')
  // wall off the level with a tall column of ground: no longer beatable
  await lb.getByRole('radio', { name: /Ground/ }).click()
  for (let y = 0; y < 7; y++) await lb.locator(`.lb-cell[data-x="10"][data-y="${y}"]`).click()
  await expect(lb.getByRole('status')).toContainText('No way through found')
  await page.screenshot({ path: 'test-results/level-builder.png' })
  await lb.getByRole('button', { name: 'Reset' }).click()
  await expect(lb.getByRole('status')).toHaveText('✓ Can be beaten')
  await lb.getByRole('button', { name: '▶ Try it' }).click()
  const t = page.getByRole('dialog', { name: 'Try the level' })
  await expect(t.locator('canvas')).toBeVisible()
  await t.getByRole('button', { name: 'Close' }).click()
  await expect(t).toHaveCount(0)
  expect(errors).toEqual([])
})

test('use an item: pick what to use; only set-up items do anything; works on a phone too', async ({ page, browser }) => {
  const errors = watchErrors(page)
  await page.getByLabel('Import file').setInputFiles('e2e/fixtures-obby.adventure.json')
  await page.locator('.adv-row', { hasText: 'Obby demo' }).getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: /Deal with the vines/ }).click()
  const picker = page.getByRole('group', { name: 'Use what for "Deal with the vines"' })
  await expect(picker.getByRole('button')).toHaveText(['Grey-purple powder', 'Rope', 'Short sword', 'Cancel'])
  await page.screenshot({ path: 'test-results/use-item-picker.png' })
  await picker.getByRole('button', { name: 'Rope' }).click()
  await expect(page.getByRole('dialog', { name: 'Deal with the vines' })).toContainText('That does nothing to the vines.')
  await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: /Deal with the vines/ }).click()
  await picker.getByRole('button', { name: 'Grey-purple powder' }).click()
  await expect(page.getByRole('dialog', { name: 'Deal with the vines' })).toContainText('throws the powder back')
  await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click()
  await expect(page.getByText('Mira: Deal with the vines (Grey-purple powder)')).toBeVisible()
  // used up: no longer offered
  await page.getByRole('button', { name: /Deal with the vines/ }).click()
  await expect(picker.getByRole('button', { name: 'Grey-purple powder' })).toHaveCount(0)
  await picker.getByRole('button', { name: 'Cancel' }).click()
  expect(errors).toEqual([])
  // on a phone, through the DM
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const dm = await ctx.newPage()
  await dm.goto(page.url().split('#')[0].replace(/\?.*$/, '') + '?net=local#/')
  await dm.evaluate(() => (localStorage.clear(), localStorage.setItem('cyoa:welcomed', '1')))
  await dm.reload()
  await dm.getByLabel('Import file').setInputFiles('e2e/fixtures-obby.adventure.json')
  await dm.locator('.adv-row', { hasText: 'Obby demo' }).getByRole('button', { name: 'Run as DM' }).click()
  await dm.getByRole('button', { name: /Let players join/ }).click()
  const code = (await dm.locator('.host-code').innerText()).trim()
  const phone = await ctx.newPage()
  await phone.setViewportSize({ width: 390, height: 844 })
  await phone.goto(dm.url().split('#')[0] + `#/join/${code}`)
  await phone.getByLabel('Your name').fill('Sam')
  await phone.getByRole('button', { name: 'Join' }).click()
  await phone.getByRole('button', { name: /Mira/ }).click()
  await phone.getByRole('button', { name: /Deal with the vines/ }).click()
  await phone
    .getByRole('group', { name: /Use what for/ })
    .getByRole('button', { name: 'Short sword' })
    .click()
  const banner = dm.getByLabel('Proposals')
  if (await banner.getByRole('button', { name: /Approve/ }).count()) {
    await expect(banner).toContainText('(Short sword)')
    await banner.getByRole('button', { name: /Approve/ }).click()
  }
  await expect(phone.getByRole('dialog', { name: 'Deal with the vines' })).toContainText('You hack through the vines.')
  await phone.screenshot({ path: 'test-results/use-item-phone.png' })
  await ctx.close()
})

test('editor: a choice can be set to "Use an item" with rows per item', async ({ page }) => {
  const errors = watchErrors(page)
  await page.getByLabel('Import file').setInputFiles('e2e/fixtures-obby.adventure.json')
  await page.locator('.adv-row', { hasText: 'Obby demo' }).getByRole('button', { name: 'Edit', exact: true }).click()
  await page.locator('.react-flow__node-story', { hasText: 'The gap' }).click()
  await page.getByLabel('Properties').getByText('Run the ledges', { exact: true }).click()
  await page.getByRole('radio', { name: '🎒 Use an item' }).click()
  await expect(page.getByLabel('Item 1').getByLabel('Item')).toHaveValue('sword')
  await page.getByRole('button', { name: '+ Another item' }).click()
  await page.getByLabel('Item 2').getByLabel('Item').selectOption({ label: 'Rope' })
  await expect(page.locator('.choice-summary')).toContainText('Use an item: Short sword → stay here; Rope → stay here; anything else → stay here.')
  await page.getByRole('radio', { name: '➜ Go to a scene' }).click()
  await expect(page.getByLabel('Item 1')).toHaveCount(0)
  expect(errors).toEqual([])
})
