import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

test('filters narrow the results and are remembered', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('searchbox').fill('mercy rule')
  await expect(page.locator('.stream', { hasText: 'Rep' }).first()).toBeVisible()
  await page.getByLabel('Division').selectOption('Select')
  await expect(page.locator('.stream', { hasText: 'Rep' })).toHaveCount(0)
  await page.getByLabel('Age').selectOption('15U')
  await page.getByRole('searchbox').fill('bat')
  await expect(page.getByRole('listitem').first()).toContainText('A11.01')
  await expect(page.getByRole('listitem').first()).toContainText('b(ii)')
  await page.reload()
  await expect(page.getByLabel('Age')).toHaveValue('15U')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test('rules can be saved, exported, removed and imported', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('searchbox').fill('15U bat')
  const save = page.getByRole('button', { name: 'Save A11.01 b(ii) Bat Rules' })
  await save.click()
  await expect(save).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await page.getByRole('link', { name: 'Saved' }).click()
  await expect(page.getByRole('listitem')).toContainText('b(ii)')

  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export' }).click()
  const file = await (await waiting).path()
  expect(JSON.parse(readFileSync(file, 'utf8')).bookmarks).toHaveLength(1)

  await save.click()
  await expect(page.getByText('Nothing saved yet')).toBeVisible()
  await page.getByLabel('Import').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByRole('status')).toContainText('Nothing was changed')
  await page.getByLabel('Import').setInputFiles({ name: 'y.json', mimeType: 'application/json', buffer: readFileSync(file) })
  await expect(page.getByRole('listitem')).toContainText('b(ii)')
})

test('a saved rule that no longer exists is explained', async ({ page }) => {
  await page.addInitScript(() => {
    const old = { id: 'gone:X1:a', number: 'X1', clause: 'a', title: 'Old rule', document: 'Old book' }
    localStorage.setItem('rule-finder-bookmarks', JSON.stringify({ bookmarks: [old] }))
  })
  await page.goto('/#saved')
  await expect(page.getByRole('listitem')).toContainText('no longer in the current rules')
})

test('status lists documents and puts problems first', async ({ page }) => {
  await page.goto('/#status')
  await expect(page.getByText(/^All \d+ documents were checked/)).toBeVisible()
  await page.route('**/data/status.json', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    Object.assign(data.documents[5], { ok: false, error: 'NOT_FOUND' })
    await route.fulfill({ response, json: data })
  })
  await page.reload()
  await expect(page.getByRole('listitem').first()).toContainText('The file was not found')
})
