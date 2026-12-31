import { describe, expect, it } from 'vitest'
import {
  act,
  createMatch,
  defaults,
  makeDeck,
  view,
  top,
  timeout,
  due,
  dealStep,
  settings,
  type Match,
  type Seat,
  type Card,
  type Action,
} from '../src/game'
const seat = (id: string): Seat => ({
  id,
  name: id,
  ready: true,
  online: true,
  away: 0,
  hand: [],
  tokens: 0,
  avatar: 0,
})
function lobby(n = 2) {
  const m = createMatch({ ...defaults, powers: true })
  m.host = m.owner = 'a'
  m.seats = Array.from('abcdefgh'.slice(0, n), seat)
  return m
}
let uid = 0
const card = (face = '4', color: Card['color'] = 'red'): Card => ({ id: String(++uid), color, face })
function setup(pile: Card[] = [], old: Card[] = []) {
  const m = lobby()
  m.seats[0].hand = [card('7', 'blue'), card('9', 'yellow')]
  m.seats[1].hand = [card('1', 'blue')]
  Object.assign(m, { pile, discard: [...old, card()], turn: 'a', phase: 'playing', color: 'red' })
  return m
}
function ids(m: Match) {
  return [...m.discard, ...m.pile, ...m.custom, ...m.seats.flatMap((p) => p.hand)]
    .map((c) => c.id)
    .sort()
}
// Verify the exact multiset across every transfer, including recycled cards.
function step(m: Match, a: Action, id = m.turn, now?: number) {
  const before = ids(m)
  act(m, id, a, now)
  expect(ids(m)).toEqual(before)
  expect(new Set(ids(m)).size).toBe(before.length)
}
const draw = { type: 'draw' }
describe('exhaustion', () => {
  it('immediately recycles all but the active discard after the final normal draw', () => {
    const last = card(),
      old = [card(), card(), card()],
      m = setup([last], old),
      active = top(m)
    step(m, draw)
    expect(m.discard).toEqual([active])
    expect(new Set(m.pile)).toEqual(new Set(old))
    expect(m.seats[0].hand.at(-1)).toBe(last)
  })
  it.each([0, 1, 2, 3, 4, 6])(
    'fulfills as much of a stacked debt as possible with %i old discards',
    (n) => {
      const m = setup(
          [card()],
          Array.from({ length: n }, () => card()),
        ),
        active = top(m)
      m.debt = 6
      for (let i = 0; i < Math.min(n + 1, 6); i++) step(m, draw)
      expect(m.seats[0].hand).toHaveLength(2 + Math.min(n + 1, 6))
      expect(m.debt).toBe(0)
      expect(top(m)).toBe(active)
      expect(m.turn).toBe('b')
    },
  )
  it.each(['draw_2', 'wild_draw_4'])('keeps %s on top during manual penalty', (face) => {
    const m = setup(),
      c = card(face, face === 'draw_2' ? 'red' : 'black')
    m.seats[0].hand.push(c)
    step(m, { type: 'play', card: c.id, color: 'green' })
    expect(m.seats[1].hand.length).toBe(1)
    expect(m.turn).toBe('b')
    expect(m.debt).toBe(face === 'draw_2' ? 2 : 4)
    step(m, draw)
    expect(m.debt).toBe(0)
    expect(m.seats[1].hand.length).toBe(2)
    expect(top(m)).toBe(c)
    expect(m.turn).toBe('a')
  })
  it('handles last-card and manual draw penalties sharing the final discard', () => {
    const m = setup(),
      c = card('draw_2')
    m.seats[0].hand[0] = c
    step(m, { type: 'play', card: c.id })
    expect(m.seats[0].hand).toHaveLength(1)
    step(m, { type: 'catchUno' }, 'b', m.turnBegan + 1000)
    expect(m.seats[0].hand).toHaveLength(2)
    expect(m.debt).toBe(2)
    expect(m.seats[1].hand).toHaveLength(1)
    expect(m.discard).toEqual([c])
  })
  it('passes on empty and ends an unplayable round with fewest cards winning', () => {
    const m = setup()
    step(m, draw)
    expect(m.turn).toBe('b')
    step(m, draw)
    expect(m.winner).toBe('b')
    expect(m.phase).toBe('over')
  })
  it('keeps going if someone can play and recycles after that play', () => {
    const m = setup(),
      c = card()
    m.seats[0].hand.push(c)
    step(m, draw)
    step(m, draw)
    expect(m.phase).toBe('playing')
    step(m, { type: 'play', card: c.id })
    expect(m.pile.length).toBe(1)
  })
  it('reserves the final card, then recycles for another seat and draws the reserved card first', () => {
    const c = card(),
      m = setup([c], [card(), card()])
    m.turn = 'b'
    step(m, { type: 'next', card: c.id }, 'a')
    step(m, draw)
    expect(m.seats[1].hand).not.toContain(c)
    m.debt = 4
    step(m, draw)
    expect(m.seats[0].hand[2]).toBe(c)
    step(m, draw)
    expect(m.pile).toEqual([])
    expect(m.next).toBe('')
  })
  it('passes another seat when the last card is reserved and only the top remains', () => {
    const c = card(),
      m = setup([c])
    m.turn = 'b'
    step(m, { type: 'next', card: c.id }, 'a')
    step(m, draw)
    expect(m.pile).toEqual([c])
    step(m, draw)
    expect(m.seats[0].hand.at(-1)).toBe(c)
  })
  it.each(['add', 'replace', 'next'])('supports private %s from a recycled pile', (type) => {
    const c = card(),
      m = setup([], [c]),
      active = top(m)
    step(m, { type, card: c.id, target: m.seats[0].hand[0].id })
    if (type === 'next') step(m, draw)
    expect(m.seats[0].hand).toContain(c)
    expect(m.discard).toEqual([active])
  })
  it('immediately replenishes after private addition and rejects a missing card with no discards', () => {
    const c = card(),
      m = setup([c], [card()])
    step(m, { type: 'add', card: c.id })
    expect(m.pile).toHaveLength(1)
    step(m, draw)
    const before = ids(m)
    for (const type of ['add', 'replace', 'next'])
      expect(() => act(m, 'a', { type, card: c.id })).toThrow()
    expect(ids(m)).toEqual(before)
  })
  it('keeps a bonus token when no card can be drawn, supports partial bonus', () => {
    const m = setup()
    m.rules.bonus = 3
    m.seats[0].tokens = 1
    expect(() => act(m, 'a', { type: 'bonus' })).toThrow()
    expect(m.seats[0].tokens).toBe(1)
    m.discard.unshift(card())
    step(m, { type: 'bonus' })
    expect(m.seats[0].tokens).toBe(0)
    expect(m.turn).toBe('a')
  })
  it('times out offline seats safely on an empty deck', () => {
    const m = setup()
    m.deadline = 99
    m.seats[0].online = false
    timeout(m, 100)
    expect(m.turn).toBe('b')
    expect(m.seats[0].online).toBe(false)
  })
})
describe('rules and privacy', () => {
  it('uses unique instances with an optional full-art deck', () => {
    expect(makeDeck()).toHaveLength(112)
    expect(new Set(makeDeck(true).map((c) => c.color + c.face)).size).toBe(75)
    expect(() => settings({ ...defaults, private: false, powers: true })).toThrow()
  })
  it('deals eight hands and randomly fills only unspecified slots', () => {
    const m = lobby(8)
    m.rules.size = 10
    const picks = m.pile.slice(0, 6)
    for (const c of picks) step(m, { type: 'add', card: c.id }, 'a')
    step(m, { type: 'start' }, 'a')
    timeout(m, m.deadline)
    expect(m.seats[0].hand.slice(0, 6)).toEqual(picks)
    expect(m.seats.every((p) => p.hand.length === 10)).toBe(true)
  })
  it('rejects forged actions, locked panels, wrong turn and unowned cards', () => {
    const m = setup([card()])
    expect(() => act(m, 'b', draw)).toThrow()
    expect(() => act(m, 'a', { type: 'play', card: m.seats[1].hand[0].id })).toThrow()
    for (const type of ['add', 'replace', 'remove', 'next', 'reset', 'lock'])
      expect(() => act(m, 'b', { type })).toThrow()
    expect(view(m, 'b', true)).not.toHaveProperty('panel')
    expect(view(m, 'a', false)).not.toHaveProperty('panel')
    step(m, { type: 'lock' })
    expect(view(m, 'a', true)).not.toHaveProperty('panel')
    expect(() => act(m, 'a', { type: 'add', card: m.pile[0].id })).toThrow()
  })
  it('limits tokens and requires a declared last card', () => {
    const m = setup([card(), card()])
    m.seats[0].tokens = 1
    const c = card()
    m.seats[0].hand[0] = c
    step(m, { type: 'play', card: c.id })
    step(m, { type: 'callUno' }, 'a')
    expect(m.seats[0].tokens).toBe(2)
    expect(m.seats[0].hand.length).toBe(1)
  })
  it('stacks both draw types and resolves the debt in full', () => {
    const m = setup(makeDeck())
    m.rules.mixed = true
    const x = card('draw_2'),
      y = card('wild_draw_4', 'black')
    m.seats[0].hand.push(x)
    m.seats[1].hand.push(y)
    step(m, { type: 'play', card: x.id })
    step(m, { type: 'play', card: y.id, color: 'blue' })
    expect(m.debt).toBe(6)
    for (let i = 6; i > 0; i--) {
      expect(view(m, 'a').debt).toBe(i)
      expect(view(m, 'b').debt).toBe(i)
      step(m, draw)
    }
    expect(m.seats[0].hand.length).toBe(8)
  })
  it.each(['reverse', 'skip'])('handles %s for two players', (face) => {
    const m = setup(),
      c = card(face)
    m.seats[0].hand.push(c)
    step(m, { type: 'play', card: c.id })
    expect(m.turn).toBe('a')
  })
  it('simulates repeated legal rounds without losing any cards', () => {
    for (const count of [2, 4, 8]) {
      const m = lobby(count)
      m.rules.stack = true
      step(m, { type: 'start' }, 'a')
      timeout(m, m.deadline + 10000)
      for (let i = 0; i < 1000 && m.phase === 'playing'; i++) {
        const id = view(m, m.turn).legal[0]
        step(m, id ? { type: 'play', card: id, color: 'red' } : draw)
      }
      expect(m.phase).toBe('over')
    }
  })
})

describe('synchronized rounds', () => {
  it.each([2, 4, 6, 8])('deals hidden hands for %i seats, then releases them on the server', (n) => {
    const m = lobby(n)
    act(m, 'a', { type: 'start' }, 100)
    expect(m.phase).toBe('dealing')
    expect(m.deadline).toBe(480 + n * 7 * dealStep)
    expect(view(m, 'a', true).panel).toBeUndefined()
    expect(view(m, 'a').hand).toEqual([])
    expect(() => act(m, 'a', { type: 'prepare' })).toThrow()
    timeout(m, m.deadline - 1)
    expect(m.phase).toBe('dealing')
    const revealAt = m.deadline + 10000
    timeout(m, m.deadline)
    expect(m.deadline).toBe(revealAt)
    for (const s of m.seats) {
      const v = view(m, s.id)
      expect(v.hand).toEqual([])
      expect(v.legal).toEqual([])
      expect(v.rules).not.toHaveProperty('powers')
      expect(v).not.toHaveProperty('panel')
      expect(() => act(m, s.id, draw, 5100)).toThrow()
    }
    const hand = m.seats[0].hand
    for (const old of [...hand]) {
      const c = m.pile[0]
      step(m, { type: 'prepare', target: old.id, card: c.id }, 'a')
      expect(hand).toContain(c)
      expect(hand).toHaveLength(7)
    }
    expect(view(m, 'a', true).panel?.custom).toHaveLength(7)
    expect(view(m, 'a', true).panel?.others).toHaveLength(0)
    expect(() => act(m, 'b', { type: 'prepare' })).toThrow()
    timeout(m, revealAt - 1)
    expect(m.phase).toBe('preparing')
    timeout(m, revealAt)
    expect(m.deadline).toBe(revealAt + 30000)
    expect(view(m, 'b').hand).toHaveLength(7)
    expect(() => act(m, 'a', { type: 'prepare', target: hand[0].id, card: m.pile[0].id })).toThrow()
    const before = ids(m)
    m.debt = 6
    timeout(m, revealAt + 30000)
    timeout(m, revealAt + 30000)
    expect(hand).toHaveLength(7)
    expect(m.seats[0].owed).toBe(6)
    expect(m.turn).toBe('b')
    expect(ids(m)).toEqual(before)
  })
  it('restores the original turn deadline after a brief disconnect', () => {
    const m = lobby()
    act(m, 'a', { type: 'start' }, 100)
    const start = m.deadline + 10000
    timeout(m, start)
    const seat = m.seats[0]
    seat.online = false
    seat.away = start + 4000
    expect(view(m, 'b').deadline).toBe(start + 9000)
    seat.online = true
    timeout(m, start + 6000)
    expect(view(m, 'a').deadline).toBe(start + 30000)
  })
  it('preserves seat ownership but clears gameplay state on restart', () => {
    const m = setup(makeDeck())
    m.phase = 'over'
    m.debt = 12
    m.seats[0].tokens = 1
    act(m, 'a', { type: 'again' }, 20000)
    expect(m.phase).toBe('dealing')
    expect(m.seats).toHaveLength(2)
    expect(m.deadline).toBe(20380 + 14 * dealStep)
    expect(m.owner).toBe('a')
    expect(m.debt).toBe(0)
    expect(m.seats[0].tokens).toBe(0)
    timeout(m, m.deadline + 10000)
    expect(m.turn).toBe('b')
  })
})

describe('manual drawing and turns', () => {
  it.each([
    ['draw_2', 'draw_2', 4],
    ['wild_draw_4', 'wild_draw_4', 8],
    ['draw_2', 'wild_draw_4', 6],
    ['wild_draw_4', 'draw_2', 6],
  ] as const)('stacks %s and %s and locks on the first draw', (x, y, total) => {
    const m = setup(makeDeck())
    m.rules.mixed = true
    const a = card(x),
      b = card(y, 'blue'),
      spare = card('wild_draw_4', 'black')
    m.seats[0].hand.push(a, spare)
    m.seats[1].hand.push(b, card('wild', 'black'))
    step(m, { type: 'play', card: a.id, color: 'green' })
    expect(view(m, 'b').legal).toEqual([b.id])
    step(m, { type: 'play', card: b.id, color: 'red' })
    expect(m.debt).toBe(total)
    expect(view(m, 'a').legal).toEqual([spare.id])
    m.seats[0].tokens = 1
    expect(() => act(m, 'a', { type: 'bonus' })).toThrow()
    for (let i = 0; i < total; i++) {
      expect(m.turn).toBe('a')
      expect(m.debt).toBe(total - i)
      step(m, draw)
      expect(m.seats[0].hand).toHaveLength(4 + i)
      expect(view(m, 'a').legal).toEqual([])
      expect(() => act(m, 'a', { type: 'play', card: spare.id, color: 'blue' })).toThrow()
    }
    expect(m.turn).toBe('b')
    expect(m.debt).toBe(0)
  })
  it.each([true, false])('enforces same-symbol or no stacking when stack=%s', (stack) => {
    const m = setup(makeDeck())
    Object.assign(m.rules, { stack, mixed: false })
    const a = card('draw_2'),
      b = card('draw_2', 'green'),
      wild = card('wild_draw_4', 'black')
    m.seats[0].hand.push(a)
    m.seats[1].hand.push(b, wild, card('4'))
    step(m, { type: 'play', card: a.id })
    expect(view(m, 'b').legal).toEqual(stack ? [b.id] : [])
    expect(() => act(m, 'b', { type: 'play', card: wild.id, color: 'red' })).toThrow()
    expect(() => act(m, 'b', { type: 'play', card: m.seats[1].hand.at(-1)!.id })).toThrow()
    step(m, draw)
    expect(m.debt).toBe(1)
    step(m, draw)
    expect(m.turn).toBe('a')
  })
  it.each([true, false])(
    'defers a partial penalty while offline even without timers, auto=%s',
    (auto) => {
      const m = setup(makeDeck())
      Object.assign(m.rules, { time: 0, stack: true, auto })
      const a = card('wild_draw_4', 'black'),
        b = card('draw_2')
      m.seats[0].hand.push(a, b)
      act(m, 'a', { type: 'play', card: a.id, color: 'red' }, 1000)
      expect(m.deadline).toBe(31000)
      act(m, 'b', draw, 8000)
      expect(m.deadline).toBe(38000)
      const seat = m.seats[1]
      seat.online = false
      seat.away = 9000
      expect(due(m)).toBe(24000)
      timeout(m, 24000)
      expect(seat.hand).toHaveLength(2)
      expect(view(m, 'a').seats[1].owed).toBe(3)
      seat.online = true
      step(m, { type: 'play', card: b.id })
      expect(m.debt).toBe(5)
      expect(view(m, 'b').legal).toEqual([])
      for (let i = 0; i < 5; i++) step(m, draw)
      expect(m.turn).toBe('a')
      expect(seat.hand).toHaveLength(7)
    },
  )
  it('normal timer passes without drawing, offline auto-draw stays optional', () => {
    const m = setup(makeDeck())
    m.deadline = 30000
    timeout(m, 30000)
    expect(m.seats[0].hand).toHaveLength(2)
    m.seats[1].online = false
    timeout(m, 35000)
    expect(m.seats[1].hand).toHaveLength(2)
    expect(m.turn).toBe('a')
  })
  it('matches numbers, colors and actions, rejects unrelated faces and invalid wild colors', () => {
    const m = setup()
    const hand = [
      card('7'),
      card('4', 'blue'),
      card('3', 'blue'),
      card('skip', 'green'),
      card('wild', 'black'),
    ]
    m.seats[0].hand = hand
    expect(view(m, 'a').legal).toEqual([hand[0].id, hand[1].id, hand[4].id])
    m.discard = [card('skip')]
    expect(view(m, 'a').legal).toEqual([hand[0].id, hand[3].id, hand[4].id])
    expect(() => act(m, 'a', { type: 'play', card: hand[2].id })).toThrow()
    expect(() => act(m, 'a', { type: 'play', card: hand[4].id })).toThrow()
    step(m, { type: 'play', card: hand[4].id, color: 'green' })
    expect(m.color).toBe('green')
  })
  it('reverses and skips in the new direction with four seats', () => {
    const m = setup()
    m.seats.push(seat('c'), seat('d'))
    const reverse = card('reverse'),
      skip = card('skip')
    m.seats[0].hand.push(reverse)
    m.seats[3].hand = [skip, card(), card()]
    step(m, { type: 'play', card: reverse.id })
    expect(m.turn).toBe('d')
    expect(m.direction).toBe(-1)
    step(m, { type: 'play', card: skip.id })
    expect(m.turn).toBe('b')
  })
  it.each(['skip', 'reverse', 'wild', '4'])('wins immediately on final %s', (face) => {
    const m = setup(makeDeck())
    const c = card(face)
    m.seats[0].hand = [c]
    step(m, { type: 'play', card: c.id, color: 'blue' })
    expect(m.winner).toBe('a')
    expect(m.phase).toBe('over')
    expect(m.debt).toBe(0)
    expect(m.deadline).toBe(0)
  })
  it('preserves the configured missed-call cost', () => {
    const m = setup(makeDeck())
    m.rules.penalty = 3
    const c = card('7')
    m.seats[0].hand[0] = c
    step(m, { type: 'play', card: c.id })
    expect(m.seats[0].hand).toHaveLength(1)
    step(m, { type: 'catchUno' }, 'b', m.turnBegan + 1000)
    expect(m.seats[0].hand).toHaveLength(4)
  })
})

it('counts expired passes toward an exhausted stalemate', () => {
  const m = setup()
  m.deadline = 30000
  timeout(m, 30000)
  timeout(m, 60000)
  expect(m.winner).toBe('b')
})
it('deals across seats in deck order and respects fixed starting slots', () => {
  const m = lobby(3)
  m.rules.size = 3
  const chosen = m.pile[0]
  step(m, { type: 'add', card: chosen.id }, 'a')
  const cards = m.pile.slice(-8).reverse()
  step(m, { type: 'start' }, 'a')
  expect(m.seats.map((s) => s.hand)).toEqual([
    [chosen, cards[2], cards[5]],
    [cards[0], cards[3], cards[6]],
    [cards[1], cards[4], cards[7]],
  ])
})

describe('UNO call and catch', () => {
  function oneLeft(face = '7') {
    const m = setup(makeDeck())
    const last = card(face)
    m.seats[0].hand[0] = last
    step(m, { type: 'play', card: last.id })
    return m
  }
  const call = { type: 'callUno' },
    report = { type: 'catchUno' }
  it('opens only after a play and lets the player declare off turn', () => {
    const m = setup(makeDeck())
    for (const action of [call, report]) expect(() => act(m, 'a', action)).toThrow()
    const g = oneLeft()
    expect(g.uno).toBe('a')
    expect(() => act(g, 'b', call)).toThrow()
    expect(() => act(g, 'a', report)).toThrow()
    step(g, call, 'a')
    expect(g.seats[0].hand).toHaveLength(1)
    expect(g.turn).toBe('b')
    expect(() => act(g, 'b', report)).toThrow()
    expect(() => act(g, 'a', call)).toThrow()
  })
  it('accepts a single catch from any opponent, preserving the active draw chain', () => {
    const m = oneLeft('draw_2')
    m.seats.push(seat('c'))
    const end = m.deadline
    expect(m.seats[0].hand).toHaveLength(1)
    step(m, report, 'c', m.turnBegan + 1000)
    expect(m.seats[0].hand).toHaveLength(3)
    expect(m.turn).toBe('b')
    expect(m.deadline).toBe(end)
    expect(m.debt).toBe(2)
    expect(() => act(m, 'b', report)).toThrow()
    expect(() => act(m, 'a', call)).toThrow()
  })
  it.each(['draw', 'bonus', 'timeout', 'play'])('closes on %s without a penalty', (type) => {
    const m = oneLeft()
    m.seats[1].tokens = 1
    if (type === 'timeout') timeout(m, m.deadline)
    else if (type === 'play') {
      const c = card()
      m.seats[1].hand.push(c, card())
      step(m, { type, card: c.id })
    } else step(m, { type })
    expect(m.uno).toBe('')
    expect(() => act(m, 'b', report)).toThrow()
    expect(m.seats[0].hand).toHaveLength(1)
  })
  it('handles disabled penalties, invalid moves and two-seat reverse', () => {
    const m = oneLeft('reverse')
    m.rules.penalty = 0
    expect(m.turn).toBe('a')
    expect(() => act(m, 'b', report)).toThrow()
    expect(() => act(m, 'a', { type: 'play', card: 'bogus' })).toThrow()
    step(m, call)
    expect(m.uno).toBe('')
  })
  it('clears a pending call when an authorized addition changes the hand size', () => {
    const m = oneLeft()
    step(m, { type: 'add', card: m.pile[0].id }, 'a')
    expect(m.uno).toBe('')
    expect(() => act(m, 'b', report)).toThrow()
  })
})

describe('last-card stacking', () => {
  function finalPlay(face = 'draw_2', rules = {}) {
    const m = setup(makeDeck())
    Object.assign(m.rules, rules)
    m.seats[0].hand = [card(face)]
    m.seats[1].hand = [card(face, 'blue'), card(), card()]
    step(m, { type: 'play', card: m.seats[0].hand[0].id, color: 'green' })
    return m
  }
  it.each([
    ['draw_2', 4],
    ['wild_draw_4', 8],
  ] as const)('returns a final %s to the empty hand and continues after %i draws', (face, total) => {
    const m = finalPlay(face)
    const reply = m.seats[1].hand[0]
    m.seats[1].hand.push(card(face === 'draw_2' ? 'wild_draw_4' : 'draw_2'))
    expect(view(m, 'b').legal).toEqual([reply.id])
    expect(m.winner).toBe('')
    expect(m.seats[0].hand).toHaveLength(0)
    step(m, { type: 'play', card: reply.id, color: 'blue' })
    expect(m.turn).toBe('a')
    expect(m.debt).toBe(total)
    for (let i = 0; i < total; i++) step(m, draw)
    expect(m.seats[0].hand).toHaveLength(total)
    expect(m.phase).toBe('playing')
    expect(m.turn).toBe('b')
    expect(m.finishers).toEqual([])
  })
  it('waits for full payment even when the next player declines to stack', () => {
    const m = finalPlay()
    step(m, draw)
    expect(m.phase).toBe('playing')
    expect(view(m, 'b').legal).toEqual([])
    step(m, draw)
    expect(m.winner).toBe('a')
    expect(m.seats[1].hand).toHaveLength(5)
  })
  it('lets the second finisher win when the first takes the stack', () => {
    const m = finalPlay()
    m.seats[1].hand.length = 1
    step(m, { type: 'play', card: m.seats[1].hand[0].id })
    expect(m.finishers).toEqual(['a', 'b'])
    step(m, draw)
    timeout(m, m.deadline)
    expect(m.seats[0].hand).toHaveLength(4)
    expect(m.winner).toBe('b')
  })
  it('resolves multiple empty hands in play order and caps a short deck', () => {
    const m = finalPlay()
    m.seats[1].hand.length = 1
    m.seats.push({ ...seat('c'), hand: [card()] })
    m.pile = [card()]
    step(m, { type: 'play', card: m.seats[1].hand[0].id })
    expect(m.turn).toBe('c')
    for (let i = 0; i < 3; i++) step(m, draw)
    expect(m.seats[2].hand).toHaveLength(4)
    expect(m.winner).toBe('a')
  })
  it('lets a timed out empty hand rejoin the game after paying the returned stack', () => {
    const m = finalPlay()
    step(m, { type: 'play', card: m.seats[1].hand[0].id })
    timeout(m, m.deadline)
    expect(m.seats[0].hand).toHaveLength(4)
    expect(m.turn).toBe('b')
    expect(m.phase).toBe('playing')
    expect(m.debt).toBe(0)
  })
  it.each(['finalStack', 'stack'])('ends immediately if %s is off', (key) => {
    const m = finalPlay('wild_draw_4', { [key]: false })
    expect(m.phase).toBe('over')
    expect(m.winner).toBe('a')
  })
})

it('rejects repeated early reports without changing the UNO opportunity', () => {
  const m = setup(makeDeck())
  const play = card('7')
  m.seats[0].hand[0] = play
  step(m, { type: 'play', card: play.id }, 'a', 100)
  const before = structuredClone(m)
  expect(view(m, 'b').catchAt).toBe(1100)
  for (const now of [100, 110, 200, 1099]) {
    expect(() => act(m, 'b', { type: 'catchUno' }, now)).toThrow(/time to call/)
    expect(m).toEqual(before)
  }
  step(m, { type: 'callUno' }, 'a', 1099)
  expect(() => act(m, 'b', { type: 'catchUno' }, 1100)).toThrow()
  expect(m.seats[0].hand).toHaveLength(1)
})

it('allows immediate catches when the room turns off UNO protection', () => {
  const m = setup(makeDeck())
  m.rules.unoGrace = false
  const play = card()
  m.seats[0].hand[0] = play
  step(m, { type: 'play', card: play.id }, 'a', 100)
  step(m, { type: 'catchUno' }, 'b', 100)
  expect(m.seats[0].hand).toHaveLength(3)
})
