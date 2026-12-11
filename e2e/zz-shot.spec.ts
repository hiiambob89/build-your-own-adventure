import { test } from '@playwright/test'
test('flip1 tag form', async ({ page }) => {
  await page.goto('/#/')
  await page.evaluate(() => (localStorage.clear(), localStorage.setItem('cyoa:welcomed', '1')))
  await page.reload()
  await page.getByRole('button', { name: 'New adventure' }).click()
  await page.locator('nav[aria-label="Library"]').getByRole('button', { name: /Tags/ }).click()
  await page.getByLabel('Properties').getByRole('button', { name: '+ New' }).click()
  await page.getByLabel('Properties').getByLabel('Name').fill('flip1')
  await page.getByLabel('Properties').getByText('world', { exact: true }).click()
  await page.getByLabel('Properties').getByText('character', { exact: true }).click()
  await page.getByLabel('Properties').locator('.tag-start').screenshot({ path: 'test-results/flip1-a.png' })
  await page.getByLabel('Properties').screenshot({ path: 'test-results/flip1.png' })
})
