/**
 * The walk: every screen, every button, from a fresh start each time. Any crash, blank screen or console error is
 * recorded with the screen and button name, and the test fails with the full list.
 * Buttons that open the OS (file pickers) or navigate off-site are skipped.
 */
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'

test.describe.configure({ mode: 'parallel', retries: 0 })
test.setTimeout(1_200_000)

const SKIP = /^(Import adventure|Download|⛶|Copy details|Reload)/
const IGNORED_CONSOLE = /Download the React DevTools|favicon|net::ERR_ABORTED|WebSocket|ERR_NAME_NOT_RESOLVED|Failed to load resource/

type Problem = string
const watched = new WeakMap<Page, { problems: Problem[]; where: () => string }>()
/** One set of listeners per page; later calls just retarget where problems go. */
function watch(page: Page, problems: Problem[], where: () => string) {
  const had = watched.get(page)
  watched.set(page, { problems, where })
  if (had) return
  const w = () => watched.get(page)!
  page.on('pageerror', (e) => w().problems.push(`${w().where()}: page error: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && !IGNORED_CONSOLE.test(m.text()) && w().problems.push(`${w().where()}: console: ${m.text().slice(0, 200)}`))
  page.on('dialog', (d) => void (d.type() === 'prompt' ? d.accept('Test') : d.accept()).catch(() => {}))
}

async function alive(page: Page, problems: Problem[], where: string) {
  const crash = page.locator('.crash')
  if (await crash.count()) problems.push(`${where}: crash screen: ${(await crash.innerText()).slice(0, 200)}`)
  const text = (
    await page
      .locator('#root')
      .innerText()
      .catch(() => '')
  ).trim()
  if (!text) problems.push(`${where}: BLANK SCREEN`)
}

/** Fresh browser storage, then run setup to reach a screen. */
async function fresh(page: Page, setup: (p: Page) => Promise<void>) {
  if (!page.url().startsWith('http')) await page.goto('/?net=local#/')
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem('cyoa:welcomed', '1')
    location.hash = '#/'
  })
  await page.reload()
  await setup(page)
}

/** Click every visible, enabled button inside `scope` (one per fresh setup). */
async function clickAll(page: Page, problems: Problem[], screen: string, setup: (p: Page) => Promise<void>, scope = 'body', max = 80) {
  let current = ''
  watch(page, problems, () => current || screen)
  await fresh(page, setup)
  const labels = await page
    .locator(`${scope} button:visible`)
    .evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.getAttribute('title') || '').trim().slice(0, 60)))
  const seen = new Map<string, number>()
  for (const [i, label] of labels.slice(0, max).entries()) {
    if (SKIP.test(label)) continue
    const n = seen.get(label) ?? 0
    seen.set(label, n + 1)
    current = `${screen} → [${label || `button #${i}`}]${n ? ` (#${n + 1})` : ''}`
    await fresh(page, setup)
    const btn = page.locator(`${scope} button:visible`).nth(i)
    if (!(await btn.count()) || !(await btn.isEnabled().catch(() => false))) continue
    const chooser = page.waitForEvent('filechooser', { timeout: 300 }).catch(() => undefined)
    await btn.click({ timeout: 2000 }).catch((e) => problems.push(`${current}: could not click: ${String(e).split('\n')[0]}`))
    await chooser
    await page.waitForTimeout(120)
    await alive(page, problems, current)
  }
  current = ''
}

/** Players never see odds or roll numbers (the DM does). */
async function noOdds(page: Page, scope: string, problems: Problem[], where: string) {
  const text = await page
    .locator(scope)
    .first()
    .innerText()
    .catch(() => '')
  const m = text.match(/.{0,40}\d+\s?%.{0,20}|.{0,30}rolled \d+.{0,10}/)
  if (m) problems.push(`${where}: players can see odds: "${m[0].replace(/\n/g, ' ')}"`)
}

const report = (problems: Problem[]) => {
  const name = test
    .info()
    .title.replace(/[^a-z0-9]+/gi, '-')
    .slice(0, 60)
  fs.mkdirSync('test-results/walk', { recursive: true })
  fs.writeFileSync(`test-results/walk/${name}.txt`, problems.join('\n'))
  expect(problems, `\n${problems.join('\n')}\n`).toEqual([])
}

// ---------------------------------------------------------------------------------------------------- screens

test('walk: Home, every button', async ({ page }) => {
  const problems: Problem[] = []
  await clickAll(page, problems, 'Home', async () => {})
  // and the first-visit card
  await clickAll(
    page,
    problems,
    'Home (first visit)',
    async (p) => {
      await p.evaluate(() => localStorage.removeItem('cyoa:welcomed'))
      await p.reload()
    },
    '[aria-label="Start here"]',
  )
  report(problems)
})

const newAdventure = async (p: Page) => {
  await p.getByRole('button', { name: 'New adventure' }).click()
  await p.locator('nav[aria-label="Library"]').waitFor()
}
const editSample = (name: string) => async (p: Page) => {
  await p.locator('.adv-row', { hasText: name }).getByRole('button', { name: 'Edit' }).click()
  await p.locator('nav[aria-label="Library"]').waitFor()
}

test('walk: editor toolbar and library tabs (new + showcase)', async ({ page }) => {
  const problems: Problem[] = []
  for (const [name, setup] of [
    ['new adventure', newAdventure],
    ['showcase', editSample('Sunken Shrine')],
  ] as const) {
    await clickAll(page, problems, `Editor (${name}) toolbar`, setup, '.editor-toolbar')
    await clickAll(page, problems, `Editor (${name}) library nav`, setup, 'nav[aria-label="Library"]')
  }
  report(problems)
})

test('walk: every library tab, + New, and every button in its form', async ({ page }) => {
  const problems: Problem[] = []
  let current = ''
  watch(page, problems, () => current)
  await fresh(page, newAdventure)
  const tabs = (await page.locator('nav[aria-label="Library"] button').allInnerTexts()).map((t) => t.replace(/\s*\d+$/, '').trim()).filter(Boolean)
  for (const tab of tabs) {
    current = `Library ${tab}`
    const open = async (p: Page) => {
      await newAdventure(p)
      await p.locator('nav[aria-label="Library"] button', { hasText: tab }).first().click()
      const add = p
        .getByLabel('Properties')
        .getByRole('button', { name: /^\+ New|^\+ Add|^\+ / })
        .first()
      if (await add.count()) await add.click({ timeout: 2000 }).catch(() => {})
    }
    await fresh(page, open)
    await alive(page, problems, `${current} (+ New)`)
    await clickAll(page, problems, `Library ${tab} form`, open, '[aria-label="Properties"]', 60)
  }
  report(problems)
})

test('walk: every logic block type can be added and edited', async ({ page }) => {
  const problems: Problem[] = []
  let current = ''
  watch(page, problems, () => current)
  const toTrigger = async (p: Page) => {
    await editSample('Sunken Shrine')(p)
    await p.locator('nav[aria-label="Library"] button', { hasText: 'Global rules' }).click()
    await p.getByLabel('Properties').getByRole('button', { name: /^\+ / }).first().click({ timeout: 5000 })
  }
  await fresh(page, toTrigger)
  const addBtn = page.getByLabel('Properties').getByRole('button', { name: '+ Add' }).first()
  await addBtn.click()
  const items = await page.locator('.add-menu button').allInnerTexts()
  expect(items.length, 'the + Add menu should list block types').toBeGreaterThan(10)
  for (const item of items.map((s) => s.trim()).filter(Boolean)) {
    current = `+ Add → ${item}`
    await fresh(page, toTrigger)
    await page.getByLabel('Properties').getByRole('button', { name: '+ Add' }).first().click()
    await page.locator('.add-menu button', { hasText: item }).first().click()
    await page.waitForTimeout(150)
    await alive(page, problems, current)
    // flip every select in the new block's form through each option
    const selects = page.getByLabel('Properties').locator('.block.open .block-body select:visible')
    const n = Math.min(await selects.count(), 6)
    for (let i = 0; i < n; i++) {
      const opts = await selects
        .nth(i)
        .locator('option')
        .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))
      for (const v of opts.slice(0, 12)) {
        await selects
          .nth(i)
          .selectOption(v, { timeout: 2000 })
          .catch(() => {})
        await alive(page, problems, `${current} · select #${i} = ${v}`)
      }
    }
  }
  report(problems)
})

test('walk: scenes and choices in the showcase', async ({ page }) => {
  const problems: Problem[] = []
  let current = ''
  watch(page, problems, () => current)
  await fresh(page, editSample('Sunken Shrine'))
  const titles = (await page.locator('.react-flow__node').allInnerTexts())
    .map((t) => t.split('\n').find((l) => l.trim() && !/^(START|STORY|ENDING|ENCOUNTER|DUNGEON)/.test(l.trim())) ?? '')
    .filter(Boolean)
  for (const t of titles.slice(0, 30)) {
    current = `Scene "${t}"`
    await page.keyboard.press('Escape')
    await page.locator('.react-flow__pane').click({ position: { x: 3, y: 3 } })
    await page.keyboard.press('Control+k')
    const find = page.getByLabel('Find a scene')
    if (!(await find.count())) break
    await find.fill(t)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(150)
    await alive(page, problems, current)
    const rows = page.getByLabel('Properties').locator('.row-item')
    const count = Math.min(await rows.count(), 6)
    for (let i = 0; i < count; i++) {
      current = `Scene "${t}" → choice #${i + 1}`
      await rows
        .nth(i)
        .click({ timeout: 2000 })
        .catch(() => {})
      await page.waitForTimeout(100)
      await alive(page, problems, current)
      for (const r of await page.getByRole('radio').all()) {
        await r.click({ timeout: 2000 }).catch(() => {})
        await alive(page, problems, `${current} · result type`)
      }
      await page.keyboard.press('Control+z')
      await page.keyboard.press('Control+z')
      await page.keyboard.press('Control+z')
      await page.keyboard.press('Control+k')
      await page.getByLabel('Find a scene').fill(t)
      await page.keyboard.press('Enter')
    }
  }
  report(problems)
})

for (const sample of ['Sunken Shrine', 'Funhouse', 'Vesper House', 'starter']) {
  test(`walk: play ${sample} as players and as DM for 40 steps, pressing everything`, async ({ page }) => {
    const problems: Problem[] = []
    let current = ''
    watch(page, problems, () => current)
    for (const mode of ['Play', 'Run as DM'] as const) {
      await fresh(page, async (p) => {
        const row = sample === 'starter' ? undefined : p.locator('.adv-row', { hasText: sample })
        if (row) await row.getByRole('button', { name: mode, exact: true }).click()
        else {
          await p.getByRole('button', { name: 'New from starter pack' }).click()
          await p
            .getByRole('button', { name: mode === 'Play' ? /▶ Play/ : 'Run as DM' })
            .first()
            .click()
        }
      })
      let rng = 7
      const next = (n: number) => ((rng = (rng * 1103515245 + 12345) % 2147483648), rng % n)
      for (let step = 0; step < 40; step++) {
        current = `${sample} (${mode}) step ${step}`
        await alive(page, problems, current)
        if (mode === 'Play') await noOdds(page, '.play', problems, current)
        const game = page.getByLabel('Mini-game')
        if (await game.count()) {
          const pass = game.getByRole('button', { name: 'Pass', exact: true })
          const giveUp = game.getByRole('button', { name: 'Give up' })
          if (await pass.count()) await pass.click({ timeout: 2000 }).catch(() => {})
          else if (await giveUp.count()) await giveUp.click({ timeout: 2000 }).catch(() => {})
          await page.waitForTimeout(1000)
          continue
        }
        const buttons = page.locator('.play button:visible:enabled')
        const labels = (await buttons.allInnerTexts()).map((s) => s.trim())
        const safe = labels.map((l, i) => [l, i] as const).filter(([l]) => l && !/Restart|Leave|Delete|Let players join|Stop hosting|Export|Open TV|Save$|Undo|Redo|Split/.test(l))
        if (!safe.length) break
        const [label, i] = safe[next(safe.length)]
        current = `${sample} (${mode}) step ${step} → [${label.slice(0, 50)}]`
        await buttons
          .nth(i)
          .click({ timeout: 2000 })
          .catch(() => {})
        await page.waitForTimeout(120)
        const pick = page.getByLabel('Choose', { exact: false }).getByRole('button').first()
        if (await pick.count().catch(() => 0)) await pick.click({ timeout: 2000 }).catch(() => {})
      }
      // DM controls, one by one
      if (mode === 'Run as DM')
        await clickAll(
          page,
          problems,
          `${sample} DM controls`,
          async (p) => {
            const row = sample === 'starter' ? undefined : p.locator('.adv-row', { hasText: sample })
            if (row) await row.getByRole('button', { name: 'Run as DM', exact: true }).click()
            else {
              await p.getByRole('button', { name: 'New from starter pack' }).click()
              await p.getByRole('button', { name: 'Run as DM' }).first().click()
            }
          },
          '[aria-label="DM controls"]',
          40,
        )
    }
    report(problems)
  })
}

test('walk: TV display and a phone, every button', async ({ page, context }) => {
  const problems: Problem[] = []
  watch(page, problems, () => 'DM (with TV and phone)')
  await fresh(page, async (p) => {
    await p.locator('.adv-row', { hasText: 'Sunken Shrine' }).getByRole('button', { name: 'Run as DM', exact: true }).click()
  })
  const tv = await context.newPage()
  watch(tv, problems, () => 'TV')
  await tv.goto('/?net=local#/display')
  await alive(tv, problems, 'TV')
  await page.getByRole('button', { name: /Let players join/ }).click()
  const code = (await page.locator('.host-code').innerText()).trim()
  const phone = await context.newPage()
  await phone.setViewportSize({ width: 390, height: 844 })
  watch(phone, problems, () => 'Phone')
  await phone.goto(`/?net=local#/join/${code}`)
  await phone.getByLabel('Your name').fill('Walker')
  await phone.getByRole('button', { name: 'Join' }).click()
  await phone.getByRole('button', { name: /Mira/ }).click()
  for (let i = 0; i < 12; i++) {
    await alive(phone, problems, `Phone step ${i}`)
    await alive(tv, problems, `TV step ${i}`)
    await noOdds(phone, 'body', problems, `Phone step ${i}`)
    await noOdds(tv, 'body', problems, `TV step ${i}`)
    const btns = phone.locator('button:visible:enabled')
    const labels = (await btns.allInnerTexts()).map((s) => s.trim())
    const idx = labels.findIndex((l, k) => k >= i % Math.max(1, labels.length) && l && !/Leave|Switch character/.test(l))
    if (idx < 0) break
    await btns
      .nth(idx)
      .click({ timeout: 2000 })
      .catch(() => {})
    await page.waitForTimeout(150)
    const approve = page.getByLabel('Proposals').getByRole('button', { name: /Approve/ })
    if (await approve.count()) await approve.first().click()
    await page.waitForTimeout(150)
  }
  report(problems)
})
