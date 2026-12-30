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
  mixed: boolean
  finalStack: boolean
  unoGrace: boolean
  chatBubbles: boolean
  auto: boolean
  powers: boolean
  penalty: number
  bonus: number
  expanded: boolean
}
export type PublicRules = Omit<Rules, 'powers'>
export const defaults: Rules = {
  name: 'Game night',
  max: 4,
  private: true,
  time: 30,
  size: 7,
  stack: true,
  mixed: false,
  finalStack: true,
  unoGrace: true,
  chatBubbles: true,
  auto: true,
  powers: false,
  penalty: 2,
  bonus: 1,
  expanded: false,
}
export type Seat = {
  id: string
  chatAfter?: number
  name: string
  avatar: number
  ready: boolean
  online: boolean
  away: number
  hand: Card[]
  tokens: number
  owed?: number
}
export type Match = {
  rules: Rules
  seats: Seat[]
  host: string
  phase: 'lobby' | 'dealing' | 'preparing' | 'playing' | 'over'
  pile: Card[]
  discard: Card[]
  color: Color
  direction: number
  turn: string
  uno: string
  debt: number
  drawing: boolean
  winner: string
  finishers: string[]
  revision: number
  turnNumber: number
  turnBegan: number
  startedAt: number
  endedAt: number
  recycled: number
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
  target?: string
  revision?: number
  round?: number
  rules?: PublicRules
  pin?: string
}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
export function settings(value: unknown): Rules {
  check(value && typeof value === 'object', 'Missing settings')
  const { mixed, finalStack, unoGrace, chatBubbles } = defaults
  const v = { mixed, finalStack, unoGrace, chatBubbles, ...value } as Rules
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
    uno: '',
    debt: 0,
    drawing: false,
    winner: '',
    finishers: [],
    revision: 0,
    turnBegan: 0,
    turnNumber: 0,
    startedAt: 0,
    endedAt: 0,
    recycled: 0,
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
  if (m.debt)
    return !m.drawing && m.rules.stack && !!penalty(c) && (m.rules.mixed || c.face === top(m).face)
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
  if (m.discard.length > 1 && !m.pile.some((card) => card.id !== m.next)) {
    m.recycled++
    m.pile.unshift(...shuffle(m.discard.splice(0, m.discard.length - 1)))
  }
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
export const dealStep = 190
// Leave a few frames for the final landing before the preparation clock starts.
export const dealSettle = 80
export const preparationMs = 10000
export const penaltySeconds = 30
export const unoGraceMs = 3000
function catchAt(m: Match) {
  return m.uno && m.rules.unoGrace ? m.turnBegan + unoGraceMs : 0
}
function deadline(m: Match, now: number) {
  const seconds = m.rules.time || (m.debt ? penaltySeconds : 0)
  m.deadline = seconds ? now + seconds * 1000 : 0
}
export function timer(m: Match, now: number) {
  m.turnBegan = now
  m.turnNumber++
  deadline(m, now)
}
export function due(m: Match) {
  const seat = current(m)
  if (m.phase === 'playing' && seat && !seat.online && (m.rules.auto || m.debt)) {
    return Math.min(m.deadline || Infinity, Math.max(m.turnBegan, seat.away) + (m.debt ? 15000 : 5000))
  }
  return m.deadline
}
function advance(m: Match, now: number, steps = 1) {
  const n = m.seats.length
  m.turn = m.seats[(m.seats.indexOf(current(m)) + m.direction * steps + n * 2) % n].id
  const next = current(m)
  m.drawing = !!next.owed
  m.debt += next.owed || 0
  next.owed = 0
  timer(m, now)
}
function finish(m: Match, p: Seat, now: number) {
  m.endedAt = now
  for (const seat of m.seats) seat.ready = false
  m.phase = 'over'
  m.winner = p.id
  m.finishers = []
  m.uno = ''
  m.debt = 0
  m.drawing = false
  for (const seat of m.seats) seat.owed = 0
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
  m.phase = 'dealing'
  m.deadline = now + 300 + dealSettle + dealStep * m.seats.length * m.rules.size
  m.revision++
  const first = m.pile.find((c) => c.color !== 'black' && c.face.length === 1)!
  m.discard.push(take(m.pile, first.id))
  m.color = first.color as Color
  for (let i = 0; i < m.rules.size; i++)
    for (const p of m.seats) {
      if (p.id === m.owner && m.custom.length) p.hand.push(m.custom.shift()!)
      else draw(m, p, 1)
    }
  m.event = 'Dealing'
}
function reveal(m: Match) {
  m.startedAt = m.deadline
  m.phase = 'playing'
  m.revision++
  m.turn = m.seats[(m.round - 1) % m.seats.length].id
  m.event = 'Round ' + m.round + ' begins'
  timer(m, m.startedAt)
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
  if (a.type === 'prepare') {
    check(m.phase === 'preparing', 'Preparation finished')
    const index = p.hand.findIndex((c) => c.id === a.target)
    check(index >= 0, 'Choose a starting card')
    const replacement = take(m.pile, a.card)
    m.pile.unshift(p.hand[index])
    p.hand[index] = replacement
    return
  }
  check(m.phase === 'playing', 'Round is not active')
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
    if (a.type === 'replace') {
      const index = p.hand.findIndex((c) => c.id === a.target)
      m.pile.unshift(p.hand[index])
      p.hand[index] = card
    } else p.hand.push(card)
    replenish(m)
  }
  m.passes = 0
  if (m.uno === p.id && p.hand.length !== 1) m.uno = ''
}
// This race belongs to the last play, independent of whose turn it is now.
function resolveUno(m: Match, p: Seat, a: Action, now: number) {
  const target = m.seats.find((s) => s.id === m.uno)
  check(m.phase === 'playing' && target && target.hand.length === 1, 'UNO is no longer open')
  if (a.type === 'callUno') {
    check(target === p, 'Only the player with one card can call UNO')
    m.event = p.name + ' called UNO!'
  } else {
    check(target !== p && m.rules.penalty > 0, 'You cannot report this player')
    check(now >= catchAt(m), 'Give the player time to call UNO.')
    const count = draw(m, target, m.rules.penalty)
    m.event = p.name + ' caught ' + target.name + ' · ' + count + ' drawn'
  }
  m.uno = ''
  m.revision++
}
// Apply to a detached snapshot. The caller commits it only on success.
export function rematch(m: Match) {
  const seats = m.seats.map((s) => ({ ...s, hand: [], tokens: 0, owed: 0, ready: false }))
  Object.assign(m, createMatch(m.rules), {
    seats,
    host: m.host,
    round: m.round + 1,
    revision: m.revision + 1,
    owner: m.owner,
    locked: m.locked,
  })
}
export function act(m: Match, id: string, a: Action, now = Date.now()) {
  const p = m.seats.find((x) => x.id === id)
  check(p && p.online, 'Seat disconnected')
  const host = id === m.host
  if (m.phase === 'over' && a.type === 'again') {
    if (!host) {
      p.ready = true
      return
    }
    check(
      m.seats.every((s) => s.online),
      'Return to the lobby to remove offline players',
    )
    rematch(m)
    for (const seat of m.seats) seat.ready = true
    return start(m, now)
  }
  if (a.type === 'rematch') {
    check(m.phase === 'over', 'Round is still active')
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
  if (['add', 'remove', 'next', 'replace', 'reset', 'lock', 'prepare'].includes(a.type))
    return power(m, p, a)
  if (a.type === 'callUno' || a.type === 'catchUno') return resolveUno(m, p, a, now)
  check(m.phase === 'playing' && m.turn === id, 'Wait for your turn')
  if (a.type === 'bonus') {
    check(!m.debt && p.tokens > 0 && m.rules.bonus, 'No bonus available')
    check(draw(m, p, m.rules.bonus), 'Draw pile empty')
    m.uno = ''
    m.revision++
    p.tokens--
    m.passes = 0
    m.event = p.name + ' used a Match Token'
    return
  }
  if (a.type === 'draw') return drawOne(m, p, now)
  check(a.type === 'play', 'Unknown action')
  const c = p.hand.find((c) => c.id === a.card)
  check(c && playable(m, c), 'That card cannot be played')
  if (wild(c)) check(a.color && colors.includes(a.color), 'Choose a color')
  m.revision++
  take(p.hand, a.card)
  const earned =
    m.rules.bonus && c.face.length === 1 && c.face === top(m).face && c.color === m.color && p.tokens < 2
  if (earned) p.tokens++
  m.color = wild(c) ? a.color! : (c.color as Color)
  m.discard.push(c)
  m.passes = 0
  m.event = p.name + ' played ' + c.face.replaceAll('_', ' ') + (earned ? ' · +1 token' : '')
  if (!p.hand.length) {
    if (!penalty(c) || !m.rules.stack || !m.rules.finalStack) return finish(m, p, now)
    m.finishers.push(p.id)
    m.event = p.name + ' is out of cards · Resolve the stack'
  }
  m.uno = p.hand.length === 1 ? p.id : ''
  if (m.uno) m.event = p.name + ' has one card left'
  if (c.face === 'reverse') m.direction *= -1
  m.debt += penalty(c)
  advance(m, now, c.face === 'skip' || (c.face === 'reverse' && m.seats.length === 2) ? 2 : 1)
  replenish(m)
}
function drawOne(m: Match, p: Seat, now: number) {
  m.uno = ''
  m.revision++
  const n = draw(m, p, 1)
  m.passes = n ? 0 : m.passes + 1
  m.event = p.name + (n ? ' drew ' + n : ' passed')
  if (n && m.debt > 1 && m.pile.some((c) => c.id !== m.next || p.id === m.owner)) {
    m.debt--
    m.drawing = true
    deadline(m, now)
    return
  }
  // As with a bonus, an exhausted deck limits the penalty to the available cards.
  m.debt = 0
  m.drawing = false
  endDrawTurn(m, now)
}
function endDrawTurn(m: Match, now: number) {
  // Multiple players can go out in one chain. A returned stack can put cards
  // back in a finisher's hand, so check them in play order only after payment.
  for (const id of m.finishers) {
    const player = m.seats.find((s) => s.id === id)
    if (player && !player.hand.length) return finish(m, player, now)
  }
  m.finishers = []
  if (
    m.passes >= m.seats.length &&
    !m.pile.length &&
    !m.seats.some((s) => s.hand.some((c) => playable(m, c)))
  ) {
    finish(m, [...m.seats].sort((a, b) => a.hand.length - b.hand.length)[0], now)
    m.event = 'Stalemate · fewest cards wins'
    return
  }
  advance(m, now)
}
export function timeout(m: Match, now: number) {
  if (m.phase === 'dealing' && now >= m.deadline) {
    m.phase = 'preparing'
    m.deadline += preparationMs
    m.revision++
    m.event = 'Get ready'
  }
  if (m.phase === 'preparing' && now >= m.deadline) reveal(m)
  if (m.phase === 'playing' && due(m) && now >= due(m)) {
    const seat = current(m)
    if (!m.debt && !seat.online && m.rules.auto && (!m.deadline || now < m.deadline))
      return drawOne(m, seat, now)
    // A final penalty cannot be deferred past the end of the round.
    if (m.finishers.length) {
      const count = draw(m, seat, m.debt)
      m.event = seat.name + ' timed out · ' + count + ' drawn'
      m.debt = 0
      m.drawing = false
      m.uno = ''
      m.revision++
      return endDrawTurn(m, now)
    }
    // Expiry forfeits this turn. Unpaid cards follow the seat and can no longer be stacked.
    m.uno = ''
    seat.owed = m.debt
    m.event = seat.name + (m.debt ? ' still owes ' + m.debt : ' timed out')
    m.debt = 0
    m.revision++
    m.passes++
    endDrawTurn(m, now)
  }
}
export function view(m: Match, id: string, open = false) {
  const me = m.seats.find((p) => p.id === id)!
  const access = canUse(m, id)
  const { powers: _, ...rules } = m.rules
  const preparing = m.phase === 'preparing'
  return {
    me: id,
    rules,
    revision: m.revision,
    turnNumber: m.turnNumber,
    startedAt: m.startedAt,
    endedAt: m.endedAt,
    recycled: m.recycled,
    phase: m.phase,
    host: m.host,
    turn: m.turn,
    uno: m.uno,
    catchAt: catchAt(m),
    round: m.round,
    winner: m.winner,
    deadline: due(m),
    event: m.event,
    color: m.color,
    direction: m.direction,
    debt: m.debt,
    finalStack: m.finishers.length > 0,
    drawing: m.drawing,
    depth: Math.min(2, Math.max(0, m.discard.length - 1)),
    top: top(m),
    count: m.pile.length + m.custom.length,
    seats: m.seats.map(({ id, name, avatar, ready, online, hand, tokens, owed }) => ({
      id,
      name,
      avatar,
      ready,
      online,
      count: hand.length,
      tokens,
      owed: owed || 0,
    })),
    hand: preparing || m.phase === 'dealing' ? [] : me.hand,
    legal:
      m.phase === 'playing' && m.turn === id
        ? me.hand.filter((c) => playable(m, c)).map((c) => c.id)
        : [],
    ...(access ? { access: true } : {}),
    ...(access && open && m.phase !== 'dealing'
      ? {
          panel: {
            available: [...m.pile].sort((a, b) => a.id.localeCompare(b.id)),
            custom: preparing ? me.hand : m.custom,
            next: m.next,
            preview: m.pile
              .filter((c) => c.id !== m.next)
              .slice(-5)
              .reverse(),
            others: preparing
              ? []
              : m.seats.filter((s) => s !== me).map((s) => ({ name: s.name, hand: s.hand })),
          },
        }
      : {}),
  }
}
export type View = ReturnType<typeof view>
