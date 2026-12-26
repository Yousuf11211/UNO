export const colors = ['yellow', 'red', 'blue', 'green'] as const
export type Color = (typeof colors)[number]
export const faces = [...'0123456789', 'draw_2', 'reverse', 'skip', 'wild_draw_4', 'wild']
export type Card = { id: string; color: Color | 'black'; face: string }
export type Rules = {
  name: string
  max: number
  private: boolean
  time: number
  size: number
  stack: boolean
  auto: boolean
  powers: boolean
  penalty: number
  bonus: number
  expanded: boolean
}
export const defaults: Rules = {
  name: 'Game night',
  max: 4,
  private: true,
  time: 30,
  size: 7,
  stack: false,
  auto: true,
  powers: false,
  penalty: 2,
  bonus: 1,
  expanded: false,
}
export type Seat = {
  id: string
  name: string
  avatar: number
  ready: boolean
  online: boolean
  away: number
  hand: Card[]
  tokens: number
}
export type Match = {
  rules: Rules
  seats: Seat[]
  host: string
  phase: 'lobby' | 'playing' | 'over'
  pile: Card[]
  discard: Card[]
  color: Color
  direction: number
  turn: string
  debt: number
  winner: string
  deadline: number
  event: string
  passes: number
  round: number
  owner: string
  locked: boolean
  custom: Card[]
  next: string
}
export type Action = {
  type: string
  card?: string
  color?: Color
  declare?: boolean
  target?: string
  rules?: Rules
  pin?: string
}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
export function settings(value: unknown): Rules {
  check(value && typeof value === 'object', 'Missing settings')
  const v = value as Rules
  const r = { ...defaults }
  for (const key of Object.keys(r) as (keyof Rules)[]) {
    check(typeof v[key] === typeof r[key], 'Invalid room settings')
    Object.assign(r, { [key]: v[key] })
  }
  r.name = r.name.trim()
  check(
    r.name &&
      r.name.length <= 32 &&
      Number.isInteger(r.max) &&
      r.max >= 2 &&
      r.max <= 8 &&
      [0, 15, 30, 45, 60, 90].includes(r.time) &&
      Number.isInteger(r.size) &&
      r.size >= 3 &&
      r.size <= 10 &&
      [0, 1, 2, 3].includes(r.penalty) &&
      [0, 1, 2, 3].includes(r.bonus),
    'Invalid room settings',
  )
  check(!r.powers || r.private, 'Powers require a private room')
  return r
}
export function makeDeck(expanded = false) {
  const cards: Card[] = []
  for (const color of [...colors, 'black'] as const)
    for (const face of faces) {
      const wild = face.startsWith('wild')
      const n = color === 'black' ? (wild ? 4 : expanded ? 1 : 0) : wild ? (expanded ? 1 : 0) : 2
      for (let i = 0; i < n; i++) cards.push({ id: color + '-' + face + '-' + i, color, face })
    }
  return cards
}
export function shuffle<T>(
  a: T[],
  rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296,
) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export function createMatch(rules: Rules): Match {
  return {
    rules,
    seats: [],
    host: '',
    phase: 'lobby',
    pile: shuffle(makeDeck(rules.expanded)),
    discard: [],
    color: 'blue',
    direction: 1,
    turn: '',
    debt: 0,
    winner: '',
    deadline: 0,
    event: '',
    passes: 0,
    round: 1,
    owner: '',
    locked: false,
    custom: [],
    next: '',
  }
}
export const top = (m: Match) => m.discard.at(-1)!
export const current = (m: Match) => m.seats.find((x) => x.id === m.turn)!
export function wild(c: Card) {
  return c.color === 'black' || c.face.startsWith('wild')
}
function penalty(c: Card) {
  return c.face === 'draw_2' ? 2 : c.face === 'wild_draw_4' ? 4 : 0
}
export function playable(m: Match, c: Card) {
  if (m.debt) return m.rules.stack && !!penalty(c)
  return wild(c) || c.color === m.color || c.face === top(m).face
}
function take(cards: Card[], id?: string) {
  const i = cards.findIndex((c) => c.id === id)
  check(i >= 0, 'Card no longer available')
  return cards.splice(i, 1)[0]
}
// A reserved card is not available for other seats. Keep it in place while
// replenishing the public pile, and never recycle the active discard.
export function replenish(m: Match) {
  if (m.discard.length > 1 && !m.pile.some((card) => card.id !== m.next))
    m.pile.unshift(...shuffle(m.discard.splice(0, m.discard.length - 1)))
}
// The selected draw stays in the pile but is reserved for one seat.
function draw(m: Match, p: Seat, n: number) {
  let count = 0
  for (let i = 0; i < n; i++) {
    if (m.next && p.id === m.owner) {
      p.hand.push(take(m.pile, m.next))
      m.next = ''
    } else {
      replenish(m)
      const j = m.pile.findLastIndex((c) => c.id !== m.next)
      if (j < 0) break
      p.hand.push(m.pile.splice(j, 1)[0])
    }
    replenish(m)
    count++
  }
  return count
}
export function timer(m: Match, now: number) {
  const s = !current(m).online && m.rules.auto ? 5 : m.rules.time
  m.deadline = s ? now + s * 1000 : 0
}
function advance(m: Match, now: number, steps = 1) {
  const n = m.seats.length
  m.turn = m.seats[(m.seats.indexOf(current(m)) + m.direction * steps + n * 2) % n].id
  timer(m, now)
}
function finish(m: Match, p: Seat) {
  m.phase = 'over'
  m.winner = p.id
  m.deadline = 0
  m.event = p.name + ' wins!'
  m.next = ''
}
function start(m: Match, now: number) {
  check(
    m.seats.length >= 2 && m.seats.every((p) => p.online),
    'All seats must be connected. Remove absent players first.',
  )
  check(
    m.seats.every((p) => p.id === m.host || p.ready),
    'Waiting for players to get ready',
  )
  m.phase = 'playing'
  const first = m.pile.find((c) => c.color !== 'black' && c.face.length === 1)!
  m.discard.push(take(m.pile, first.id))
  m.color = first.color as Color
  for (const p of m.seats) {
    if (p.id === m.owner) p.hand = m.custom.splice(0)
    draw(m, p, m.rules.size - p.hand.length)
  }
  m.turn = m.seats[(m.round - 1) % m.seats.length].id
  m.event = 'Round ' + m.round + ' begins'
  timer(m, now)
}
export const canUse = (m: Match, id: string) =>
  !!id && m.rules.private && m.rules.powers && m.owner === id && !m.locked
function power(m: Match, p: Seat, a: Action) {
  check(canUse(m, p.id), 'Access denied')
  if (a.type === 'lock' || a.type === 'reset') {
    if (a.type === 'lock') m.locked = true
    m.next = ''
    if (m.custom.length) {
      m.pile.push(...m.custom.splice(0))
      shuffle(m.pile)
    }
    return
  }
  if (m.phase === 'lobby') {
    if (a.type === 'remove') {
      m.pile.push(take(m.custom, a.card))
      shuffle(m.pile)
      return
    }
    check(a.type === 'add' && m.custom.length < m.rules.size, 'Starting hand full')
    m.custom.push(take(m.pile, a.card))
    return
  }
  check(m.phase === 'playing', 'Round has ended')
  replenish(m)
  if (a.type === 'next') {
    check(a.card === undefined || m.pile.some((c) => c.id === a.card), 'Card unavailable')
    m.next = a.card || ''
    replenish(m)
    return
  }
  if (a.type === 'remove') {
    check(p.hand.length > 1, 'Play your last card to win')
    m.pile.unshift(take(p.hand, a.card))
  } else {
    check(a.type === 'replace' || a.type === 'add', 'Unknown action')
    check(m.pile.length, 'No cards available to draw')
    if (a.type === 'replace')
      check(
        p.hand.some((c) => c.id === a.target),
        'Choose a card in your hand',
      )
    const card = take(m.pile, a.card)
    if (m.next === card.id) m.next = ''
    if (a.type === 'replace') m.pile.unshift(take(p.hand, a.target))
    p.hand.push(card)
    replenish(m)
  }
  m.passes = 0
}
// Apply to a detached snapshot. The caller commits it only on success.
export function rematch(m: Match) {
  const seats = m.seats.map((s) => ({ ...s, hand: [], tokens: 0, ready: false }))
  Object.assign(m, createMatch(m.rules), {
    seats,
    host: m.host,
    round: m.round + 1,
    owner: m.owner,
    locked: m.locked,
  })
}
export function act(m: Match, id: string, a: Action, now = Date.now()) {
  const p = m.seats.find((x) => x.id === id)
  check(p && p.online, 'Seat disconnected')
  const host = id === m.host
  if (a.type === 'rematch') {
    check(host && m.phase === 'over', 'Host only after a game')
    return rematch(m)
  }
  if (m.phase === 'lobby') {
    if (a.type === 'ready') {
      p.ready = !p.ready
      return
    }
    if (a.type === 'start') {
      check(host, 'Host only')
      return start(m, now)
    }
    if (a.type === 'kick') {
      check(host && id !== a.target, 'Host only')
      m.seats = m.seats.filter((x) => x.id !== a.target)
      if (m.owner === a.target) {
        m.custom = []
        m.pile = shuffle(makeDeck(m.rules.expanded))
        m.owner = ''
        m.locked = false
      }
      return
    }
    if (a.type === 'settings') {
      check(host, 'Host only')
      const rules = settings(a.rules)
      check(rules.max >= m.seats.length, 'Remove players before lowering the limit')
      if (!rules.powers) {
        m.owner = ''
        m.locked = false
      }
      if (!rules.powers || rules.size !== m.rules.size || rules.expanded !== m.rules.expanded) {
        m.custom = []
        m.pile = shuffle(makeDeck(rules.expanded))
      }
      m.rules = rules
      for (const s of m.seats) s.ready = false
      return
    }
  }
  if (['add', 'remove', 'next', 'replace', 'reset', 'lock'].includes(a.type)) return power(m, p, a)
  check(m.phase === 'playing' && m.turn === id, 'Wait for your turn')
  if (a.type === 'bonus') {
    check(!m.debt && p.tokens > 0 && m.rules.bonus, 'No bonus available')
    check(draw(m, p, m.rules.bonus), 'Draw pile empty')
    p.tokens--
    m.passes = 0
    m.event = p.name + ' used a Match Token'
    return
  }
  if (a.type === 'draw') {
    const n = draw(m, p, m.debt || 1)
    m.passes = n ? 0 : m.passes + 1
    m.event = p.name + (n ? ' drew ' + n : ' passed')
    m.debt = 0
    if (
      m.passes >= m.seats.length &&
      !m.pile.length &&
      !m.seats.some((s) => s.hand.some((c) => playable(m, c)))
    ) {
      finish(m, [...m.seats].sort((a, b) => a.hand.length - b.hand.length)[0])
      m.event = 'Stalemate · fewest cards wins'
      return
    }
    advance(m, now)
    return
  }
  check(a.type === 'play', 'Unknown action')
  const c = p.hand.find((c) => c.id === a.card)
  check(c && playable(m, c), 'That card cannot be played')
  if (wild(c)) check(a.color && colors.includes(a.color), 'Choose a color')
  take(p.hand, a.card)
  const earned =
    m.rules.bonus && c.face.length === 1 && c.face === top(m).face && c.color === m.color && p.tokens < 2
  if (earned) p.tokens++
  m.color = wild(c) ? a.color! : (c.color as Color)
  m.discard.push(c)
  m.passes = 0
  m.event = p.name + ' played ' + c.face.replaceAll('_', ' ') + (earned ? ' · +1 token' : '')
  if (!p.hand.length) return finish(m, p)
  if (p.hand.length === 1) {
    if (a.declare === true) m.event = p.name + ' called Last card!'
    else if (m.rules.penalty) m.event = p.name + ' forgot to call · drew ' + draw(m, p, m.rules.penalty)
  }
  if (c.face === 'reverse') m.direction *= -1
  m.debt += penalty(c)
  advance(m, now, c.face === 'skip' || (c.face === 'reverse' && m.seats.length === 2) ? 2 : 1)
  if (m.debt && !m.rules.stack) {
    const victim = current(m)
    m.event = victim.name + ' drew ' + draw(m, victim, m.debt)
    m.debt = 0
    advance(m, now)
  }
  replenish(m)
}
export function timeout(m: Match, now: number) {
  if (m.phase === 'playing' && m.deadline && now >= m.deadline) {
    const seat = current(m),
      online = seat.online
    seat.online = true
    act(m, seat.id, { type: 'draw' }, now)
    seat.online = online
  }
}
export function view(m: Match, id: string, open = false) {
  const me = m.seats.find((p) => p.id === id)!
  const access = canUse(m, id)
  return {
    me: id,
    rules: m.rules,
    phase: m.phase,
    host: m.host,
    turn: m.turn,
    round: m.round,
    winner: m.winner,
    deadline: m.deadline,
    event: m.event,
    color: m.color,
    direction: m.direction,
    debt: m.debt,
    top: top(m),
    count: m.pile.length + m.custom.length,
    seats: m.seats.map(({ id, name, avatar, ready, online, hand, tokens }) => ({
      id,
      name,
      avatar,
      ready,
      online,
      count: hand.length,
      tokens,
    })),
    hand: me.hand,
    legal:
      m.phase === 'playing' && m.turn === id
        ? me.hand.filter((c) => playable(m, c)).map((c) => c.id)
        : [],
    ...(access ? { access: true } : {}),
    ...(access && open
      ? {
          panel: {
            available: [...m.pile].sort((a, b) => a.id.localeCompare(b.id)),
            custom: m.custom,
            next: m.next,
            preview: m.pile
              .filter((c) => c.id !== m.next)
              .slice(-5)
              .reverse(),
            others: m.seats.filter((s) => s !== me).map((s) => ({ name: s.name, hand: s.hand })),
          },
        }
      : {}),
  }
}
export type View = ReturnType<typeof view>
