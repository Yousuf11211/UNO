import { describe, expect, it } from 'vitest'
import {
  act,
  createMatch,
  defaults,
  makeDeck,
  view,
  top,
  timeout,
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
function step(m: Match, a: Action, id = m.turn) {
  const before = ids(m)
  act(m, id, a)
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
      step(m, draw)
      expect(m.seats[0].hand).toHaveLength(2 + Math.min(n + 1, 6))
      expect(m.debt).toBe(0)
      expect(top(m)).toBe(active)
      expect(m.turn).toBe('b')
    },
  )
  it.each(['draw_2', 'wild_draw_4'])('keeps %s on top during automatic penalty', (face) => {
    const m = setup(),
      c = card(face, face === 'draw_2' ? 'red' : 'black')
    m.seats[0].hand.push(c)
    step(m, { type: 'play', card: c.id, color: 'green' })
    expect(m.seats[1].hand.length).toBe(2)
    expect(top(m)).toBe(c)
    expect(m.turn).toBe('a')
  })
  it('handles last-card and automatic draw penalties sharing the final discard', () => {
    const m = setup(),
      c = card('draw_2')
    m.seats[0].hand[0] = c
    step(m, { type: 'play', card: c.id })
    expect(m.seats[0].hand).toHaveLength(2)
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
    step(m, { type: 'play', card: c.id, declare: true })
    expect(m.seats[0].tokens).toBe(2)
    expect(m.seats[0].hand.length).toBe(1)
  })
  it('stacks both draw types and resolves the debt in full', () => {
    const m = setup(makeDeck())
    m.rules.stack = true
    const x = card('draw_2'),
      y = card('wild_draw_4', 'black')
    m.seats[0].hand.push(x)
    m.seats[1].hand.push(y)
    step(m, { type: 'play', card: x.id })
    step(m, { type: 'play', card: y.id, declare: true, color: 'blue' })
    expect(m.debt).toBe(6)
    step(m, draw)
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
      for (let i = 0; i < 1000 && m.phase === 'playing'; i++) {
        const id = view(m, m.turn).legal[0]
        step(m, id ? { type: 'play', card: id, declare: true, color: 'red' } : draw)
      }
      expect(m.phase).toBe('over')
    }
  })
})
