import AxeBuilder from '@axe-core/playwright'
import { devices, type Page } from '@playwright/test'
import { ACCOUNT } from './fakeApi'
import { expect, test } from './test'

const PAGES = [
  { path: '/', heading: 'Find the bugs before your users do' },
  { path: '/sample-report', heading: 'Corner Shop' },
  { path: '/login', heading: 'Sign in' },
  { path: '/register', heading: 'Create account' },
]

/** Shows every part once, because some fade in when they are scrolled to. */
async function openStill(page: Page, path: string, heading: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
}

for (const { path, heading } of PAGES) {
  test(`${path} has no accessibility problems`, async ({ page }) => {
    await openStill(page, path, heading)
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`)).toEqual([])
  })

  test.describe('on a phone', () => {
    const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7']
    test.use({ viewport, userAgent, isMobile, hasTouch })
    test(`${path} does not scroll sideways`, async ({ page }) => {
      await openStill(page, path, heading)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    })
  })
}

test('the sample report needs no account and asks the server for nothing about a project', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/')) asked.push(new URL(request.url()).pathname)
  })
  await page.goto('/sample-report')
  await expect(page.getByText('The shop and all its numbers are made up', { exact: false })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible()
  await expect(page.getByText('A guess by qwen3.5:4b, not a confirmed cause.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: /again|Explain/ })).toHaveCount(0)
  await expect(page.locator('main a[href^="/projects"]')).toHaveCount(0)
  expect(asked.filter((path) => /projects|test-|reports/.test(path))).toEqual([])

  await page.getByRole('link', { name: 'Test your own site' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Create account' })).toBeVisible()
})

test('a visitor finds the way from the first page to an account', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'See a sample report' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Corner Shop' })).toBeVisible()
  await page.getByRole('link', { name: 'VerityQA', exact: true }).click()
  await page.getByRole('link', { name: 'Create account' }).last().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Create account' })).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('other addresses ask for a sign-in first and open afterwards', async ({ page, api }) => {
  const { id } = api.addProject('Corner Shop')
  await page.goto(`/projects/${id}/test-cases`)
  await expect(page).toHaveURL('/login')
  await page.getByLabel('Email').fill(ACCOUNT.email)
  await page.getByLabel('Password', { exact: true }).fill(ACCOUNT.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Test cases' })).toBeVisible()
})
