import { unstable_dev } from 'wrangler'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { connect } from 'node:tls'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
const base = 'https://127.0.0.1:8792'
const persistTo = '.wrangler/restart-' + Date.now()
const start = () =>
  unstable_dev('worker/index.ts', {
    config: 'wrangler.jsonc',
    local: true,
    localProtocol: 'https',
    ip: '127.0.0.1',
    port: 8792,
    inspectorPort: 9283,
    persist: true,
    persistTo,
    logLevel: 'error',
    experimental: { disableDevRegistry: true, watch: false, disableExperimentalWarning: true },
  })
// Trust only this local Wrangler instance's self-signed certificate in the test browser.
async function testBrowser() {
  const socket = connect({ host: '127.0.0.1', port: 8792, rejectUnauthorized: false })
  await once(socket, 'secureConnect')
  const spki = socket.getPeerX509Certificate().publicKey.export({ type: 'spki', format: 'der' })
  socket.end()
  const key = createHash('sha256').update(spki).digest('base64')
  return chromium.launch({ args: ['--ignore-certificate-errors-spki-list=' + key] })
}
let browser
const errors = []
const sockets = []
let server
try {
  server = await start()
  browser = await testBrowser()
  const pages = await Promise.all(
    [0, 1].map(async () => {
      const page = await browser.newPage({ reducedMotion: 'reduce' })
      page.setDefaultTimeout(20000)
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('websocket', (s) => sockets.push(s.url()))
      return page
    }),
  )
  const [host, guest] = pages
  const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
  const hand = (page) => page.locator('.handCard').evaluateAll((cs) => cs.map((c) => c.dataset.card))
  await host.goto(base)
  await host.getByPlaceholder('Enter your nickname').fill('Host')
  await click(host, 'Create Game')
  await host.getByLabel('Turn timer').selectOption('0')
  await host.getByText('House rules').click()
  await host.getByRole('switch', { name: /Auto-draw/ }).click()
  await click(host, 'Create Room')
  const invite = await host.getByLabel('Invitation link', { exact: true }).inputValue()
  assert(invite.startsWith(base + '/?join='))
  await guest.goto(invite)
  await guest.locator('dialog').getByPlaceholder('Enter your nickname').fill('Guest')
  await guest.locator('dialog').getByRole('button', { name: 'Join Game' }).click()
  await click(guest, 'Ready up')
  await click(host, 'Start Game')
  await Promise.all(pages.map((p) => p.locator('[data-phase=playing]').waitFor()))
  assert((await host.context().cookies()).find((c) => c.name === 'seat').secure)
  console.log('HTTPS room, Secure cookie, invitation, WSS and reduced-motion reveal passed')
  await click(host, 'Draw card')
  await guest.waitForFunction(() => document.querySelector('.drawStack:enabled'))
  const hands = await Promise.all(pages.map(hand)),
    urls = pages.map((p) => p.url())
  assert.deepEqual(
    hands.map((h) => h.length),
    [8, 7],
  )
  await Promise.all(pages.map((p) => p.goto('about:blank')))
  await server.stop()
  server = undefined
  server = await start()
  await Promise.all(pages.map((p, i) => p.goto(urls[i])))
  await Promise.all(pages.map((p) => p.locator('[data-phase=playing]').waitFor()))
  await Promise.all(pages.map((p) => p.locator('.handCard').first().waitFor()))
  assert.deepEqual(await Promise.all(pages.map(hand)), hands)
  assert(sockets.length >= 4)
  assert(sockets.every((url) => url === 'wss://127.0.0.1:8792/api/room/' + invite.slice(-6)))
  assert.deepEqual(errors, [])
  await click(guest, 'Draw card')
  await host.waitForFunction(() => document.querySelector('.drawStack:enabled'))
  assert.equal((await hand(guest)).length, 8)
  console.log('Persistent SQLite hands, seats, turn and post-restart draw passed')
} finally {
  await browser?.close()
  await server?.stop()
}
