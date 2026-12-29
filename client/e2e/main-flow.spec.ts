import { ACCOUNT } from './fakeApi'
import { expect, test } from './test'

test('from the first sign-in to a report', async ({ page, api }) => {
  const dialog = page.getByRole('dialog')
  const menu = page.getByRole('navigation', { name: 'Project' })

  await test.step('sign in, after a wrong password', async () => {
    await page.goto('/login')
    await page.getByLabel('Email').fill(ACCOUNT.email)
    await page.getByLabel('Password', { exact: true }).fill('not the password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password')

    await page.getByLabel('Password', { exact: true }).fill(ACCOUNT.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome, Test Developer' })).toBeVisible()
  })

  await test.step('create a project', async () => {
    await page.getByRole('link', { name: 'Create a project' }).click()
    await dialog.getByLabel('Name').fill('Corner shop')
    await dialog.getByRole('button', { name: 'Create project' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Corner shop' })).toBeVisible()
  })

  await test.step('connect the website', async () => {
    await page.getByRole('link', { name: 'Add a connection' }).click()
    await page.getByRole('button', { name: 'New connection' }).click()
    await dialog.getByLabel('Name').fill('Shop website')
    await dialog.getByLabel('Allowed hosts').fill('staging.shop.test')
    await dialog.getByLabel('I own this application or am authorized to test it.').check()
    await dialog.getByRole('button', { name: 'Create connection' }).click()

    await page.getByRole('button', { name: 'Add environment' }).click()
    await dialog.getByLabel('Name').fill('Staging')
    await expect(dialog.getByLabel('Base URL')).toHaveValue('https://staging.shop.test')
    await dialog.getByRole('button', { name: 'Add environment' }).click()
    await expect(page.getByRole('cell', { name: 'https://staging.shop.test' })).toBeVisible()
  })

  await test.step('discover its pages', async () => {
    await page.getByRole('link', { name: 'Explore the site' }).click()
    await page.getByRole('button', { name: 'Start discovery' }).first().click()
    await dialog.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.getByText('Completed')).toBeVisible()
    await expect(page.getByRole('row', { name: /Your cart/ })).toBeVisible()
  })

  await test.step('write a test', async () => {
    await menu.getByRole('link', { name: 'Test cases' }).click()
    await page.getByRole('button', { name: 'New test case' }).click()
    await dialog.getByLabel('Title').fill('A visitor can open the sign-in page')
    await dialog.getByLabel('Step 1 Path').fill('/login')
    await dialog.getByLabel('Check 1 Text').fill('Welcome back')
    await dialog.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(page.getByText('Only approved test cases can be run.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Run this test' })).toHaveCount(0)
  })

  await test.step('approve it and run it', async () => {
    await page.getByRole('button', { name: 'Approve' }).click()
    await page.getByRole('link', { name: 'Run this test' }).click()
    await dialog.getByRole('button', { name: 'Run', exact: true }).click()
    await expect(page.getByText('0 of 1 done')).toBeVisible()
    await expect(page.getByText('1 passed')).toBeVisible()
    expect(api.runs).toHaveLength(1)
  })

  await test.step('read the report', async () => {
    await page.getByRole('link', { name: 'Open the report' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Corner shop' })).toBeVisible()
    await expect(page.getByText('All passed').first()).toBeVisible()
  })

  await test.step('sign out', async () => {
    await page.getByRole('button', { name: /Test Developer/ }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  })
})

test('a failed check shows what went wrong', async ({ page, api }) => {
  await api.signIn(page)
  const { id } = api.addProject('Corner shop')
  api.connections.push({
    id: 'c', projectId: id, name: 'Shop website', kind: 'WEBSITE', allowedHosts: ['staging.shop.test'], status: 'ACTIVE', authorizationConfirmedAt: '', createdAt: '', updatedAt: '',
    environments: [{ id: 'e', projectId: id, connectionId: 'c', name: 'Staging', type: 'STAGING', baseUrl: 'https://staging.shop.test', configJson: {}, status: 'ENABLED', verificationStatus: 'UNVERIFIED', verifiedAt: null, verificationToken: '', hasCredentials: false, createdAt: '', updatedAt: '' }],
  })
  api.addTestCase(id, { title: 'The start page greets visitors' }).status = 'APPROVED'
  api.addTestCase(id, { title: 'The cart shows its total', assertions: [{ type: 'TEXT_VISIBLE', value: 'missing total' }] }).status = 'APPROVED'
  api.addTestCase(id, { title: 'Nobody has approved this one' })

  await page.goto(`/projects/${id}/test-runs`)
  await page.getByRole('button', { name: 'Run tests' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByText('1 passed, 1 failed')).toBeVisible()
  await expect(page.getByText('Nobody has approved this one')).toHaveCount(0)

  await page.getByText('The cart shows its total').click()
  await expect(page.getByText('The page does not show "missing total".').first()).toBeVisible()

  await page.goto(`/projects/${id}/report`)
  await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'The cart shows its total' })).toBeVisible()
})
