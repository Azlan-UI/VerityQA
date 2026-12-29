import { test as base, expect } from '@playwright/test'
import { FakeApi } from './fakeApi'

/** Every test also fails if the page has an error or asks for something that does not exist. */
export const test = base.extend<{ api: FakeApi }>({
  api: [
    async ({ page }, provide) => {
      const api = new FakeApi()
      const errors: string[] = []
      page.on('pageerror', ({ message }) => errors.push(message))
      page.on('console', (message) => {
        // The browser itself reports answers such as 401, which some tests want.
        if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(message.text())
      })
      await api.attach(page)
      await provide(api)
      expect(errors, 'errors on the page').toEqual([])
      expect(api.unknown, 'requests that the fake API does not know').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
