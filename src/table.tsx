import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import {
  Check,
  ChevronsDown,
  Coins,
  Grid2X2,
  RotateCcw,
  RotateCw,
  ArrowDownUp,
  Trophy,
  WifiOff,
  X,
  Layers,
} from 'lucide-react'
import { Face, cardBack } from './art'
import { PlayerAvatar } from './room-chat'
import { colors, wild, penaltySeconds, type Card, type View, type Action } from './game'
import { Hand, type Order } from './hand'
import { useTableView } from './presentation'
import './table.css'

export function Countdown({
  deadline,
  clock,
  seconds,
}: {
  deadline: number
  clock: number
  seconds: number
}) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const tick = () => set(Date.now())
    tick()
    const t = setInterval(tick, 200)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [deadline])
  const ms = Math.max(0, deadline - now - clock),
    n = Math.ceil(ms / 1000),
    fraction = Math.min(1, ms / 1000 / seconds)
  const color = fraction > 0.5 ? '#4bf5ab' : fraction > 0.22 ? '#ffda45' : '#ff625f'
  return (
    <span className="clock" role="timer" aria-label={n + ' seconds'}>
      <svg viewBox="0 0 40 40">
        <circle
          cx="20"
          cy="20"
          r="17"
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          pathLength="100"
          strokeDasharray={fraction * 100 + ' 100'}
        />
      </svg>
      <motion.b key={n} initial={{ scale: 1.2 }} animate={{ scale: 1 }}>
        {n}
      </motion.b>
    </span>
  )
}
type Player = View['seats'][number]
function UnoActions({
  g,
  clock,
  enabled,
  send,
}: {
  g: View
  clock: number
  enabled: boolean
  send: (a: Action) => void
}) {
  const [now, setNow] = useState(Date.now)
  const mine = g.uno === g.me
  const delay = g.uno && !mine && g.rules.penalty ? g.catchAt : 0
  useEffect(() => {
    if (!delay) return
    let timer = 0
    function tick() {
      const current = Date.now()
      setNow(current)
      const remaining = delay - current - clock
      if (remaining > 0) timer = window.setTimeout(tick, Math.min(remaining, 200))
    }
    tick()
    return () => clearTimeout(timer)
  }, [delay, clock])
  const wait = delay ? Math.max(0, Math.ceil((delay - now - clock) / 1000)) : 0
  return (
    <div className="unoActions" role="group" aria-label="UNO calls">
      <button disabled={!enabled || !mine} onClick={() => send({ type: 'callUno' })}>
        Call UNO
      </button>
      <button
        aria-label="Forgot to say UNO"
        disabled={!enabled || mine || !g.rules.penalty || wait > 0}
        onClick={() => send({ type: 'catchUno' })}
      >
        {wait ? 'Catch in ' + wait + 's' : 'Forgot to say UNO'}
      </button>
    </div>
  )
}
function Seat({ p, g, clock, local = false }: { p: Player; g: View; clock: number; local?: boolean }) {
  const order =
    ((g.seats.indexOf(p) - g.seats.findIndex((s) => s.id === g.me) + g.seats.length) % g.seats.length) -
    1
  const nLeft = Math.ceil((g.seats.length - 1) / 2)
  const left = order < nLeft
  const pos = left ? 1 - (order + 0.5) / nLeft : (order - nLeft + 0.5) / (g.seats.length - 1 - nLeft)
  const active = g.turn === p.id && g.phase === 'playing',
    n = Math.min(7, p.count)
  return (
    <div
      style={
        local ? undefined : ({ '--sx': left ? '13%' : '87%', '--sy': pos * 100 + '%' } as CSSProperties)
      }
      data-seat={p.id}
      className={
        'seat ' + (local ? 'local ' : '') + (active ? 'active ' : '') + (!p.online ? 'offline' : '')
      }
    >
      <div className="identity">
        <div className="portraitFrame">
          <PlayerAvatar player={p} />
          <i aria-label={p.online ? 'Online' : 'Offline'} />
        </div>
        <div className="who">
          <strong title={p.name}>{local ? 'You' : p.name}</strong>
          <span>
            {!p.online ? <WifiOff size={14} /> : <Layers size={13} />}
            <motion.b key={p.count} initial={{ scale: 1.4 }} animate={{ scale: 1 }}>
              {p.count}
            </motion.b>{' '}
            {!p.online ? 'offline' : p.count === 1 ? 'card' : 'cards'}
            {p.owed > 0 && <em>+{p.owed}</em>}
          </span>
        </div>
        {active && g.deadline > 0 && (
          <Countdown deadline={g.deadline} clock={clock} seconds={g.rules.time || penaltySeconds} />
        )}
      </div>
      {!local && (
        <div className="miniFan" aria-hidden="true">
          {Array.from({ length: n }, (_, i) => (
            <img
              key={i}
              draggable={false}
              alt=""
              src={cardBack}
              style={{
                transform:
                  'rotate(' +
                  (i - (n - 1) / 2) * 7 +
                  'deg) translateY(' +
                  Math.abs(i - (n - 1) / 2) * 1.3 +
                  'px)',
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
function Opponents({ g, clock }: { g: View; clock: number }) {
  const i = g.seats.findIndex((p) => p.id === g.me)
  const others = [...g.seats.slice(i + 1), ...g.seats.slice(0, i)]
  const side = others.length >= 6 ? 2 : others.length >= 3 ? 1 : 0
  const groups = [
    others.slice(0, side).reverse(),
    others.slice(side, others.length - side),
    others.slice(others.length - side),
  ]
  return groups.map((group, j) => (
    <div key={j} className={'opponents ' + ['leftSeats', 'farSeats', 'rightSeats'][j]}>
      {group.map((p) => (
        <Seat key={p.id} g={g} p={p} clock={clock} />
      ))}
    </div>
  ))
}
function Victory({ g, send, reduce }: { g: View; send: (a: Action) => void; reduce: boolean }) {
  const winner = g.seats.find((p) => p.id === g.winner)!,
    mine = g.me === winner.id
  const [show, setShow] = useState(true)
  const t = Math.max(0, Math.floor((g.endedAt - g.startedAt) / 1000))
  const waiting = g.me !== g.host && g.seats.find((s) => s.id === g.me)?.ready
  return (
    <div className="results">
      {show && !reduce && (
        <div className="confetti" aria-hidden="true">
          {Array.from({ length: 52 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 37) % 100) + '%',
                background: ['#ffdc46', '#ff637d', '#8b60fb', '#2fceff', '#42e8a0'][i % 5],
                animationDelay: (i % 13) * 0.06 + 's',
                animationDuration: 1.8 + (i % 5) * 0.2 + 's',
              }}
            />
          ))}
        </div>
      )}
      <motion.div
        initial={{ opacity: 0, scale: 0.89 }}
        animate={{ opacity: 1, scale: 1 }}
        className="panel box resultCard"
      >
        {show && (
          <button
            className="mini dismiss"
            aria-label="Dismiss celebration"
            onClick={() => setShow(false)}
          >
            <X size={16} />
          </button>
        )}
        {show && (
          <motion.div
            animate={reduce ? {} : { rotate: [-15, 10, -5, 0], scale: [0.65, 1.1, 1] }}
            transition={{ duration: 0.7 }}
          >
            <Trophy className="cup" size={64} fill="#ffdb46" />
          </motion.div>
        )}
        <h2>{mine ? 'YOU WIN!' : winner.name + ' Wins!'}</h2>
        <p>
          Round {g.round} · {Math.floor(t / 60)}m {t % 60}s
        </p>
        {g.event.startsWith('Stalemate') && <p>{g.event}</p>}
        <div className="standings">
          {[...g.seats]
            .sort((a, b) => Number(b.id === g.winner) - Number(a.id === g.winner) || a.count - b.count)
            .map((p) => (
              <div key={p.id}>
                <PlayerAvatar player={p} />
                <b>{p.name}</b>
                {p.id === g.winner ? <Trophy size={16} /> : p.ready ? <Check size={16} /> : null}
                <span>{p.count} left</span>
              </div>
            ))}
        </div>
        <button className="btn primary" disabled={waiting} onClick={() => send({ type: 'again' })}>
          <RotateCcw />
          {waiting ? 'Waiting for host' : 'Play Again'}
        </button>
        <button className="btn" onClick={() => send({ type: 'rematch' })}>
          Return to Lobby
        </button>
      </motion.div>
    </div>
  )
}
type TableProps = {
  game: View
  send: (a: Action) => void
  clock: number
  connected: boolean
  reduce: boolean
  blocked: boolean
}
export function Table({ game, send, clock, connected, reduce, blocked }: TableProps) {
  const [colorCard, choose] = useState<Card>()
  const [sort, order] = useState<Order>('Dealt'),
    [expanded, expand] = useState(false)
  const [feedback, aim] = useState('')
  const touchChoice = useRef<number | null>(null)
  const drop = useRef<HTMLDivElement>(null),
    table = useRef<HTMLElement>(null)
  const reduced = useReducedMotion() || reduce
  const { display: g, pending, origin } = useTableView(game, table, clock, reduced, connected, sort)
  const dealing = g.phase === 'dealing'
  const prep = dealing || g.phase === 'preparing',
    mine = g.phase === 'playing' && g.me === g.turn
  const me = g.seats.find((p) => p.id === g.me)!,
    turn = g.seats.find((p) => p.id === g.turn)
  useEffect(() => {
    choose(undefined)
  }, [g.turnNumber, me.count])
  useEffect(() => {
    if (colorCard && !g.hand.some((c) => c.id === colorCard.id)) choose(undefined)
  }, [g.hand])
  function commitColor(color: (typeof colors)[number]) {
    if (!colorCard || pending || !mine || !connected) return
    send({ type: 'play', card: colorCard.id, color })
    choose(undefined)
  }
  function play(c: Card, rect?: DOMRect) {
    if (pending || !mine || !connected || !g.legal.includes(c.id)) return
    origin.current = rect && !wild(c) ? { id: c.id, rect } : null
    if (wild(c)) {
      choose(c)
      return
    }
    send({ type: 'play', card: c.id })
  }
  if (g.phase === 'over') return <Victory g={g} send={send} reduce={reduced} />
  const unoOpen = !!g.uno && !pending && connected && !blocked && !colorCard
  const effect = (
    { reverse: 'Reverse', skip: 'Skip!', draw_2: '+2', wild_draw_4: '+4' } as Record<string, string>
  )[g.top.face]
  const direction = g.direction === 1 ? 'Clockwise' : 'Counterclockwise'
  const drawHint = g.legal.length ? 'Stack or tap DRAW' : 'Tap once per card'
  const finalHint = g.legal.length ? 'Stack or draw to finish' : 'Final stack · Tap DRAW'
  return (
    <section
      ref={table}
      className={
        'arena ' + (expanded ? 'expanded ' : '') + (prep ? 'preparing ' : '') + (mine ? 'myTurn' : '')
      }
      data-phase={g.phase}
      data-round={g.round}
    >
      <div className="felt">
        <Opponents g={g} clock={clock} />
        <div className="centerPlay">
          {prep ? (
            <div className="readyIn">
              {dealing ? (
                'Dealing…'
              ) : (
                <>
                  <Countdown deadline={g.deadline} clock={clock} seconds={10} />
                  Get ready
                </>
              )}
            </div>
          ) : (
            <motion.div
              key={g.turnNumber}
              className="turn"
              role="status"
              initial={{ scale: 0.8, opacity: 0.4 }}
              animate={{ scale: [1.08, 1], opacity: 1 }}
            >
              {mine ? 'YOUR TURN' : turn?.name + '’s Turn'}
            </motion.div>
          )}
          <div className="piles">
            <svg
              key={'path' + g.direction}
              className={'orbit ' + (g.direction === 1 ? 'cw' : 'ccw')}
              aria-hidden="true"
              viewBox="0 0 500 210"
              fill="none"
            >
              <path
                d="M190 12C-48 30 -40 185 190 198M310 12C548 30 540 185 310 198"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path
                d="M180 4C-65 30 -57 188 180 206M320 4C565 30 557 188 320 206"
                stroke="currentColor"
                strokeDasharray="3 6"
              />
              <path
                d="m15 111 9-14 10 14m-19 11 9-14 10 14m431-34 10 14 10-14m-20 11 10 14 10-14"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div
              className={'flow ' + (g.direction === 1 ? 'cw' : 'ccw')}
              title={direction}
              aria-label={direction}
              key={g.direction}
            >
              {g.direction === 1 ? <RotateCw /> : <RotateCcw />}
            </div>
            <button
              className="drawStack"
              disabled={pending || !mine || !!colorCard || !connected}
              aria-label={g.debt ? 'DRAW ' + g.debt : 'Draw card'}
              onClick={() => send({ type: 'draw' })}
            >
              <img key={'deck-' + g.recycled} draggable={false} className="face" alt="" src={cardBack} />
              <span key={'debt-' + g.debt} className={g.debt ? 'debt' : ''}>
                {g.debt ? 'DRAW ' + g.debt : g.count ? 'Draw (' + g.count + ')' : 'Pass'}
              </span>
            </button>
            <div className={'discard ' + feedback} ref={drop} aria-label="Discard pile">
              {Array.from({ length: g.depth }, (_, i) => (
                <i key={i} aria-hidden="true" className="underCard" />
              ))}
              <div className="topCard">
                {prep ? <img className="face" src={cardBack} alt="" /> : <Face card={g.top} />}
              </div>
              {!prep && (
                <span key={g.color} className="activeColor">
                  <i className={g.color} />
                  {g.color}
                </span>
              )}
              {effect && !prep && (
                <strong className="actionFx" key={g.top.id}>
                  {effect}
                </strong>
              )}
            </div>
          </div>
          <p className="eventLine" aria-live="polite">
            {dealing
              ? 'One card per player'
              : prep
                ? 'Cards reveal together'
                : mine && g.debt
                  ? g.finalStack
                    ? finalHint
                    : drawHint
                  : g.event}
          </p>
        </div>
      </div>
      <div className="handBar">
        <Seat p={me} local g={g} clock={clock} />
        <UnoActions g={g} clock={clock} enabled={unoOpen} send={send} />
        <div className="tools">
          {g.rules.bonus > 0 && !prep && (
            <button
              className="tokens"
              title={'Spend a Match Token to draw ' + g.rules.bonus}
              aria-label={'Tokens ' + me.tokens + ' · Draw ' + g.rules.bonus}
              disabled={pending || !mine || !!g.debt || !me.tokens || !g.count || !connected}
              onClick={() => send({ type: 'bonus' })}
            >
              <Coins />
              {me.tokens}
            </button>
          )}
          <label className="sort">
            <ArrowDownUp />
            <span>{sort === 'Dealt' ? 'Sort' : sort}</span>
            <select aria-label="Sort hand" value={sort} onChange={(e) => order(e.target.value as Order)}>
              {['Dealt', 'Color', 'Number', 'Action'].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <button
            aria-label={expanded ? 'Collapse hand' : 'Expand hand'}
            aria-pressed={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? <ChevronsDown /> : <Grid2X2 />}
          </button>
        </div>
      </div>
      <Hand
        g={g}
        expanded={expanded}
        sort={sort}
        expand={() => expand(true)}
        feedback={aim}
        play={play}
        drop={drop}
        blocked={pending || blocked || !connected || prep || !!colorCard}
        reduce={reduced}
      />
      {colorCard && (
        <div
          className="chooseColor"
          role="dialog"
          aria-label="Choose a color"
          onKeyDown={(e) => {
            if (e.key === 'Escape') choose(undefined)
          }}
        >
          <div className="panel">
            <div className="row">
              <h2>Choose a color</h2>
              <button className="mini" aria-label="Cancel" onClick={() => choose(undefined)}>
                <X />
              </button>
            </div>
            <div className="swatches">
              {colors.map((color, i) => (
                <button
                  key={color}
                  autoFocus={!i}
                  className={color}
                  aria-label={color}
                  onPointerDown={(e) => {
                    if (e.pointerType === 'touch') touchChoice.current = e.pointerId
                  }}
                  onPointerCancel={() => {
                    touchChoice.current = null
                  }}
                  onPointerUp={(e) => {
                    if (
                      touchChoice.current === e.pointerId &&
                      e.currentTarget === document.elementFromPoint(e.clientX, e.clientY)
                    ) {
                      e.preventDefault()
                      commitColor(color)
                    }
                    touchChoice.current = null
                  }}
                  onClick={() => commitColor(color)}
                >
                  {color}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
