import { expect, test } from './test'

test.beforeEach(async ({ page, api }) => {
  await api.signIn(page)
  const { id } = api.addProject('Corner shop')
  for (let i = 1; i <= 45; i++) api.addTestCase(id, { title: `Cart rule ${i}`, type: i % 2 ? 'FUNCTIONAL' : 'NEGATIVE' })
  api.addTestCase(id, { title: 'Sign in with a valid account' })
})

test('going back shows the same filtered page', async ({ page, api }) => {
  const list = `/projects/${api.projects[0].id}/test-cases`
  await page.goto(list)
  await page.getByLabel('Search test cases').fill('cart')
  await expect(page.getByText('Page 1 of 3 · 45 matching')).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Page 2 of 3 · 45 matching')).toBeVisible()
  const filtered = page.url()

  await page.getByRole('link', { name: /^Cart rule/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Review' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(filtered)
  await expect(page.getByLabel('Search test cases')).toHaveValue('cart')

  await page.getByRole('link', { name: /^Cart rule/ }).first().click()
  await page.getByRole('link', { name: 'All test cases' }).click()
  await expect(page).toHaveURL(filtered)
})

test('a copied address opens the same list', async ({ page, api }) => {
  await page.goto(`/projects/${api.projects[0].id}/test-cases?search=cart&type=NEGATIVE&page=2`)
  await expect(page.getByText('Page 2 of 2 · 22 matching')).toBeVisible()
  await expect(page.getByLabel('Test type')).toHaveValue('NEGATIVE')
})

test('the compact view shows more rows and is remembered', async ({ page, api }) => {
  await page.goto(`/projects/${api.projects[0].id}/test-cases`)
  const row = page.getByRole('row', { name: /^Cart rule 45/ })
  const height = async () => (await row.boundingBox())?.height ?? 0
  await expect(row).toBeVisible()
  const usual = await height()

  await page.getByRole('button', { name: /Test Developer/ }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Compact view' }).click()
  await expect.poll(height).toBeLessThan(usual * 0.8)

  await page.reload()
  await expect(row).toBeVisible()
  expect(await height()).toBeLessThan(usual * 0.8)
})

test('a page number that makes no sense opens the first page', async ({ page, api }) => {
  await page.goto(`/projects/${api.projects[0].id}/test-cases?page=-4`)
  await expect(page.getByText('Page 1 of 3 · 46 total')).toBeVisible()
})
