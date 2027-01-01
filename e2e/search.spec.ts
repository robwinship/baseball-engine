import { expect, test } from '@playwright/test'

test('a coach finds the bat rule on a phone', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('searchbox').fill('15U bat')
  const first = page.getByRole('listitem').first()
  await expect(first).toContainText('A11.01')
  await expect(first.locator('.clause').first()).toContainText('b(ii)')
  await expect(first).toContainText('no division stated')
  const link = first.getByRole('link', { name: /official PDF/ }).first()
  await expect(link).toContainText('page 11')
  await expect(link).toHaveAttribute('href', /^https:\/\/digitalshift-assets\.sfo2\.cdn\.digitaloceanspaces\.com\/.+\.pdf$/)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  await page.screenshot({ path: 'test-results/phone.png' })
})

test('no match and failed data are explained', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('searchbox').fill('zzzzqqq')
  await expect(page.getByRole('status')).toContainText('No rule found')
  await page.route('**/data/index.json', (r) => r.abort())
  await page.reload()
  await expect(page.getByRole('alert')).toBeVisible()
})

test('quoted search is exact, with a way out when nothing matches', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '"double first base"' }).click()
  await expect(page.getByRole('listitem').first()).toContainText('A10.01')
  await expect(page.locator('mark').first()).toHaveText(/double first base/i)
  await page.getByRole('searchbox').fill('\u201c15U bat\u201d')
  await expect(page.getByRole('status')).toContainText('No exact match')
})

test('long rules can be expanded', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('searchbox').fill('A13.01')
  const more = page.getByRole('button', { name: /^Show \d+ more/ })
  await more.click()
  await expect(more).toHaveCount(0)
  expect(await page.locator('.clause').count()).toBeGreaterThan(20)
})

test('a fact is shown with the excerpt, and a draft is labelled', async ({ page }) => {
  await page.route('**/data/index.json', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    data.facts = {
      'oba-procedures-playing-rules:A11.01:b(ii)': [
        { text: 'Sample checked fact.', divisions: ['15U'], draft: false },
        { text: 'Sample draft fact.', divisions: [], draft: true },
      ],
    }
    await route.fulfill({ response, json: data })
  })
  await page.goto('/')
  await page.getByRole('searchbox').fill('15U bat')
  const facts = page.locator('.facts').first()
  await expect(facts.getByText('Sample checked fact.')).not.toContainText('Draft')
  await expect(facts.getByText('Sample draft fact.')).toContainText('Draft, not checked')
  await expect(page.locator('.clause').first().getByRole('link', { name: /official PDF/ })).toContainText('Continues in the official PDF')
})
