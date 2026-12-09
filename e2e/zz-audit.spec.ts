import { test } from '@playwright/test'
test('new adventure', async ({ page }) => {
  const errs: string[] = []
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message + '\n' + (e.stack ?? '').split('\n').slice(0, 6).join('\n')))
  page.on('console', (m) => m.type() === 'error' && errs.push('CONSOLE ' + m.text()))
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/')
  const btns = await page.getByRole('button').allInnerTexts()
  console.log('BUTTONS', btns.join(' | '))
  await page.getByRole('button', { name: /New adventure|New blank/ }).first().click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'audit/new.png' })
  console.log('URL', page.url())
  console.log(errs.join('\n'))
})
