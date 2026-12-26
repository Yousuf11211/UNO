import { chromium } from 'playwright'
const b = await chromium.launch()
try {
  const page = await b.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://127.0.0.1:8787/')
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(600)
    await page.screenshot({ path: '/tmp/menu' + width + '.png', fullPage: true })
  }
} finally {
  await b.close()
}
