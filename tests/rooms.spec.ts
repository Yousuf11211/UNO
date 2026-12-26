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
  if (powers) await page.getByRole('switch', { name: 'Secret PIN powers' }).click()
  else await page.getByRole('switch', { name: 'Private room' }).click()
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
async function unlock(p: Page, pin = secret()) {
  await click(p, 'Private controls')
  await p.getByLabel('Secret PIN').fill(pin)
  await click(p, 'Unlock')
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
  await expect(guest.getByText('Power panel')).toBeVisible()
  await guest.getByLabel('Search cards').fill('wild +4')
  await guest.locator('.picker button').first().click()
  await expect(guest.locator('.strip img')).toHaveCount(1)
  await click(guest, 'Close')
  await unlock(host)
  await expect(host.getByRole('alert')).toContainText('already claimed')
  await click(host, 'Close')
  await guest.reload()
  await click(guest, 'Private controls')
  await expect(guest.locator('.strip img')).toHaveCount(1)
  await click(guest, 'Close')
  await click(guest, 'Ready up')
  await click(host, 'Start Game')
  await expect(guest.locator('.hand img')).toHaveCount(7)
  await expect(guest.locator('.hand img').first()).toHaveAttribute('alt', 'black wild +4')
  await join(visitor, invite)
  await expect(visitor.getByRole('alert')).toContainText('already started')
  await click(guest, 'Private controls')
  await click(guest, 'replace')
  await guest.locator('.strip button').nth(1).click()
  const replacement = await guest.locator('.picker img').first().getAttribute('alt')
  await guest.locator('.picker button').first().click()
  await expect(guest.locator('.strip button').last().locator('img')).toHaveAttribute('alt', replacement!)
  await expect(guest.locator('.hand img')).toHaveCount(7)
  await click(guest, 'add')
  await guest.locator('.picker button').first().click()
  await expect(host.locator('.chip').last()).toContainText('8 cards')
  await click(guest, 'Next draw')
  await guest.getByLabel('Search cards').fill('red 5')
  await guest.locator('.picker button').first().click()
  await expect(guest.getByText('Next draw · red 5')).toBeVisible()
  await click(guest, 'Reveal hands')
  await expect(guest.locator('.private .strip').last().locator('img')).toHaveCount(7)
  await click(guest, 'Close')
  await click(host, 'Draw card')
  await click(guest, 'Draw card')
  await expect(guest.locator('.hand img').last()).toHaveAttribute('alt', 'red 5')
  await click(guest, 'Private controls')
  await click(guest, 'remove')
  for (let n = 9; n > 1; n--) {
    await guest.locator('.strip button').last().click()
    await expect(guest.locator('.strip button')).toHaveCount(n - 1)
  }
  await click(guest, 'Lock panel')
  await expect(guest.locator('dialog')).toHaveCount(0)
  await click(host, 'Draw card')
  await guest.locator('.hand button').first().click()
  await click(guest, 'blue')
  await expect(guest.getByText('You win!')).toBeVisible()
  await click(host, 'Rematch')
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
  await host.locator('.hand button').first().click()
  await click(host, 'green')
  await expect(guest.locator('.piles span').last()).toContainText('green')
  const active = guests.at(-1)!.top
  const draw = async (p: Page) => {
    await button(p, 'Draw card').click()
  }
  for (let i = 0; i < 97; i++) await draw(i % 2 ? host : guest)
  await expect(host.locator('.piles span').first()).toContainText('Draw (1)')
  await draw(host)
  await expect(guest.locator('.piles span').first()).toHaveText('Pass')
  await draw(guest)
  await expect(host.locator('.board p')).toContainText('passed')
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
  await click(host, 'Draw card')
  await expect(guest.locator('.turn')).toContainText('Your turn')
  await guest.goto('about:blank')
  await expect(host.locator('.chip').last()).toContainText('offline')
  await expect(host.locator('.turn')).toContainText('Your turn', { timeout: 10000 })
  await join(guest, invite)
  await expect(guest.locator('.hand button')).toHaveCount(8)
  await guest.close()
})
test('reject incorrect PINs and enforce durable attempt window', async ({ page }) => {
  await create(page)
  const wrong = String((Number(secret()) + 1) % 1000000).padStart(6, '0')
  await click(page, 'Private controls')
  for (let i = 0; i <= 5; i++) {
    await page.getByLabel('Secret PIN').fill(wrong)
    await click(page, 'Unlock')
    await expect(page.getByRole('alert')).toContainText(i === 5 ? 'Too many attempts' : 'Incorrect PIN')
  }
})
