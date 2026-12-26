import { useState, useEffect } from 'react'
import { motion } from 'motion/react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Crown,
  Clock3,
  Lock,
  Share2,
  SlidersHorizontal,
  X,
  Plus,
  Trophy,
  Eye,
  EyeOff,
  Coins,
  RotateCcw,
} from 'lucide-react'
import { Avatar, Face, label } from './art'
import { colors, wild, type Card, type Rules, type View, type Action } from './game'

export function Toggle({
  value,
  label,
  onChange,
}: {
  value: boolean
  label: string
  onChange: (v: boolean) => void
}) {
  return (
    <button
      className="row toggle"
      role="switch"
      aria-checked={value}
      type="button"
      onClick={() => onChange(!value)}
    >
      {label}
      <span />
    </button>
  )
}
export function RuleForm({
  initial,
  edit,
  busy,
  save,
}: {
  initial: Rules
  edit?: boolean
  busy?: boolean
  save: (r: Rules) => void
}) {
  const [rules, set] = useState(initial)
  const select = (
    key: 'max' | 'size' | 'time' | 'penalty' | 'bonus',
    title: string,
    options: number[],
    suffix = '',
  ) => (
    <label>
      {title}
      <select
        className="field"
        value={rules[key]}
        onChange={(e) => set({ ...rules, [key]: +e.target.value })}
      >
        {options.map((n) => (
          <option key={n} value={n}>
            {n ? n + suffix : 'Off'}
          </option>
        ))}
      </select>
    </label>
  )
  const toggle = (key: 'private' | 'auto' | 'stack' | 'powers' | 'expanded', title: string) => (
    <Toggle
      value={rules[key]}
      label={title}
      onChange={(v) =>
        set({ ...rules, [key]: v, ...(key === 'private' && !v ? { powers: false } : {}) })
      }
    />
  )
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        save(rules)
      }}
    >
      <label>
        Room name
        <input
          required
          className="field"
          value={rules.name}
          maxLength={32}
          onChange={(e) => set({ ...rules, name: e.target.value })}
        />
      </label>
      <div className="grid grid-cols-2 gap-4">
        {select('max', 'Max players', [2, 3, 4, 5, 6, 7, 8])}
        {select('time', 'Turn timer', [0, 15, 30, 45, 60, 90], ' sec')}
        {select('size', 'Starting cards', [3, 4, 5, 6, 7, 8, 9, 10])}
        {select('penalty', 'Missed call', [0, 1, 2, 3], ' drawn')}
      </div>
      <div>
        {toggle('private', 'Private room')}
        <small>
          {rules.private
            ? 'Friends join by code or invitation link.'
            : 'Anyone can find this room in Join Game.'}
        </small>
      </div>
      {rules.private && (
        <div>
          {toggle('powers', 'Secret PIN powers')}
          <small>One player can privately change cards and see hands.</small>
        </div>
      )}
      <details>
        <summary>House rules</summary>
        <div className="stack mt-3">
          {toggle('stack', 'Stack draw penalties')}
          {toggle('auto', 'Auto-draw when offline')}
          {toggle('expanded', 'Expanded deck · all 75 designs')}
          {select('bonus', 'Match Token bonus draw', [0, 1, 2, 3], ' drawn')}
        </div>
      </details>
      <button className="btn primary" disabled={busy || !rules.name.trim()}>
        {edit ? <Check /> : <Plus />}
        {edit ? 'Save changes' : busy ? 'Creating…' : 'Create Room'}
      </button>
    </form>
  )
}
export function Guide() {
  return (
    <div className="guide stack">
      <p>
        <b>Empty your hand first.</b> Match the active color, number or action symbol. Tap the deck to
        draw one and end your turn.
      </p>
      <div className="example">
        {['red_7', 'yellow_7', 'yellow_skip', 'black_wild'].map((f) => (
          <img key={f} alt={f} src={'/cards/' + f + '.png'} />
        ))}
      </div>
      <p>
        <b>Change the flow.</b> Skip jumps a player. Reverse switches direction and gives you another
        turn in a two-player game. Wilds and all black cards let you choose a color.
      </p>
      <p>
        <b>Draw penalties.</b> +2 and Wild +4 make the next player draw and skip. With stacking, respond
        with either draw card to pass the total on, or draw it all.
      </p>
      <p>
        <b>Call “Last card!”</b> Toggle the call before playing your second-to-last card. Forgetting
        costs two cards by default.
      </p>
      <p>
        <b>Match Tokens.</b> Match both color and number to earn a token. Hold up to two. Spend one to
        draw extra cards and keep your turn, unless you owe a penalty.
      </p>
      <p>
        <b>Empty deck.</b> All discards except the top card are shuffled back in. Draw as many as are
        available. If nobody can play or draw for a full turn cycle, the smallest hand wins, with ties
        going to the earliest seat.
      </p>
      <p>
        <b>Secret PIN powers.</b> In enabled private rooms, the key opens PIN entry. One player can
        choose cards, preview draws and view opponents’ hands. Their identity stays private.
      </p>
    </div>
  )
}
type Props = { game: View; send: (a: Action) => void }
export function Lobby({
  game: g,
  code,
  send,
  configure,
}: Props & { code: string; configure: () => void }) {
  const r = g.rules,
    host = g.host === g.me,
    ready = g.seats.find((p) => p.id === g.me)?.ready
  const url = location.origin + '/?join=' + code
  const [message, msg] = useState('')
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      msg('Copied!')
    } catch {
      msg('Select the text to copy it manually.')
    }
    setTimeout(() => msg(''), 2500)
  }
  const start = g.seats.length >= 2 && g.seats.every((p) => p.online && (p.ready || p.id === g.host))
  return (
    <section className="panel box lobby stack">
      <div className="row">
        <div>
          <small>{r.private ? 'Private' : 'Public'} lobby</small>
          <h2>{r.name}</h2>
        </div>
        {host && (
          <button className="control" aria-label="Room settings" onClick={configure}>
            <SlidersHorizontal />
          </button>
        )}
      </div>
      <div className="invite">
        <div className="row">
          <span>Room code</span>
          <strong>{code}</strong>
          <button aria-label="Copy room code" onClick={() => void copy(code)}>
            <Copy />
          </button>
        </div>
        <div className="row">
          <input readOnly aria-label="Invitation link" value={url} onFocus={(e) => e.target.select()} />
          <button aria-label="Copy invitation link" onClick={() => void copy(url)}>
            <Copy />
          </button>
          {typeof navigator.share === 'function' && (
            <button
              aria-label="Share invitation"
              onClick={() => void navigator.share({ url, title: 'FlipRush' }).catch(() => {})}
            >
              <Share2 />
            </button>
          )}
        </div>
        <small aria-live="polite">{message}</small>
      </div>
      <div className="tags">
        {[
          r.size + ' cards',
          r.time ? r.time + ' sec' : 'No timer',
          r.stack ? 'Stacking' : 'No stacking',
          r.expanded ? 'Expanded' : 'Classic',
          r.auto ? 'Auto-draw' : 'Standard timer',
          r.penalty ? 'Missed call +' + r.penalty : 'No penalty',
          r.bonus ? 'Token +' + r.bonus : 'Tokens off',
        ].map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      {r.powers && (
        <p className="warning">
          Secret powers enabled · One player can privately change cards and see hands.
        </p>
      )}
      <h3>
        Players · {g.seats.length}/{r.max}
      </h3>
      <div>
        {g.seats.map((p) => (
          <div key={p.id} className="row person">
            <Avatar index={p.avatar} />
            <b className="grow truncate">
              {p.name}
              {p.id === g.me ? ' (you)' : ''}
            </b>
            {p.id === g.host && <Crown fill="#ffdb46" />}
            <small>
              {!p.online ? 'Offline' : p.id === g.host ? 'Host' : p.ready ? 'Ready' : 'Not ready'}
            </small>
            {host && p.id !== g.me && (
              <button
                className="mini"
                aria-label={'Remove ' + p.name}
                onClick={() => send({ type: 'kick', target: p.id })}
              >
                <X />
              </button>
            )}
          </div>
        ))}
        {r.max > g.seats.length && (
          <small className="block mt-2">
            {r.max - g.seats.length} open {r.max - g.seats.length === 1 ? 'seat' : 'seats'}
          </small>
        )}
      </div>
      <button
        className={'btn ' + (ready ? 'gold' : 'primary')}
        disabled={host && !start}
        onClick={() => send({ type: host ? 'start' : 'ready' })}
      >
        {host ? 'Start Game' : ready ? 'Cancel ready' : 'Ready up'}
      </button>
      {host && !start && <small className="text-center">Waiting for friends to join and ready up</small>}
    </section>
  )
}
function Countdown({ deadline, clock }: { deadline: number; clock: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  return (
    <span className="inline-flex items-center gap-1">
      <Clock3 size={17} />
      {Math.max(0, Math.ceil((deadline - now - clock) / 1000))}s
    </span>
  )
}
export function Table({ game: g, send, clock, leave }: Props & { clock: number; leave: () => void }) {
  const [declare, setDeclare] = useState(false),
    [colorCard, choose] = useState<Card>()
  const mine = g.turn === g.me,
    me = g.seats.find((p) => p.id === g.me)!,
    turn = g.seats.find((p) => p.id === g.turn),
    winner = g.seats.find((p) => p.id === g.winner)
  useEffect(() => {
    choose(undefined)
    setDeclare(false)
  }, [g.turn, g.top.id, g.hand.length])
  if (g.phase === 'over')
    return (
      <div className="panel box stack celebration">
        <Trophy size={68} fill="#ffdb46" />
        <Avatar index={winner!.avatar} />
        <h2>{g.winner === g.me ? 'You win!' : winner?.name + ' wins!'}</h2>
        <p>Round {g.round} complete</p>
        {g.event.startsWith('Stalemate') && <p>{g.event}</p>}
        {g.host === g.me ? (
          <button className="btn primary" onClick={() => send({ type: 'rematch' })}>
            <RotateCcw />
            Rematch
          </button>
        ) : (
          <p>Waiting for a rematch…</p>
        )}
        <button className="btn" onClick={leave}>
          Leave game
        </button>
      </div>
    )
  return (
    <section className="table stack">
      <div className="seats">
        {g.seats.map((p) => (
          <div key={p.id} className={'chip ' + (p.id === g.turn ? 'active' : '')}>
            <Avatar index={p.avatar} />
            <div>
              <b>{p.id === g.me ? 'You' : p.name}</b>
              <small>
                {p.count} cards{!p.online ? ' · offline' : ''}
              </small>
            </div>
          </div>
        ))}
      </div>
      <div className="board">
        <div className="turn" role="status">
          {g.direction === 1 ? <ArrowRight /> : <ArrowLeft />}{' '}
          {mine ? 'Your turn' : turn?.name + '’s turn'}{' '}
          {g.deadline > 0 && <Countdown deadline={g.deadline} clock={clock} />}
        </div>
        <div className="piles">
          <button disabled={!mine} onClick={() => send({ type: 'draw' })} aria-label="Draw card">
            <img className="face" alt="" src="/back.svg" />
            <span>{g.count ? 'Draw ' + (g.debt ? '+' + g.debt : '(' + g.count + ')') : 'Pass'}</span>
          </button>
          <div>
            <motion.div
              key={g.top.id}
              initial={{ scale: 0.8, rotate: 14 }}
              animate={{ scale: 1, rotate: 5 }}
            >
              <Face card={g.top} />
            </motion.div>
            <span>
              <i style={{ background: g.color }} />
              {g.color}
            </span>
          </div>
        </div>
        <p aria-live="polite">{g.event}</p>
        {colorCard && (
          <div className="colors">
            <h3>Choose a color</h3>
            <div>
              {colors.map((c) => (
                <button
                  key={c}
                  aria-label={c}
                  style={{ background: c }}
                  onClick={() => {
                    send({ type: 'play', card: colorCard.id, color: c, declare })
                    choose(undefined)
                  }}
                />
              ))}
            </div>
            <button onClick={() => choose(undefined)}>Cancel</button>
          </div>
        )}
      </div>
      <div className="row handTitle">
        <h3>Your hand · {me.count}</h3>
        {g.rules.bonus > 0 && (
          <button
            className="mini"
            disabled={!mine || !!g.debt || !me.tokens || !g.count}
            onClick={() => send({ type: 'bonus' })}
          >
            <Coins size={18} />
            {me.tokens} · Draw +{g.rules.bonus}
          </button>
        )}
        {me.count === 2 && (
          <button
            className={'mini ' + (declare ? 'gold' : '')}
            aria-pressed={declare}
            onClick={() => setDeclare(!declare)}
          >
            {declare && <Check size={18} />}Last card!
          </button>
        )}
      </div>
      <div className="hand">
        {g.hand.map((c) => (
          <motion.button
            key={c.id}
            initial={{ y: 12 }}
            animate={{ y: 0 }}
            whileHover={g.legal.includes(c.id) ? { y: -10 } : undefined}
            disabled={!g.legal.includes(c.id) || !!colorCard}
            onClick={() => (wild(c) ? choose(c) : send({ type: 'play', card: c.id, declare }))}
          >
            <Face card={c} />
          </motion.button>
        ))}
      </div>
    </section>
  )
}
export function Powers({ game: g, send }: Props) {
  const panel = g.panel!,
    lobby = g.phase === 'lobby',
    cards = lobby ? panel.custom : g.hand
  const [mode, setMode] = useState('add'),
    [target, setTarget] = useState(''),
    [filter, setFilter] = useState('All'),
    [search, setSearch] = useState(''),
    [reveal, setReveal] = useState(false)
  const next = panel.available.find((c) => c.id === panel.next)
  const deck = panel.available.filter(
    (c, i, a) =>
      a.findIndex((d) => d.color === c.color && c.face === d.face) === i &&
      (filter === 'All' ||
        (filter === 'Numbers'
          ? c.face.length === 1
          : filter === 'Actions'
            ? c.face.length > 1 && !wild(c)
            : wild(c))) &&
      (label(c) + ' ' + c.face.replaceAll('_', ' ')).includes(search.trim().toLowerCase()),
  )
  const selection = mode === 'replace' && !lobby
  const strip = (hand: Card[]) => (
    <div className="strip">
      {hand.map((c) => (
        <Face key={c.id} card={c} />
      ))}
    </div>
  )
  return (
    <div className="stack private">
      <div className="row">
        <button className="mini" onClick={() => send({ type: 'reset' })}>
          <RotateCcw size={16} />
          Reset
        </button>
        <button className="mini" onClick={() => send({ type: 'lock' })}>
          <Lock size={16} />
          Lock panel
        </button>
      </div>
      {lobby ? (
        <p>
          Starting hand · {cards.length}/{g.rules.size}. Empty slots fill randomly when the game starts.
          Tap a chosen card to return it.
        </p>
      ) : (
        <>
          <div className="tabs">
            {['add', 'replace', 'remove', 'next'].map((m) => (
              <button
                key={m}
                aria-pressed={mode === m}
                onClick={() => {
                  setMode(m)
                  setTarget('')
                }}
              >
                {m === 'next' ? 'Next draw' : m}
              </button>
            ))}
          </div>
          <p>
            {mode === 'remove'
              ? 'Tap a card in your hand to return it.'
              : selection
                ? 'Select a card in your hand, then its replacement.'
                : mode === 'next'
                  ? 'Choose a card for your next draw.'
                  : 'Pick an available card to add to your hand.'}
          </p>
        </>
      )}
      <div className="strip">
        {cards.map((c) => (
          <button
            key={c.id}
            disabled={!lobby && !selection && mode !== 'remove'}
            className={c.id === target ? 'selected' : ''}
            onClick={() => (selection ? setTarget(c.id) : send({ type: 'remove', card: c.id }))}
          >
            <Face card={c} />
          </button>
        ))}
      </div>
      {next && (
        <div className="row">
          <b>Next draw · {label(next)}</b>
          <button className="mini" onClick={() => send({ type: 'next' })}>
            Cancel draw
          </button>
        </div>
      )}
      {(lobby || mode !== 'remove') && (
        <>
          <input
            className="field"
            type="search"
            placeholder="Search color, number or action"
            aria-label="Search cards"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="tabs">
            {['All', 'Numbers', 'Actions', 'Wilds'].map((c) => (
              <button key={c} aria-pressed={filter === c} onClick={() => setFilter(c)}>
                {c}
              </button>
            ))}
          </div>
          <div className="picker">
            {deck.map((c) => (
              <button
                key={c.id}
                disabled={
                  selection ? !cards.some((c) => c.id === target) : lobby && cards.length >= g.rules.size
                }
                onClick={() => {
                  send({ type: lobby ? 'add' : mode, card: c.id, target })
                  setTarget('')
                }}
              >
                <Face card={c} />
              </button>
            ))}
            {!deck.length && <p>No matches</p>}
          </div>
        </>
      )}
      {!lobby && (
        <>
          <b>Upcoming cards · top first</b>
          {strip(panel.preview)}
          <button className="mini" onClick={() => setReveal(!reveal)}>
            {reveal ? <EyeOff /> : <Eye />}
            {reveal ? 'Hide hands' : 'Reveal hands'}
          </button>
          {reveal &&
            panel.others.map((p, i) => (
              <div key={i}>
                <b>{p.name}</b>
                {strip(p.hand)}
              </div>
            ))}
        </>
      )}
    </div>
  )
}
