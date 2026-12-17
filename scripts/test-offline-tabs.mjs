/* global localStorage, Storage */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { env } from 'node:process'

const { chromium } = await import(env.EMPIRE_PLAYWRIGHT ?? 'playwright')
const url = env.EMPIRE_BROWSER_URL ?? 'http://127.0.0.1:4173/'
const browser = await chromium.launch({
  executablePath: env.CHROMIUM_PATH,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const key = 'empire-syndicate.save'
const start = 1_800_000_000_000
const saved = page => page.evaluate(key => localStorage.getItem(key), key)
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const notice = page => page.getByText('Production was limited to the latest 24 hours.', { exact: false })

try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } })
    try {
      const setup = await context.newPage()
      await setup.clock.setFixedTime(start)
      await setup.goto(url)
      await button(setup, 'Plots').click()
      await button(setup, /Central Works Vacant/).click()
      await button(setup, /Build Logging camp/).click()
      await button(setup, 'Confirm purchase').click()
      await setup.getByText('Logging camp constructed.').waitFor()
      const staleSave = await saved(setup)
      assert.equal(JSON.parse(staleSave).empire.inventory.logs, 0)
      await setup.close()

      const first = await context.newPage()
      const second = await context.newPage()
      const later = start + 2 * 86_400_000
      await first.clock.setFixedTime(later)
      await second.clock.setFixedTime(later + 2_000)
      // Simulate a renderer returning the old localStorage value after the other
      // renderer has committed. The tabs still share the real IndexedDB database.
      await second.addInitScript(({ key, staleSave }) => {
        const read = Storage.prototype.getItem
        Storage.prototype.getItem = function (name) {
          return this === localStorage && name === key ? staleSave : read.call(this, name)
        }
      }, { key, staleSave })

      await Promise.all([first.goto(url), second.goto(url)])
      for (const page of [first, second]) await page.getByRole('button', { name: 'Logs, 498 logs available' }).waitFor()
      assert.equal(await notice(first).count() + await notice(second).count(), 1)
      const settlement = await saved(first)
      assert.equal(JSON.parse(settlement).empire.finance.wages, 83 * 2300)
      assert.equal(JSON.parse(settlement).empire.inventory.logs, 498)
      await Promise.all([first.reload(), second.reload()])
      for (const page of [first, second]) await page.getByRole('button', { name: 'Logs, 498 logs available' }).waitFor()
      assert.equal(await notice(first).count() + await notice(second).count(), 0)
      assert.equal(await saved(first), settlement)
      log(`${width}px: one saved offline settlement and one notice across two tabs and reloads`)
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
}
