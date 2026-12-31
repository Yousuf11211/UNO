import { test, expect, type Page, type Browser } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { defaults, type View, type Action } from '../src/game'

declare global {
  interface Window {
    match: View
    wire: WebSocket
    rejection: string
    historyOfDeals: View[]
  }
}
const pin = () => readFileSync('.dev.vars', 'utf8').match(/^CHEAT_PIN=["']?(\d{6})/m)![1]
const get = (p: Page) => p.evaluate(() => window.match)
const send = (p: Page, action: Action) =>
  p.evaluate((a) => {
    window.rejection = ''
    window.wire.send(
      JSON.stringify({ revision: window.match.revision, round: window.match.round, ...a }),
    )
  }, action)
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function room(browser: Browser, count: number, time: number, mixed = false) {
  const pages = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const p = await browser.newPage(
        i === 0
          ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
          : { viewport: { width: 1366, height: 768 } },
      )
      await p.addInitScript(() => {
        window.historyOfDeals = []
        window.WebSocket = class extends WebSocket {
          constructor(url: string | URL, proto?: string | string[]) {
            super(url, proto)
            window.wire = this
            this.addEventListener('message', (e) => {
              if (e.data === 'pong') return
              const { state, error } = JSON.parse(e.data)
              if (error) window.rejection = error
              if (state) {
                window.match = state
                if (state.phase === 'preparing') window.historyOfDeals.push(state)
              }
            })
          }
        }
      })
      await p.goto('/')
      return p
    }),
  )
  const seat = async (p: Page, i: number, code?: string) => {
    const result = await p.evaluate(
      async ({ i, code, rules }) => {
        const r = await fetch(code ? '/api/room/' + code : '/api/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rules,
            avatar: i,
            name: ['Sunny', 'River', 'Blaze', 'Nova', 'Lucky', 'Mango', 'Cloud', 'Kai'][i],
          }),
        })
        return r.json()
      },
      { i, code, rules: { ...defaults, time, max: count, mixed } },
    )
    await p.goto('/?room=' + result.code)
    await expect(p.locator('.lobby')).toBeVisible()
    if (i) await button(p, 'Ready up').click()
    return result.code as string
  }
  const code = await seat(pages[0], 0)
  await Promise.all(pages.slice(1).map((p, i) => seat(p, i + 1, code)))
  await expect(button(pages[0], 'Start Game')).toBeEnabled()
  return pages
}
async function start(p: Page) {
  await button(p, 'Start Game').click()
  await expect(p.locator('.arena')).toHaveAttribute('data-phase', 'dealing')
  await expect(p.locator('.arena')).toHaveAttribute('data-phase', 'preparing', { timeout: 18000 })
}
async function reveal(p: Page) {
  await expect(p.locator('.arena')).toHaveAttribute('data-phase', 'playing', { timeout: 18000 })
}
async function readyBoard(p: Page) {
  await p.waitForTimeout(450)
  const issues = await p.evaluate(() => {
    const box = (el: Element) => el.getBoundingClientRect()
    const rects = [
      ...document.querySelectorAll('.seat .identity,.discard,.drawStack,.turn,.readyIn'),
    ].map((el) => ({ el: el.className, box: box(el) }))
    const errors: string[] = []
    for (let i = 0; i < rects.length; i++) {
      const a = rects[i].box
      if (a.left < 0 || a.top < 0 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1)
        errors.push('offscreen ' + rects[i].el)
      for (let j = i + 1; j < rects.length; j++) {
        const b = rects[j].box
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
          errors.push(rects[i].el + ' overlaps ' + rects[j].el)
      }
    }
    if (
      document.documentElement.scrollWidth > innerWidth ||
      document.documentElement.scrollHeight > innerHeight + 1
    )
      errors.push('page overflow')
    return errors
  })
  expect(issues).toEqual([])
}
async function tapFive(p: Page) {
  for (let i = 0; i < 5; i++) await button(p, 'UNO emblem').tap()
  await p.locator('input[name=pin]').fill(pin())
  await button(p, 'Continue').click()
  await expect(p.locator('.private')).toBeVisible()
}
async function travel(p: Page, kind: 'drop' | 'cancel' | 'outside' | 'hold') {
  const node = p.locator('.handCard').first()
  const from = (await node.boundingBox())!,
    to = (await p.locator('.discard').boundingBox())!
  const cdp = await p.context().newCDPSession(p)
  const x = from.x + from.width * 0.45,
    y = from.y + 20
  const tx = kind === 'outside' ? 22 : to.x + to.width / 2,
    ty = to.y + to.height / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= 6; i++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + ((tx - x) * i) / 6, y: y + ((ty - y) * i) / 6 }],
    })
  if (kind === 'hold') await expect(p.locator('.movingCard')).toHaveCount(1)
  else
    await cdp.send('Input.dispatchTouchEvent', {
      type: kind === 'cancel' ? 'touchCancel' : 'touchEnd',
      touchPoints: [],
    })
  return cdp
}
for (const n of [4, 6, 8])
  test(n + ' seats, synchronized preparation, responsive table', async ({ browser }) => {
    test.setTimeout(100000)
    const players = await room(browser, n, n === 4 ? 15 : 30)
    const [p, q] = players
    try {
      await expect(p.locator('body')).not.toContainText(/powers|PIN|cheat|private controls/i)
      await send(q, { type: 'open' })
      await q.waitForFunction(() => window.rejection === 'Access denied')
      if (n === 4) {
        await tapFive(p)
        await button(p, 'Close').click()
      }
      await start(p)
      await Promise.all(
        players.map(async (page) => {
          await expect(page.locator('.opponents .seat')).toHaveCount(n - 1)
          await expect(page.locator('.handCard img[src="/back.svg?v=uno-red"]')).toHaveCount(7)
          expect((await get(page)).hand).toEqual([])
        }),
      )
      if (n === 4) {
        for (let i = 0; i < 5; i++) await button(p, 'UNO emblem').tap()
        await p.locator('.picker').getByRole('button', { name: 'black wild', exact: true }).click()
        await expect(p.locator('.private .strip img').first()).toHaveAttribute('alt', 'black wild')
        await button(p, 'Close').click()
        await send(q, { type: 'draw' })
        await q.waitForFunction(() => !!window.rejection)
      }
      await Promise.all(players.map(reveal))
      const states = await Promise.all(players.map(get))
      expect(new Set(states.map((s) => s.deadline)).size).toBe(1)
      for (const s of states) {
        expect(s.hand.length).toBe(7)
        expect(s.rules).not.toHaveProperty('powers')
        expect(s).not.toHaveProperty('panel')
      }
      await expect(p.locator('.clock')).toHaveCount(1)
      if (n === 4) {
        const end = (await get(p)).deadline
        await p.reload()
        await reveal(p)
        expect((await get(p)).deadline).toEqual(end)
        await p.locator('.handCard').first().tap()
        await expect(p.locator('.handCard').first()).toHaveAttribute('aria-pressed', 'true')
        await travel(p, 'cancel')
        await travel(p, 'outside')
        expect((await get(p)).hand.length).toBe(7)
        await q.locator('.handCard').first().dragTo(q.locator('.discard'), { steps: 6 })
        expect((await get(q)).hand.length).toBe(7)
        const cdp = await travel(p, 'hold')
        await p.waitForFunction(() => window.match.turn !== window.match.me, null, { timeout: 18000 })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await expect(p.locator('.movingCard')).toHaveCount(0)
        expect((await get(p)).hand).toHaveLength(7)
        await send(p, { type: 'draw', revision: states[0].revision })
        await p.waitForFunction(() => !!window.rejection)
        expect((await get(p)).hand).toHaveLength(7)
      }
      const sizes = [
        [390, 844],
        [844, 390],
        [768, 1024],
        [1366, 768],
        [1920, 1080],
        [320, 568],
        [667, 375],
        [1024, 768],
      ]
      await Promise.all(
        players.map(async (page, i) => {
          const [width, height] = sizes[i]
          await page.setViewportSize({ width, height })
          await readyBoard(page)
          if (n === 8) await page.screenshot({ path: test.info().outputPath('table-' + width + '.png') })
        }),
      )
    } finally {
      await Promise.all(players.map((p) => p.close()))
    }
  })
test('large hands, touch drops, invalid drags, sorting, keyboard and stacked debt', async ({
  browser,
}) => {
  test.setTimeout(100000)
  const players = await room(browser, 2, 0)
  const [p, q] = players
  try {
    p.setDefaultTimeout(6000)
    q.setDefaultTimeout(6000)
    await tapFive(p)
    await p.locator('.picker').getByRole('button', { name: 'black wild +4', exact: true }).click()
    await expect(p.locator('.strip img')).toHaveCount(1)
    await button(p, 'Close').click()
    await start(p)
    await reveal(p)
    await expect(p.locator('.clock')).toHaveCount(0)
    // Use the authenticated socket for high card counts, one confirmed transfer at a time.
    await send(p, { type: 'open' })
    await p.waitForFunction(() => window.match.panel)
    async function count(n: number) {
      await p.evaluate(async (n) => {
        while (window.match.hand.length !== n) {
          const { panel, hand } = window.match
          const adding = n > hand.length
          const next = adding ? panel!.available.find((c) => c.face !== 'wild_draw_4')! : hand.at(-1)!
          const change = new Promise<void>((resolve) => {
            const receive = () => {
              if (window.match.hand.length === hand.length) return
              window.wire.removeEventListener('message', receive)
              resolve()
            }
            window.wire.addEventListener('message', receive)
          })
          window.wire.send(JSON.stringify({ type: adding ? 'add' : 'remove', card: next.id }))
          await Promise.all([change, new Promise((resolve) => setTimeout(resolve, 75))])
        }
      }, n)
    }
    for (const n of [1, 7, 15, 20, 30, 52]) {
      await count(n)
      await readyBoard(p)
      const slots = await p.locator('.handCard').evaluateAll((list) =>
        list.map((b) => {
          const r = b.getBoundingClientRect()
          return {
            w: r.width,
            y: r.top,
            hit: document.elementFromPoint(r.left + 10, r.top + 12)?.closest('button') === b,
          }
        }),
      )
      expect(slots.every((s) => s.hit && s.w >= 25)).toBe(true)
      if (n >= 20) expect(new Set(slots.map((s) => s.y)).size).toBeGreaterThan(1)
    }
    await p.screenshot({ path: test.info().outputPath('hand52.png') })
    const ids = (await get(p)).hand.map((c) => c.id)
    await button(p, 'Expand hand').tap()
    await expect(p.locator('.handCard')).toHaveCount(52)
    await readyBoard(p)
    await p.getByLabel('Sort hand').selectOption('Color')
    expect((await get(p)).hand.map((c) => c.id)).toEqual(ids)
    await p.getByLabel('Sort hand').selectOption('Dealt')
    await p.locator('.handCard').last().scrollIntoViewIfNeeded()
    await expect(p.locator('.handCard').last()).toBeInViewport()
    await p.locator('.handCard').first().scrollIntoViewIfNeeded()
    await readyBoard(p)
    const invalid = p.locator('.handCard.unplayable').first()
    await invalid.dragTo(p.locator('.discard'), { steps: 9 })
    expect((await get(p)).hand).toHaveLength(52)
    await p.locator('.handCard').first().scrollIntoViewIfNeeded()
    await expect(p.locator('.handCard').first()).toHaveAttribute('aria-label', 'black wild +4')
    await travel(p, 'drop')
    await expect(p.locator('.swatches')).toBeVisible()
    await button(p, 'blue').tap()
    await expect(p.locator('.swatches')).toHaveCount(0)

    await expect(q.locator('.debt')).toHaveText('DRAW 4')
    const guest = await get(q)
    if (guest.legal.length) {
      const card = q.locator('.handCard.legal').first()
      await card.press('Enter')
      await card.press('p')
      if (guest.hand.find((c) => c.id === guest.legal[0])!.face === 'wild_draw_4')
        await button(q, 'red').click()
      await expect(p.locator('.debt')).toHaveText(/DRAW (6|8)/)
      for (let i = (await get(p)).debt; i > 0; i--) await button(p, 'DRAW ' + i).tap()
      await button(q, 'Draw card').click()
    } else for (let i = 4; i > 0; i--) await button(q, 'DRAW ' + i).click()
    await button(p, 'Collapse hand').tap()
    await expect(p.locator('.hand.gridView')).toHaveCount(0)
    await expect(p.locator('.turn')).toHaveText('YOUR TURN')
    const wild = (await get(p)).panel!.available.find(
      (c) => c.face === 'wild' || c.face === 'wild_draw_4',
    )!
    if (wild) await send(p, { type: 'replace', card: wild.id, target: (await get(p)).hand[0].id })
    if (wild) await p.waitForFunction((id) => window.match.hand[0].id === id, wild.id)
    await readyBoard(p)
    await p.locator('.handCard').first().press('Enter')
    await expect(p.locator('.handCard').first()).toHaveAttribute('aria-pressed', 'true')
    await p.locator('.handCard').first().press('p')
    await button(p, 'green').click()
    await expect(q.locator('.activeColor')).toHaveText('green')
  } finally {
    await Promise.all(players.map((p) => p.close()))
  }
})
test('a confirmed win, Play Again and late requests leave both seats synchronized', async ({
  browser,
}) => {
  const pages = await room(browser, 2, 30)
  const [host, guest] = pages
  try {
    await tapFive(host)
    await host.locator('.picker').getByRole('button', { name: 'black wild', exact: true }).click()
    await expect(host.locator('.strip img')).toHaveCount(1)
    await button(host, 'Close').click()
    await start(host)
    const preparation = await get(host)
    await reveal(host)
    const first = await get(host)
    await send(host, { type: 'prepare', target: first.hand[0].id, revision: preparation.revision })
    await host.waitForFunction(() => !!window.rejection)
    expect((await get(host)).hand).toEqual(first.hand)
    for (let i = 0; i < 5; i++) await button(host, 'UNO emblem').tap()
    await expect(host.locator('.private')).toBeVisible()
    await readyBoard(host)
    const target = await host.locator('.discard').boundingBox()
    const panel = await host.locator('dialog').boundingBox()
    expect(panel!.y + panel!.height).toBeLessThan(target!.y)
    await button(host, 'Close').click()
    for (let i = 6; i > 0; i--) await send(host, { type: 'remove', card: first.hand[i].id })
    await expect(host.locator('.handCard')).toHaveCount(1)
    await readyBoard(host)
    await travel(host, 'drop')
    await button(host, 'red').tap()
    await expect(guest.getByText('Sunny Wins!')).toBeVisible()
    await expect(host.locator('.standings>div')).toHaveCount(2)
    await button(guest, 'Play Again').click()
    await expect(button(guest, 'Waiting for host')).toBeVisible()
    await button(host, 'Play Again').click()
    await expect(guest.locator('.arena')).toHaveAttribute('data-round', '2')
    await expect(host.locator('.handCard img[src="/back.svg?v=uno-red"]')).toHaveCount(7, {
      timeout: 8000,
    })
    expect((await get(host)).access).toBeTruthy()
    await reveal(guest)
    const next = await get(guest)
    expect(next.turn).toEqual(next.me)
    expect(next.debt).toBe(0)
    expect(next.hand.length).toBe(7)
    expect(next.seats.map((s) => s.id)).toEqual(first.seats.map((s) => s.id))
  } finally {
    await Promise.all(pages.map((p) => p.close()))
  }
})

test('round-robin arrivals, reconnect, fixed discard and individual stacked draws', async ({
  browser,
}) => {
  test.setTimeout(90000)
  const pages = await room(browser, 2, 0, true)
  const [p, q] = pages
  try {
    await tapFive(p)
    for (const [i, name] of [
      'black wild +4',
      'black wild +4',
      'black wild',
      'red +2',
      'red reverse',
      'red reverse',
      'blue 2',
    ].entries()) {
      await p.locator('.picker').getByRole('button', { name, exact: true }).click()
      await expect(p.locator('.strip img')).toHaveCount(i + 1)
    }
    await button(p, 'Close').click()
    const seats = (await get(p)).seats.map((s) => s.id)
    const record = p.evaluate(async (ids) => {
      const samples: {
        counts: number[]
        backs: number
        flight: string | undefined
        x: number
        clock: boolean
      }[] = []
      await new Promise<void>((resolve) => {
        const tick = () => {
          const table = document.querySelector('.arena')
          if (table) {
            const img = document.querySelector<HTMLImageElement>('.flight')
            samples.push({
              counts: ids.map((id) =>
                Number(document.querySelector('[data-seat="' + id + '"] .who b')?.textContent),
              ),
              backs: document.querySelectorAll('.handCard img[src="/back.svg?v=uno-red"]').length,
              flight: img?.dataset.to,
              x: img?.getBoundingClientRect().left || 0,
              clock: !!document.querySelector('.readyIn .clock'),
            })
            if (table.getAttribute('data-phase') === 'preparing') return resolve()
          }
          requestAnimationFrame(tick)
        }
        tick()
      })
      return samples
    }, seats)
    await button(p, 'Start Game').click()
    await expect(q.locator('.handCard')).toHaveCount(3)
    await q.reload()
    await expect(q.locator('.arena')).toBeVisible()
    expect(await q.locator('.handCard').count()).toBeGreaterThanOrEqual(3)
    const samples = await record
    const totals = samples.map((s) => s.counts[0] + s.counts[1])
    expect([...new Set(totals)]).toEqual(Array.from({ length: 15 }, (_, i) => i))
    for (const [i, s] of samples.entries()) {
      expect(s.counts).toEqual([Math.ceil(totals[i] / 2), Math.floor(totals[i] / 2)])
      expect(s.backs).toBe(s.counts[0])
      if (s.clock) expect(totals[i]).toBe(14)
    }
    for (let i = 0; i < 14; i++) {
      const trip = samples.filter((s, j) => totals[j] === i && s.flight === seats[i % 2])
      expect(new Set(trip.map((s) => s.x)).size).toBeGreaterThan(1)
    }
    await expect(q.locator('.readyIn .clock')).toBeVisible()
    expect((await get(q)).deadline).toBe((await get(p)).deadline)
    await Promise.all(pages.map(reveal))
    const anchor = await q.locator('.discard').boundingBox()
    async function stable() {
      await expect(q.locator('.flight')).toHaveCount(0)
      expect(await q.locator('.discard').boundingBox()).toEqual(anchor)
      await expect(q.locator('.discard .topCard')).toHaveCount(1)
      expect(await q.locator('.discard .underCard').count()).toBeLessThanOrEqual(2)
      const offset = await q.locator('.discard').evaluate((el) => {
        const box = el.getBoundingClientRect()
        return Math.max(
          ...Array.from(el.querySelectorAll('.topCard,.underCard'), (c) => {
            const r = c.getBoundingClientRect()
            return Math.hypot(
              r.x + r.width / 2 - box.x - box.width / 2,
              r.y + r.height / 2 - box.y - box.height / 2,
            )
          }),
        )
      })
      expect(offset).toBeLessThan(4)
    }
    // Put an available +2 on top using only the owner's permitted transfers.
    await send(p, { type: 'open' })
    await p.waitForFunction(() => window.match.panel)
    const haveTwo = (await get(q)).hand.some((c) => c.face === 'draw_2')
    if (!haveTwo) {
      while ((await get(p)).panel!.preview[0].face !== 'draw_2') {
        const c = (await get(p)).panel!.preview[0]
        await send(p, { type: 'add', card: c.id })
        await p.waitForFunction((id) => window.match.hand.some((c) => c.id === id), c.id)
        await p.waitForTimeout(65)
      }
      const reserved = (await get(p)).panel!.preview[1]
      await send(p, { type: 'next', card: reserved.id })
      await p.waitForFunction((id) => window.match.panel?.next === id, reserved.id)
    }
    await send(p, { type: 'hide' })
    await button(p, 'Draw card').tap()
    await button(q, 'Draw card').click()
    await expect(p.locator('.turn')).toHaveText('YOUR TURN')
    await expect(p.locator('.handCard.legal').first()).toBeVisible()
    const before = await get(p)
    await travel(p, 'drop')
    await button(p, 'red').tap()
    await expect(button(q, 'DRAW 4')).toBeEnabled()
    expect((await get(q)).revision).toBe(before.revision + 1)
    await stable()
    const invalid = q.locator('.unplayable').first()
    await q.waitForTimeout(300)
    const filter = (selector: string) =>
      q
        .locator(selector + ' .cardArt')
        .first()
        .evaluate((el) => getComputedStyle(el).filter)
    expect(await filter('.legal')).not.toContain('brightness')
    expect(await filter('.unplayable')).toContain('brightness(0.76)')
    await invalid.click()
    await expect(invalid).toHaveAttribute('aria-pressed', 'true')
    const guest = await get(q)
    expect(guest.legal).toEqual(
      guest.hand.filter((c) => ['draw_2', 'wild_draw_4'].includes(c.face)).map((c) => c.id),
    )
    const two = guest.hand.find((c) => c.face === 'draw_2')!
    await q.locator('[data-card="' + two.id + '"]').dragTo(q.locator('.discard'), { steps: 10 })
    await expect(button(p, 'DRAW 6')).toBeEnabled()
    await expect(q.locator('.unplayable')).toHaveCount(0)
    await stable()
    await expect(q.locator('.underCard')).toHaveCount(2)
    const old = await get(p)
    expect(old.legal.length).toBeGreaterThan(0)
    await p.screenshot({ path: test.info().outputPath('stack.png') })
    await button(p, 'DRAW 6').evaluate((b) => {
      for (let i = 0; i < 12; i++) (b as HTMLButtonElement).click()
    })
    await expect(p.locator('.flight')).toHaveCount(1)
    await expect(button(p, 'DRAW 5')).toBeEnabled()
    expect((await get(p)).hand).toHaveLength(old.hand.length + 1)
    await send(p, { type: 'draw', revision: old.revision })
    await expect(p.getByRole('alert')).toContainText('The game updated before this action arrived')
    expect((await get(p)).hand).toHaveLength(old.hand.length + 1)
    await send(p, { type: 'play', card: old.legal[0], color: 'blue' })
    await p.waitForFunction(() => !!window.rejection)
    await p.reload()
    await expect(button(p, 'DRAW 5')).toBeEnabled()
    await expect(p.locator('.flight,.handCard.legal')).toHaveCount(0)
    for (let i = 5; i > 0; i--) {
      const g = await get(p)
      expect(g.drawing).toBe(true)
      await expect(button(q, 'DRAW ' + i)).toBeDisabled()
      await expect(q.locator('.opponents .who b')).toHaveText(String(g.hand.length))
      await button(p, 'DRAW ' + i).tap()
      await p.waitForFunction((i) => window.match.debt === i - 1, i)
      expect((await get(p)).hand).toHaveLength(g.hand.length + 1)
    }
    await expect(q.locator('.turn')).toHaveText('YOUR TURN')
    await expect(q.locator('.opponents .who b')).toHaveText(String(old.hand.length + 6))
    await stable()
  } finally {
    await Promise.all(pages.map((p) => p.close()))
  }
})

test('offline penalty is deferred, survives reconnect and cannot be stacked later', async ({
  browser,
}) => {
  test.setTimeout(60000)
  const pages = await room(browser, 2, 0)
  const [p, q] = pages
  try {
    await tapFive(p)
    await p.locator('.picker').getByRole('button', { name: 'black wild +4', exact: true }).click()
    await expect(p.locator('.strip img')).toHaveCount(1)
    await button(p, 'Close').click()
    await start(p)
    await reveal(p)
    await travel(p, 'drop')
    await button(p, 'blue').tap()
    await button(q, 'DRAW 4').click()
    await expect(button(q, 'DRAW 3')).toBeEnabled()
    const saved = await get(q),
      url = q.url()
    await q.goto('about:blank')
    await expect(p.locator('.opponents .who')).toContainText('offline')
    await expect(p.locator('.turn')).toHaveText('YOUR TURN', { timeout: 20000 })
    const away = (await get(p)).seats[1]
    expect(away.owed).toBe(3)
    expect(away.count).toBe(saved.hand.length)
    await q.goto(url)
    await reveal(q)
    expect((await get(q)).hand).toEqual(saved.hand)
    await button(p, 'Draw card').tap()
    await expect(button(q, 'DRAW 3')).toBeEnabled()
    expect((await get(q)).drawing).toBe(true)
    await expect(q.locator('.legal')).toHaveCount(0)
    for (let i = 3; i > 0; i--) await button(q, 'DRAW ' + i).click()
    await expect(p.locator('.turn')).toHaveText('YOUR TURN')
    expect((await get(q)).hand).toHaveLength(saved.hand.length + 3)
  } finally {
    await Promise.all(pages.map((page) => page.close()))
  }
})

test('repeated two-seat reverses stay anchored and reject a second request in the same turn', async ({
  browser,
}) => {
  const pages = await room(browser, 2, 0)
  const [p, q] = pages
  try {
    await tapFive(p)
    for (const [i, color] of ['red', 'green', 'blue', 'yellow', 'green', 'red', 'yellow'].entries()) {
      await p
        .locator('.picker')
        .getByRole('button', { name: color + ' reverse', exact: true })
        .click()
      await expect(p.locator('.strip img')).toHaveCount(i + 1)
    }
    await button(p, 'Close').click()
    await start(p)
    await Promise.all(pages.map(reveal))
    const boxes = await Promise.all(pages.map((page) => page.locator('.discard').boundingBox()))
    for (let i = 0; i < 6; i++) {
      const current = await get(p)
      const card = current.hand.find((c) => current.legal.includes(c.id))!
      if (!i) {
        await p.evaluate((id) => {
          const { round, revision } = window.match
          window.wire.send(JSON.stringify({ type: 'play', card: id, round, revision }))
          window.wire.send(JSON.stringify({ type: 'draw', round, revision }))
        }, card.id)
        await p.waitForFunction(() => !!window.rejection)
      } else {
        const el = p.locator('[data-card="' + card.id + '"]')
        await el.press('Enter')
        await el.press('p')
      }
      await Promise.all(
        pages.map(async (page, j) => {
          await expect(page.locator('[data-seat="' + current.me + '"] .who b')).toHaveText(String(6 - i))
          await expect(page.locator('.discard .underCard')).toHaveCount(Math.min(i + 1, 2))
          await expect(page.locator('.discard .topCard img')).toHaveAttribute(
            'alt',
            card.color + ' reverse',
          )
          expect(await page.locator('.discard').boundingBox()).toEqual(boxes[j])
          expect((await get(page)).revision).toBe(current.revision + 1)
        }),
      )
    }
  } finally {
    await Promise.all(pages.map((page) => page.close()))
  }
})

test('UNO buttons are adjacent and only a successful opponent catch draws cards', async ({
  browser,
}) => {
  test.setTimeout(70000)
  const pages = await room(browser, 2, 0)
  const [p, q] = pages
  const call = (page: Page) => button(page, 'Call UNO')
  const report = (page: Page) => button(page, 'Forgot to say UNO')
  async function idle() {
    for (const page of pages) {
      await expect(call(page)).toBeDisabled()
      await expect(report(page)).toBeDisabled()
    }
  }
  async function open() {
    await expect(call(p)).toBeEnabled()
    await expect(report(p)).toBeDisabled()
    await expect(call(q)).toBeDisabled()
    await expect(report(q)).toBeEnabled()
    await expect(p.locator('.handCard')).toHaveCount(1)
    await expect(q.locator('.opponents .who b')).toHaveText('1')
  }
  async function playWild() {
    await expect(p.locator('.turn')).toHaveText('YOUR TURN')
    await travel(p, 'drop')
    await button(p, 'red').tap()
    await expect(button(q, 'Draw card')).toBeEnabled()
  }
  try {
    await tapFive(p)
    for (let i = 1; i <= 3; i++) {
      await p.locator('.picker').getByRole('button', { name: 'black wild', exact: true }).click()
      await expect(p.locator('.strip img')).toHaveCount(i)
    }
    await button(p, 'Close').click()
    await start(p)
    await idle()
    await Promise.all(pages.map(reveal))
    for (const page of pages) {
      const a = (await call(page).boundingBox())!,
        b = (await report(page).boundingBox())!
      expect(a.y).toBe(b.y)
      expect(a.x + a.width).toBeLessThan(b.x)
      expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    }
    const cards = (await get(p)).hand
    for (const card of cards.slice(3)) await send(p, { type: 'remove', card: card.id })
    await expect(p.locator('.handCard')).toHaveCount(3)
    await playWild()
    await expect(p.locator('.handCard')).toHaveCount(2)
    await idle()
    await button(q, 'Draw card').click()
    await playWild()
    await expect(call(p)).toBeEnabled()
    await expect(report(q)).toBeDisabled()
    await expect(report(q)).toHaveText('Catch in 1s')
    const protectedState = await get(q)
    await send(q, { type: 'catchUno' })
    await q.waitForFunction(() => !!window.rejection)
    expect((await get(q)).revision).toBe(protectedState.revision)
    await open()
    await p.reload()
    await open()
    await expect(p.locator('.local .who span')).toHaveText('1 card')
    await p.waitForTimeout(450)
    await p.screenshot({ path: test.info().outputPath('uno-call.png') })
    await q.screenshot({ path: test.info().outputPath('uno-catch.png') })
    const old = await get(q)
    await call(p).tap()
    await idle()
    await send(q, { type: 'catchUno', revision: old.revision })
    await q.waitForFunction(() => !!window.rejection)
    expect((await get(p)).hand).toHaveLength(1)
    await button(q, 'Draw card').click()
    await button(p, 'Draw card').tap()
    await button(q, 'Draw card').click()
    await playWild()
    await open()
    const before = await get(q)
    await report(q).dblclick()
    await expect(p.locator('.handCard')).toHaveCount(3)
    await expect(q.locator('.opponents .who b')).toHaveText('3')
    await idle()
    expect((await get(q)).turn).toBe(before.turn)
    expect((await get(q)).revision).toBe(before.revision + 1)
    expect((await get(q)).hand).toEqual(before.hand)
  } finally {
    await Promise.all(pages.map((page) => page.close()))
  }
})

test('room chat uses the sender’s seat and limits spam independently of game actions', async ({
  browser,
}) => {
  const pages = await room(browser, 3, 0)
  const [host, guest, other] = pages
  try {
    await Promise.all(
      pages.map(async (page) => {
        await button(page, 'Room chat').click()
        await expect(button(page, 'GG!')).toBeEnabled()
      }),
    )
    const raw = (text: string) =>
      host.evaluate((text) => {
        window.wire.send(JSON.stringify({ type: 'chat', text, name: 'Impostor', sender: 'fake' }))
      }, text)
    await raw('x'.repeat(201))
    await expect(host.getByRole('alert')).toContainText('200 characters')
    await raw('Hello')
    for (const page of [guest, other]) {
      await expect(page.getByRole('log')).toContainText('Sunny')
      await expect(page.getByRole('log').locator('p')).toHaveText(['Hello'])
    }
    for (let i = 0; i < 5; i++) await raw('Test ' + i)
    await expect(host.getByRole('alert')).toContainText('Slow down')
    await button(guest, 'GG!').click()
    await expect(other.getByRole('log').locator('p')).toHaveText([
      'Hello',
      'Test 0',
      'Test 1',
      'Test 2',
      'Test 3',
      'GG!',
    ])
    await button(host, 'Close chat').click()
    await expect(button(host, 'Start Game')).toBeEnabled()
  } finally {
    await Promise.all(pages.map((page) => page.close()))
  }
})
