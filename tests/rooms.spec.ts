import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type { View } from '../src/game'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const click = (page: Page, name: string) => button(page, name).click()
function secret() {
  const pin = readFileSync('.dev.vars', 'utf8').match(/^CHEAT_PIN=["']?(\d{6})["']?\s*$/m)?.[1]
  if (!pin) throw Error('Set a six-digit CHEAT_PIN in .dev.vars for local integration tests')
  return pin
}
async function create(page: Page, powers = true) {
  await page.goto('/')
  await page.getByPlaceholder('Enter your nickname').fill('Harper')
  await click(page, 'Create Game')
  if (!powers) await page.getByRole('switch', { name: 'Private room' }).click()
  await page.getByLabel('Turn timer').selectOption('0')
  await page.getByLabel('Max players').selectOption('2')
  await click(page, 'Create Room')
  await expect(page.locator('.lobby')).toBeVisible()
  return await page.getByLabel('Invitation link', { exact: true }).inputValue()
}
async function join(page: Page, invite: string) {
  await page.goto(invite)
  await expect(page.getByPlaceholder('000000')).toHaveValue(invite.slice(-6))
  await page.getByRole('dialog').getByPlaceholder('Enter your nickname').fill('River')
  await page.getByRole('dialog').getByRole('button', { name: 'Join Game' }).click()
}
async function gesture(p: Page) {
  await p.locator('.lobby,.arena').first().waitFor()
  const logo = button(p, 'UNO emblem')
  for (let i = 0; i < 5; i++) await logo.click()
}
async function reveal(page: Page) {
  await expect(page.locator('.arena')).toHaveAttribute('data-phase', 'playing', { timeout: 19000 })
}
async function drop(page: Page) {
  const card = page.locator('.handCard').first()
  await card.dragTo(page.locator('.discard'), { steps: 12 })
}
async function unlock(p: Page, pin = secret()) {
  await gesture(p)
  await p.locator('input[name=pin]').fill(pin)
  await click(p, 'Continue')
}
function observe(page: Page) {
  const states: View[] = []
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      if (payload === 'pong') return
      const { state } = JSON.parse(payload.toString())
      if (state) states.push(state)
    }),
  )
  return states
}
test('private room, PIN ownership, reconnect, power actions, win and rematch', async ({
  page: host,
  browser,
}) => {
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const visitor = await browser.newPage()
  const received = observe(host)
  const privateStates = observe(guest)
  const invite = await create(host)
  await join(guest, invite)
  await expect(guest.locator('.lobby')).toBeVisible()
  await expect(button(host, 'Start Game')).toBeDisabled()
  await join(visitor, invite)
  await expect(visitor.getByRole('alert')).toContainText('Room is full')
  await unlock(guest)
  await expect(guest.getByRole('heading', { name: 'Private Controls' })).toBeVisible()
  await guest.locator('.picker button').first().click()
  await expect(guest.locator('.strip img')).toHaveCount(1)
  await click(guest, 'Reset')
  await expect(guest.locator('.strip img')).toHaveCount(0)
  await guest.getByLabel('Search cards').fill('wild +4')
  await guest.locator('.picker button').first().click()
  await expect(guest.locator('.strip img')).toHaveCount(1)
  await click(guest, 'Close')
  await unlock(host)
  await expect(host.getByRole('alert')).toContainText('Access unavailable')
  await click(host, 'Close')
  await guest.reload()
  await gesture(guest)
  await expect(guest.locator('.strip img')).toHaveCount(1)
  await click(guest, 'Close')
  await click(guest, 'Ready up')
  await click(host, 'Start Game')
  await reveal(host)
  await expect(guest.locator('.hand img')).toHaveCount(7)
  await expect(guest.locator('.hand img').first()).toHaveAttribute('alt', 'black wild +4')

  await join(visitor, invite)
  await expect(visitor.getByRole('alert')).toContainText('already started')
  await gesture(guest)
  await click(guest, 'replace')
  await guest.locator('.strip button').nth(1).click()
  const replacement = await guest.locator('.picker img').first().getAttribute('alt')
  await guest.locator('.picker button').first().click()
  await expect(guest.locator('.strip button').nth(1).locator('img')).toHaveAttribute('alt', replacement!)
  await expect(guest.locator('.hand img')).toHaveCount(7)
  await click(guest, 'add')
  await guest.locator('.picker button').first().click()
  await expect(host.locator('.opponents .seat').last()).toContainText('8 cards')
  await click(guest, 'Next draw')
  const next = await guest.locator('.picker img').first().getAttribute('alt')
  await guest.getByLabel('Search cards').fill(next!)
  await guest.locator('.picker button').first().click()
  await expect(guest.getByText('Next draw · ' + next)).toBeVisible()
  await click(guest, 'Reveal hands')
  await expect(guest.locator('.private .strip').last().locator('img')).toHaveCount(7)
  await click(guest, 'Close')
  await click(host, 'Draw card')
  await click(guest, 'Draw card')
  await expect(guest.locator('.hand img').last()).toHaveAttribute('alt', next!)
  await gesture(guest)
  await click(guest, 'remove')
  for (let n = 9; n > 1; n--) {
    await guest.locator('.strip button').last().click()
    await expect(guest.locator('.strip button')).toHaveCount(n - 1)
  }
  await click(guest, 'Lock panel')
  await expect(guest.locator('dialog')).toHaveCount(0)
  await click(host, 'Draw card')
  await drop(guest)
  await click(guest, 'blue')
  await expect(guest.getByText('YOU WIN!')).toBeVisible()
  await click(guest, 'Dismiss celebration')
  await click(host, 'Return to Lobby')
  await expect(guest.locator('.lobby')).toBeVisible()
  expect(privateStates.some((s) => s.panel?.others.some((p) => p.hand.length))).toBeTruthy()
  expect(received.length).toBeGreaterThan(10)
  for (const state of received) {
    expect(state).not.toHaveProperty('panel')
    expect(state).not.toHaveProperty('access')
    for (const s of state.seats) expect(s).not.toHaveProperty('hand')
  }
  await guest.close()
  await visitor.close()
})
test('public listing, join with code, settings, kick and leave', async ({ page, browser }) => {
  const invite = await create(page, false)
  const guest = await browser.newPage()
  await guest.goto('/')
  await guest.getByPlaceholder('Enter your nickname').fill('Sam')
  await click(guest, 'Join Game')
  await expect(guest.locator('.listing').first()).toBeVisible()
  await guest.getByPlaceholder('000000').fill(invite.slice(-6))
  await guest.getByRole('dialog').getByRole('button', { name: 'Join Game' }).click()
  await expect(guest.locator('.lobby')).toBeVisible()
  await expect(button(guest, 'Private controls')).toHaveCount(0)
  await click(page, 'Room settings')
  await page.getByLabel('Room name').fill('New rules')
  await click(page, 'Save changes')
  await expect(guest.getByText('New rules')).toBeVisible()
  await click(page, 'Remove Sam')
  await expect(guest.getByRole('alert')).toContainText('Removed')
  await click(page, 'Leave room')
  await page.getByRole('dialog').getByRole('button', { name: 'Leave room' }).click()
  await expect(page.locator('.menu')).toBeVisible()
  await guest.close()
})
test('server recycles, preserves active discard and passes on real empty draws', async ({
  page: host,
  browser,
}) => {
  const guest = await browser.newPage()
  test.setTimeout(90000)
  const hosts = observe(host),
    guests = observe(guest)
  await join(guest, await create(host))
  await unlock(host)
  await host.getByLabel('Search cards').fill('black wild')
  await host.locator('.picker').getByRole('button', { name: 'black wild', exact: true }).click()
  await expect(host.locator('.strip img')).toHaveCount(1)
  await click(host, 'Close')
  await click(guest, 'Ready up')
  await click(host, 'Start Game')
  await reveal(host)

  await drop(host)
  await click(host, 'green')
  await expect(guest.locator('.piles span').last()).toContainText('green')
  await expect(guest.locator('.discard img')).toHaveAttribute('alt', 'black wild')
  const active = guests.at(-1)!.top
  const anchor = await guest.locator('.discard').boundingBox()
  const draw = async (p: Page) => {
    await p.waitForFunction(() => document.querySelector('.drawStack:enabled'))
    await button(p, 'Draw card').click()
  }
  for (let i = 0; i < 97; i++) await draw(i % 2 ? host : guest)
  await expect(host.locator('.piles span').first()).toContainText('Draw (1)')
  await expect(host.locator('.underCard')).toHaveCount(0)
  expect(hosts.at(-1)!.recycled).toBe(1)
  for (const player of [host, guest]) {
    await expect(player.locator('.drawStack img')).toHaveCount(1)
    await expect(player.locator('.drawStack span')).toHaveCount(1)
  }
  expect(await guest.locator('.discard').boundingBox()).toEqual(anchor)
  await expect(guest.locator('.discard .topCard img')).toHaveAttribute('alt', 'black wild')
  await draw(host)
  await expect(guest.locator('.piles span').first()).toHaveText('Pass')
  await draw(guest)
  await expect(host.locator('.eventLine')).toContainText('passed')
  const a = hosts.at(-1)!,
    b = guests.at(-1)!
  expect(a.top).toEqual(active)
  expect(a.color).toBe('green')
  expect(a.turn).toBe(a.me)
  const cards = [...a.hand, ...b.hand, a.top]
  expect(cards).toHaveLength(112)
  expect(new Set(cards.map((card) => card.id)).size).toBe(112)
  await guest.close()
})
test('auto-draw for disconnected player and recover existing seat', async ({ page: host, browser }) => {
  const guest = await browser.newPage()
  const invite = await create(host, false)
  await join(guest, invite)
  await click(guest, 'Ready up')
  await click(host, 'Start Game')
  await reveal(host)
  await click(host, 'Draw card')
  await expect(guest.locator('.turn')).toContainText('YOUR TURN')
  await guest.goto('about:blank')
  await expect(host.locator('.opponents .seat').last()).toContainText('offline')
  await expect(host.locator('.turn')).toContainText('YOUR TURN', { timeout: 10000 })
  await join(guest, invite)
  await expect(guest.locator('.hand button')).toHaveCount(8)
  await guest.close()
})
test('reject incorrect PINs and enforce durable attempt window', async ({ page }) => {
  await create(page)
  const wrong = String((Number(secret()) + 1) % 1000000).padStart(6, '0')
  const mark = button(page, 'UNO emblem')
  for (let i = 0; i < 4; i++) await mark.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.waitForTimeout(4050)
  await mark.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  for (let i = 0; i < 4; i++) await mark.press('Enter')
  for (let i = 0; i <= 5; i++) {
    await page.locator('input[name=pin]').fill(wrong)
    await click(page, 'Continue')
    await expect(page.getByRole('alert')).toContainText(
      i === 5 ? 'Too many attempts' : 'Invalid access code',
    )
  }
})

test('production shell, cache policies, invitation route and room options', async ({
  page,
  request,
}) => {
  const response = await page.goto('/?join=123456')
  expect(response?.status()).toBe(200)
  await expect(page).toHaveTitle(/UNO/)
  await expect(page.getByPlaceholder('000000')).toHaveValue('123456')
  const script = await page.locator('script[type=module]').getAttribute('src')
  for (const [url, pattern] of [
    [script!, /immutable/],
    ['/cards/red_7.png', /max-age=604800/],
    ['/back.svg', /no-cache/],
    ['/uno.svg', /no-cache/],
    ['/api/public', /no-store/],
  ] as const) {
    const result = await request.get(url)
    expect(result.status()).toBe(200)
    expect(result.headers()['cache-control']).toMatch(pattern)
  }
  expect(await (await request.get('/api/health')).json()).toEqual({ ok: true })
  await click(page, 'Close')
  await page.getByPlaceholder('Enter your nickname').fill('Harper')
  await click(page, 'Create Game')
  await page.getByText('House rules').click()
  const stack = page.getByRole('switch', { name: 'Stack draw penalties' })
  const finalStack = page.getByRole('switch', { name: /Allow stacking on a final/ })
  await expect(stack).toBeChecked()
  await expect(finalStack).toBeChecked()
  await expect(page.getByRole('switch', { name: 'Mix +2 and +4 when stacking' })).not.toBeChecked()
  await expect(page.getByRole('switch', { name: /3 seconds to call UNO/ })).toBeChecked()
  await expect(page.getByRole('switch', { name: /chat bubbles/ })).toBeChecked()
  await stack.click()
  await expect(finalStack).toHaveCount(0)
  await stack.click()
  await finalStack.click()
  await page.getByRole('switch', { name: /3 seconds to call UNO/ }).click()
  await page.getByRole('switch', { name: /chat bubbles/ }).click()
  await click(page, 'Create Room')
  await expect(page.locator('.tags')).toContainText('Same-symbol stacking')
  await expect(page.locator('.tags')).not.toContainText('Final-card stacking')
  await expect(page.locator('.tags')).not.toContainText('UNO protection')
  await click(page, 'Room chat')
  await click(page, 'GG!')
  await expect(page.getByRole('log')).toContainText('GG!')
  await expect(page.locator('.chatCloud')).toHaveCount(0)
  await click(page, 'Close chat')
  const link = await page.getByLabel('Invitation link', { exact: true }).inputValue()
  expect(link).toBe(new URL(page.url()).origin + '/?join=' + page.url().slice(-6))
  const seat = (await page.context().cookies()).find((c) => c.name === 'seat')!
  expect(seat.httpOnly).toBe(true)
  expect(seat.sameSite).toBe('Strict')
  expect(seat.path).toBe('/api/room/' + link.slice(-6))
})

test('room chat keeps history by seat and leaves turns and cards alone', async ({
  page: host,
  browser,
}) => {
  const guest = await browser.newPage({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
  })
  const states = observe(host)
  const log = (p: Page) => p.getByRole('log', { name: 'Messages' })
  const input = (p: Page) => p.getByRole('textbox', { name: 'Chat message' })
  try {
    const invite = await create(host, false)
    await click(host, 'Room chat')
    await input(host).fill('Before River joined')
    await input(host).press('Enter')
    await expect(log(host)).toContainText('Before River joined')
    await join(guest, invite)
    await button(guest, 'Room chat').tap()
    await expect(button(guest, 'GG!')).toBeEnabled()
    await expect(log(guest)).not.toContainText('Before River joined')
    await input(guest).fill('   ')
    await expect(button(guest, 'Send message')).toBeDisabled()
    await input(guest).fill('  <b>Ready?</b> 🎲  ')
    await button(guest, 'Send message').tap()
    await expect(log(host)).toContainText('River')
    await expect(log(host).locator('p').last()).toHaveText('<b>Ready?</b> 🎲')
    await expect(
      host
        .locator('.person')
        .filter({ has: host.getByText('River', { exact: true }) })
        .locator('.chatCloud'),
    ).toHaveText('<b>Ready?</b> 🎲')
    await guest.reload()
    await click(guest, 'Room chat')
    await expect(log(guest).locator('p')).toHaveText(['<b>Ready?</b> 🎲'])
    await expect(guest.locator('.chatCloud')).toHaveCount(0)
    await click(guest, 'Close chat')
    await click(host, 'Nice play!')
    await expect(button(guest, 'Room chat')).toHaveText('1')
    await click(host, 'Close chat')
    await click(guest, 'Ready up')
    await click(host, 'Start Game')
    await reveal(host)
    const before = states.at(-1)!
    await click(guest, 'Room chat')
    await expect(button(guest, 'Room chat')).toHaveText('')
    await expect(log(guest)).toContainText('Nice play!')
    await click(guest, 'GG!')
    await expect(host.locator('.opponents .chatCloud')).toHaveText('GG!')
    await expect(button(host, 'Room chat')).toHaveText('1')
    await click(host, 'Room chat')
    await expect(log(host)).toContainText('GG!')
    await click(host, 'More quick replies')
    await click(host, 'I’ve got a +2!')
    await expect(guest.locator('.opponents .chatCloud')).toHaveText('I’ve got a +2!')
    await click(host, 'You’re cooked!')
    await expect(guest.locator('.opponents .chatCloud')).toHaveText('You’re cooked!')
    await expect(guest.locator('.local .chatCloud')).toHaveText('GG!')
    await expect(host.getByText('Your turn', { exact: true })).toBeVisible()
    expect(states.at(-1)).toEqual(before)
    await host.keyboard.press('Escape')
    await click(host, 'Draw card')
    await expect(guest.getByText('Your turn', { exact: true })).toBeVisible()
    await expect(host.locator('.handCard')).toHaveCount(before.hand.length + 1)
    await expect(guest.locator('.chatCloud')).toHaveCount(0, { timeout: 6000 })
    expect(states.at(-1)!.hand).toHaveLength(before.hand.length + 1)
    expect(states.at(-1)!.revision).toBe(before.revision + 1)
  } finally {
    await guest.close()
  }
})
