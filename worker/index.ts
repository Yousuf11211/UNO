import { DurableObject } from 'cloudflare:workers'
import { chatHistoryLimit, chatLimit, type ChatMessage } from '../src/chat'
import {
  act,
  check,
  canUse,
  createMatch,
  settings,
  timeout,
  shuffle,
  due,
  penaltySeconds,
  rematch,
  view,
  type Match,
  type Action,
} from '../src/game'

interface Env {
  ROOMS: DurableObjectNamespace<Room>
  HUB: DurableObjectNamespace<Hub>
  CHEAT_PIN?: string
  PRIVATE_CONTROLS?: string
}
type Listing = { code: string; name: string; count: number; max: number; expires: number }
type Data = { m: Match; code: string; keys: Record<string, string>; expires: number; listed: boolean }
type Session = {
  id: string
  ip: string
  open: boolean
  window: number
  messages: number
  chat?: boolean
}
const ttl = 6 * 3600_000
const error = (message: string, status = 400) => Response.json({ error: message }, { status })
const reason = (e: unknown) => (e instanceof Error ? e.message : 'Invalid request')
const ipOf = (r: Request) => r.headers.get('CF-Connecting-IP') || 'local'
const directory = (env: Env) => env.HUB.getByName('public')

export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url)
    if (url.pathname === '/api/health') return Response.json({ ok: true })
    if (url.pathname === '/api/public' && req.method === 'GET')
      return Response.json(await directory(env).list(), { headers: { 'Cache-Control': 'no-store' } })
    if (req.headers.get('Origin') !== url.origin) return error('Invalid origin', 403)
    const code = url.pathname.match(/^\/api\/room\/(\d{6})$/)?.[1]
    const create = url.pathname === '/api/create'
    if (!create && !code) return error('Room does not exist', 404)
    if (code && req.headers.get('Upgrade')?.toLowerCase() === 'websocket')
      return env.ROOMS.getByName(code).fetch(req)
    if (
      req.method !== 'POST' ||
      !req.headers.get('Content-Type')?.startsWith('application/json') ||
      Number(req.headers.get('Content-Length') ?? Infinity) > 2048
    )
      return error('Invalid request')
    const body = await req.text()
    for (let i = 0; i < 8; i++) {
      const key = code ?? String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))
      if (create && key === env.CHEAT_PIN) continue
      const res = await env.ROOMS.getByName(key).fetch(url.origin + '/api/room/' + key, {
        method: 'POST',
        body,
        headers: { cookie: req.headers.get('cookie') ?? '', create: String(create) },
      })
      if (res.status !== 409) return res
    }
    return error('Could not allocate a room. Try again.', 503)
  },
} satisfies ExportedHandler<Env>

// RPC only. Each client address has one durable PIN attempt window across rooms.
export class Hub extends DurableObject<Env> {
  async update(item: Listing, listed: boolean) {
    if (listed) await this.ctx.storage.put(item.code, item)
    else await this.ctx.storage.delete(item.code)
  }
  async list() {
    const rows = await this.ctx.storage.list<Listing>()
    const visible = []
    for (const item of rows.values()) {
      if (item.expires > Date.now()) visible.push(item)
      else await this.ctx.storage.delete(item.code)
    }
    return visible.slice(-50)
  }
  async verify(pin: string) {
    const now = Date.now()
    const previous = await this.ctx.storage.get<{ until: number; n: number }>('limit')
    const limit = previous && previous.until > now ? previous : { until: now + 60000, n: 0 }
    if (limit.n >= 5) return 'Too many attempts. Wait a minute.'
    const secret = this.env.CHEAT_PIN
    const bytes = new TextEncoder()
    if (
      typeof pin !== 'string' ||
      !/^\d{6}$/.test(pin) ||
      !secret ||
      !/^\d{6}$/.test(secret) ||
      !crypto.subtle.timingSafeEqual(bytes.encode(pin), bytes.encode(secret))
    ) {
      limit.n++
      await this.ctx.storage.put('limit', limit)
      await this.ctx.storage.setAlarm(limit.until)
      return 'Invalid access code'
    }
    return ''
  }
  async alarm() {
    await this.ctx.storage.deleteAll()
  }
}

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, data TEXT)')
    ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY, sender TEXT, name TEXT, avatar INTEGER, text TEXT, sent INTEGER)',
    )
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }
  read() {
    const row = this.ctx.storage.sql
      .exec<{ data: string | null }>('SELECT data FROM room WHERE id=1')
      .toArray()[0]
    if (!row) return undefined
    if (!row.data) return null
    const d = JSON.parse(row.data) as Data
    // Existing SQLite rooms can survive upgrades in the middle of a round.
    d.m.revision ??= 0
    d.m.uno ??= ''
    d.m.turnNumber ??= 0
    d.m.turnBegan ??= Date.now()
    d.m.startedAt ??= 0
    d.m.endedAt ??= 0
    d.m.recycled ??= 0
    d.m.rules.mixed ??= true
    d.m.rules.finalStack ??= false
    d.m.rules.unoGrace ??= true
    d.m.rules.chatBubbles ??= true
    d.m.finishers ??= []
    d.m.drawing ??= false
    if (d.m.debt && !d.m.deadline && d.m.phase === 'playing')
      d.m.deadline = d.m.turnBegan + penaltySeconds * 1000
    if (d.m.rules.powers && !this.enabled()) {
      d.m.rules.powers = false
      d.m.owner = ''
      d.m.next = ''
      if (d.m.custom.length) {
        d.m.pile.push(...d.m.custom.splice(0))
        shuffle(d.m.pile)
      }
    }
    return d
  }
  save(d: Data, refresh = true, listing = false) {
    const { m, code } = d
    const now = Date.now()
    if (refresh) d.expires = now + ttl
    const listed = !m.rules.private && m.phase === 'lobby' && m.seats.some((s) => s.online)
    if (listed !== d.listed || (listing && listed)) {
      d.listed = listed
      this.ctx.waitUntil(
        directory(this.env).update(
          { code, name: m.rules.name, count: m.seats.length, max: m.rules.max, expires: d.expires },
          listed,
        ),
      )
    }
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO room VALUES (1,?)', JSON.stringify(d))
    const absent = m.seats.find((p) => p.id === m.host && !p.online)
    const transfer = absent && m.seats.some((p) => p.online) ? absent.away + 30000 : Infinity
    void this.ctx.storage.setAlarm(
      Math.min(
        d.expires,
        transfer,
        (m.phase === 'dealing' || m.phase === 'preparing' || m.seats.some((p) => p.online)) && due(m)
          ? due(m)
          : Infinity,
      ),
    )
  }
  publish(d: Data, only?: WebSocket) {
    for (const ws of only ? [only] : this.ctx.getWebSockets()) {
      const s = ws.deserializeAttachment() as Session
      if (!d.keys[s.id]) {
        if (ws.readyState === 1) ws.close(4003, 'Removed from room')
        continue
      }
      if (s.open && (!canUse(d.m, s.id) || d.m.phase === 'over' || d.m.phase === 'dealing')) {
        s.open = false
        ws.serializeAttachment(s)
      }
      if (ws.readyState === 1)
        ws.send(JSON.stringify({ state: view(d.m, s.id, s.open), now: Date.now() }))
    }
  }
  chat(ws: WebSocket, s: Session, d: Data, action: { type: string; text?: unknown }) {
    const seat = d.m.seats.find((p) => p.id === s.id)
    check(seat?.online, 'Seat disconnected')
    const sql = this.ctx.storage.sql
    // Only clients that requested history understand standalone chat frames.
    if (action.type === 'chatHistory') {
      s.chat = true
      ws.serializeAttachment(s)
      const history = sql
        .exec<ChatMessage>('SELECT * FROM chat WHERE id > ? ORDER BY id', seat.chatAfter ?? 0)
        .toArray()
      ws.send(JSON.stringify({ history }))
      return
    }
    check(s.chat, 'Reconnect to chat')
    const text = typeof action.text === 'string' ? action.text.trim() : ''
    check(text && text.length <= chatLimit, 'Send between 1 and ' + chatLimit + ' characters.')
    const now = Date.now()
    const recent = sql
      .exec<{ n: number }>(
        'SELECT count(*) AS n FROM chat WHERE sender = ? AND sent > ?',
        s.id,
        now - 10000,
      )
      .one()
    check(recent.n < 5, 'Slow down a little. Try again in a few seconds.')
    const chat = sql
      .exec<ChatMessage>(
        'INSERT INTO chat (sender, name, avatar, text, sent) VALUES (?, ?, ?, ?, ?) RETURNING *',
        seat.id,
        seat.name,
        seat.avatar,
        text,
        now,
      )
      .one()
    sql.exec('DELETE FROM chat WHERE id <= ?', chat.id - chatHistoryLimit)
    this.save(d, true, true)
    const frame = JSON.stringify({ chat })
    for (const peer of this.ctx.getWebSockets()) {
      const session = peer.deserializeAttachment() as Session
      if (session.chat && d.keys[session.id] && peer.readyState === 1) peer.send(frame)
    }
  }
  enabled() {
    return this.env.PRIVATE_CONTROLS !== 'off' && /^\d{6}$/.test(this.env.CHEAT_PIN ?? '')
  }
  roomSettings(input: unknown, previous?: Match['rules']) {
    check(input && typeof input === 'object', 'Invalid room settings')
    const r = input as Record<string, unknown>
    const enabled = this.enabled()
    return settings({ ...r, powers: !!r.private && enabled && (!previous?.private || previous.powers) })
  }
  async fetch(req: Request) {
    const code = new URL(req.url).pathname.split('/').pop()!
    const isSocket = req.headers.get('Upgrade')?.toLowerCase() === 'websocket'
    const create = !isSocket && req.headers.get('create') === 'true'
    const body = isSocket ? {} : await req.json<Record<string, unknown>>().catch(() => null)
    try {
      let d = this.read()
      if (!isSocket) check(body, 'Invalid request')
      if (create) {
        if (d) return error('In use', 409)
        const rules = this.roomSettings(body!.rules)
        d = { m: createMatch(rules), code, keys: {}, expires: Date.now() + ttl, listed: false }
      }
      if (d === undefined) return error('Room does not exist', 404)
      if (!d || d.expires <= Date.now()) return error('Room has expired', 410)
      const { m } = d
      const key = req.headers.get('cookie')?.match(/(?:^|;\s*)seat=([\w-]+)/)?.[1]
      let seat = m.seats.find((p) => d.keys[p.id] === key)
      if (isSocket) {
        if (!seat) return error('Seat unavailable', 403)
        const { id } = seat
        for (const old of this.ctx.getWebSockets(id)) old.close(4001, 'Seat opened in another tab')
        const pair = new WebSocketPair()
        const ws = pair[1]
        this.ctx.acceptWebSocket(ws, [id])
        ws.serializeAttachment({ id, ip: ipOf(req), open: false, window: 0, messages: 0 })
        timeout(m, Date.now())
        seat.online = true
        seat.away = 0
        this.save(d, true, true)
        this.publish(d)
        return new Response(null, { status: 101, webSocket: pair[0] })
      }
      if (!seat) {
        check(!body!.resume, 'Your seat is no longer available')
        check(m.phase === 'lobby', 'Game has already started')
        check(m.seats.length < m.rules.max, 'Room is full')
        const { name, avatar } = body!
        check(typeof name === 'string' && name.trim() && name.length <= 18, 'Enter a nickname')
        check(
          typeof avatar === 'number' && Number.isInteger(avatar) && avatar >= 0 && avatar < 8,
          'Invalid avatar',
        )
        const id = crypto.randomUUID()
        seat = {
          id,
          chatAfter: this.ctx.storage.sql
            .exec<{ id: number }>('SELECT coalesce(max(id), 0) AS id FROM chat')
            .one().id,
          name: name.trim(),
          avatar,
          online: false,
          away: Date.now(),
          hand: [],
          tokens: 0,
          ready: false,
        }
        m.seats.push(seat)
        d.keys[id] = crypto.randomUUID()
        if (create) m.host = id
        this.save(d, true, true)
        this.publish(d)
      }
      const path = '/api/room/' + code
      const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : ''
      return Response.json(
        { code },
        {
          headers: {
            'Set-Cookie':
              'seat=' +
              d.keys[seat.id] +
              '; Path=' +
              path +
              '; HttpOnly; SameSite=Strict; Max-Age=86400' +
              secure,
            'Cache-Control': 'no-store',
          },
        },
      )
    } catch (e) {
      return error(reason(e))
    }
  }
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const s = ws.deserializeAttachment() as Session
    try {
      check(typeof raw === 'string' && raw.length < 2048, 'Invalid message')
      if (Date.now() - s.window > 1000) {
        s.window = Date.now()
        s.messages = 0
      }
      s.messages++
      ws.serializeAttachment(s)
      if (s.messages > 20) {
        ws.close(4008, 'Slow down')
        return
      }
      const a = JSON.parse(raw) as Action
      check(a && typeof a.type === 'string', 'Invalid action')
      let d = this.read()
      check(d && d.keys[s.id] && ws.readyState === 1 && d.expires > Date.now(), 'Room or seat expired')
      if (a.type === 'chatHistory' || a.type === 'chat') {
        try {
          this.chat(ws, s, d, a)
        } catch (e) {
          ws.send(JSON.stringify({ chatError: reason(e) }))
        }
        return
      }
      if (a.type === 'unlock') {
        check(d.m.rules.private && d.m.rules.powers && d.m.phase !== 'dealing', 'Access denied')
        const msg = await this.env.HUB.getByName('pin:' + s.ip).verify(a.pin ?? '')
        check(!msg, msg)
        // Reload after RPC so concurrent attempts cannot both claim the seat.
        d = this.read()
        check(
          d &&
            d.keys[s.id] &&
            d.m.rules.private &&
            d.m.rules.powers &&
            d.m.phase !== 'dealing' &&
            ws.readyState === 1,
          'Access denied',
        )
        check(!d.m.owner || d.m.owner === s.id, 'Access unavailable')
        d.m.owner = s.id
        d.m.locked = false
        s.open = true
        ws.serializeAttachment(s)
        this.save(d)
        this.publish(d, ws)
        return
      }
      const m = d.m
      if (m.phase === 'over') s.open = false
      if (a.type === 'open' || a.type === 'hide') {
        check(canUse(m, s.id), 'Access denied')
        s.open = a.type === 'open'
        ws.serializeAttachment(s)
        this.publish(d, ws)
        return
      }
      const now = Date.now()
      if (due(m) && now >= due(m)) {
        timeout(m, now)
        this.save(d, false)
        this.publish(d)
        return
      }
      if (a.type === 'settings') a.rules = this.roomSettings(a.rules, m.rules)
      if (['play', 'draw', 'bonus', 'prepare', 'callUno', 'catchUno'].includes(a.type)) {
        check(
          a.round === m.round && a.revision === m.revision,
          'The game updated before this action arrived. Check the current turn and try again.',
        )
      }
      if (a.type === 'leave' && (m.phase === 'lobby' || m.phase === 'over')) {
        m.seats = m.seats.filter((p) => p.id !== s.id)
        if (m.host === s.id) m.host = m.seats.find((p) => p.online)?.id ?? m.seats[0]?.id ?? ''
        if (m.owner === s.id) {
          m.owner = ''
          m.locked = false
          m.pile.push(...m.custom.splice(0))
        }
        if (!m.seats.length) d.expires = now
        if (m.phase === 'over' && m.seats.length) rematch(m)
      } else act(m, s.id, a, now)
      for (const id of Object.keys(d.keys)) if (!m.seats.some((p) => p.id === id)) delete d.keys[id]
      this.save(d, !!m.seats.length, true)
      const privateOnly =
        ['reset', 'replace', 'lock', 'prepare'].includes(a.type) ||
        (['add', 'remove'].includes(a.type) && m.phase === 'lobby')
      this.publish(d, privateOnly ? ws : undefined)
    } catch (e) {
      if (ws.readyState === 1) ws.send(JSON.stringify({ error: reason(e) }))
    }
  }
  webSocketClose(ws: WebSocket, code: number) {
    if (ws.readyState < 3) ws.close(code === 1000 ? 1000 : 1001)
    const s = ws.deserializeAttachment() as Session
    if (this.ctx.getWebSockets(s.id).some((other) => other !== ws && other.readyState === 1)) return
    const d = this.read()
    const p = d?.m.seats.find((x) => x.id === s.id)
    if (!d || !p) return
    p.online = false
    p.away = Date.now()
    p.ready = false
    this.save(d, false, true)
    this.publish(d)
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws, 1001)
  }
  async alarm() {
    const d = this.read()
    if (!d) return
    const now = Date.now()
    if (d.expires <= now) {
      for (const ws of this.ctx.getWebSockets()) ws.close(4004, 'Room expired')
      this.ctx.storage.sql.exec('UPDATE room SET data=NULL')
      this.ctx.storage.sql.exec('DELETE FROM chat')
      if (d.listed)
        await directory(this.env).update({ code: d.code, name: '', count: 0, max: 0, expires: 0 }, false)
      return
    }
    const m = d.m
    const host = m.seats.find((p) => p.id === m.host)
    const online = m.seats.find((p) => p.online)
    if (host && !host.online && now - host.away >= 30000 && online) m.host = online.id
    if (online || m.phase === 'dealing' || m.phase === 'preparing') timeout(m, now)
    this.save(d, false)
    this.publish(d)
  }
}
