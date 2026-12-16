/* global document, localStorage */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { env } from 'node:process'

const { chromium } = await import(env.EMPIRE_PLAYWRIGHT ?? 'playwright')
const browser = await chromium.launch({
  executablePath: env.CHROMIUM_PATH,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const url = env.EMPIRE_BROWSER_URL ?? 'http://127.0.0.1:4173/'
const epoch = 1_800_000_000_000
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' })

try {
  for (const [device, width, height] of [['small-mobile', 320, 640], ['mobile', 390, 844], ['desktop', 1440, 900]]) {
    const mobile = device !== 'desktop'
    const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' })
    try {
      const page = await context.newPage()
      await page.clock.setFixedTime(epoch)
      await page.goto(url)
      const canvas = page.locator('.map-surface canvas')
      await canvas.waitFor()
      await button(page, 'Zoom in').waitFor()
      const surface = page.locator('.map-surface')
      const map = page.locator('.map')
      const hud = page.getByRole('list', { name: 'Resource inventory' })
      assert.equal(await hud.getByRole('button').count(), 8)
      assert.equal(await hud.getByRole('button').evaluateAll(items => items.every(item => item.getBoundingClientRect().width >= 44)), true)
      const area = await surface.boundingBox()
      assert.ok(area.height > height * .72)
      assert.equal(area.width, width)
      assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), height)
      if (width >= 390) assert.equal(await hud.evaluate(el => el.scrollWidth <= el.clientWidth), true)

      await hud.getByRole('button', { name: 'Power, 0 electricity units stored' }).click()
      const power = page.getByRole('dialog', { name: 'Power', exact: true })
      await power.getByText('Ready generation per cycle', { exact: true }).waitFor()
      await power.getByText('NPC grid backup', { exact: true }).waitFor()
      await page.keyboard.press('Escape')
      await power.waitFor({ state: 'hidden' })

      const center = { x: Math.round(area.x + area.width / 2), y: Math.round(area.y + area.height / 2) }
      if (mobile) await page.touchscreen.tap(center.x, center.y)
      else await page.mouse.click(center.x, center.y)
      const construction = page.getByRole('dialog', { name: 'Build at Central Works', exact: true })
      await construction.getByText(/Projected margin/).first().waitFor()
      await button(construction, /Build Logging camp/).click()
      await button(page.getByRole('dialog', { name: 'Logging camp · Level 1' }), 'Confirm purchase').click()
      await page.getByText('Logging camp constructed.', { exact: true }).waitFor()
      await construction.waitFor({ state: 'hidden' })
      const dismiss = button(page, 'Dismiss notification')
      if (await dismiss.count()) await dismiss.click()

      if (env.EMPIRE_SCREENSHOTS && device !== 'small-mobile') {
        await page.screenshot({ path: `${env.EMPIRE_SCREENSHOTS}/after-${device}.jpg`, type: 'jpeg', quality: 86, animations: 'disabled' })
      }

      if (mobile) await page.touchscreen.tap(center.x, center.y)
      else await page.mouse.click(center.x, center.y)
      const manage = page.getByRole('dialog', { name: 'Logging camp · Level 1' })
      await manage.getByText('Next cycle in 90s').waitFor()
      await manage.getByText('Workforce and equipment', { exact: true }).click()
      await manage.getByLabel('Staffing').waitFor()
      await manage.getByLabel('Wage rate').waitFor()
      await button(manage, 'Equipment fully serviced').waitFor()
      if (env.EMPIRE_SCREENSHOTS && device === 'mobile') {
        await page.screenshot({ path: `${env.EMPIRE_SCREENSHOTS}/after-mobile-site.jpg`, type: 'jpeg', quality: 86, animations: 'disabled' })
      }
      await button(manage, 'Pause').click()
      await button(manage, 'Resume').click()
      await button(manage, 'Pause').waitFor()
      await page.keyboard.press('Escape')

      if (mobile) {
        const cdp = await context.newCDPSession(page)
        const spread = (distance, dx = 0) => [{ x: center.x - distance + dx, y: center.y }, { x: center.x + distance + dx, y: center.y }]
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: spread(24) })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: spread(39) })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await page.waitForFunction(() => Number(document.querySelector('.map').dataset.cameraZoom) > 1)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: center.x, y: center.y }] })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: center.x + 26, y: center.y + 19 }] })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } else {
        await button(page, 'Zoom in').click()
        await page.mouse.move(center.x, center.y)
        await page.mouse.down()
        await page.mouse.move(center.x + 38, center.y + 24, { steps: 5 })
        await page.mouse.up()
      }
      await page.waitForFunction(threshold => Number(document.querySelector('.map').dataset.cameraX) >= threshold, mobile ? 1 : 37.9)
      const camera = await map.evaluate(el => [el.dataset.cameraX, el.dataset.cameraY, el.dataset.cameraZoom])
      const originalCanvas = await canvas.elementHandle()
      for (const [name, heading] of [['Finances', 'Finances'], ['Market', 'Market'], ['Journal', 'The Syndicate Journal'], ['Contracts', 'Contracts'], ['More', 'More']]) {
        const nav = page.getByRole('navigation', { name: 'Game sections' })
        await button(nav, name).click()
        await page.getByRole('heading', { name: heading, exact: true, level: 1 }).waitFor()
        assert.equal(await button(nav, name).getAttribute('aria-current'), 'page')
        assert.equal(await surface.isVisible(), false)
        assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), height)
      }
      await button(page, 'Empire').click()
      await surface.waitFor()
      assert.equal(await canvas.evaluate((current, original) => current === original, originalCanvas), true)
      assert.deepEqual(await map.evaluate(el => [el.dataset.cameraX, el.dataset.cameraY, el.dataset.cameraZoom]), camera)

      await page.clock.setFixedTime(epoch + 91_000)
      await hud.getByRole('button', { name: 'Logs, 6 logs available' }).waitFor()
      const save = await page.evaluate(() => JSON.parse(localStorage.getItem('empire-syndicate.save')))
      assert.equal(save.empire.inventory.logs, 6)
      await hud.getByRole('button', { name: 'Logs, 6 logs available' }).click()
      await page.getByRole('dialog', { name: 'Logs', exact: true }).getByText('6 logs', { exact: true }).waitFor()
      await page.keyboard.press('Escape')
      await button(page, 'Plots').click()
      await button(page.getByRole('dialog', { name: 'Your plots' }), /Central Works Logging camp/).click()
      await button(manage, /Upgrade ·/).click()
      const upgraded = page.getByRole('dialog', { name: 'Logging camp · Level 2' })
      await button(upgraded, 'Confirm purchase').click()
      await button(upgraded, 'Demolish').click()
      await button(upgraded, 'Confirm demolition').click()
      await page.getByRole('dialog', { name: 'Build at Central Works' }).waitFor()
      log(`${device} ${width}×${height}: HUD accuracy, contextual build/management, gesture controls and retained camera verified`)
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
}
