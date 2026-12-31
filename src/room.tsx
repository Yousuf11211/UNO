import { useState } from 'react'
import { Countdown } from './table'
import {
  Check,
  Copy,
  Crown,
  Lock,
  Share2,
  SlidersHorizontal,
  X,
  Plus,
  Eye,
  EyeOff,
  RotateCcw,
} from 'lucide-react'
import { Face, label } from './art'
import { PlayerAvatar } from './room-chat'
import {
  colors,
  wild,
  unoGraceMs,
  type Card,
  type PublicRules as Rules,
  type View,
  type Action,
} from './game'

const graceSeconds = unoGraceMs / 1000
const graceDuration = graceSeconds + (graceSeconds === 1 ? ' second' : ' seconds')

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
            {n ? n + suffix : key === 'time' ? 'Unlimited' : 'Off'}
          </option>
        ))}
      </select>
    </label>
  )
  const toggle = (
    key: 'private' | 'auto' | 'stack' | 'mixed' | 'expanded' | 'finalStack' | 'unoGrace' | 'chatBubbles',
    title: string,
  ) => <Toggle value={rules[key]} label={title} onChange={(v) => set({ ...rules, [key]: v })} />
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
      <details>
        <summary>House rules</summary>
        <div className="stack mt-3">
          {toggle('stack', 'Stack draw penalties')}
          {rules.stack && toggle('mixed', 'Mix +2 and +4 when stacking')}
          {rules.stack && toggle('finalStack', 'Allow stacking on a final +2 or +4')}
          {!!rules.penalty && toggle('unoGrace', 'Give players ' + graceDuration + ' to call UNO')}
          {toggle('chatBubbles', 'Show chat bubbles above avatars')}
          {toggle('auto', 'Auto-draw ordinary cards when offline')}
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
        <b>Empty your hand first.</b> Match the active color, number or action symbol. Drag a card to the
        discard pile. With a keyboard, press Enter to select and P to confirm. Tap the deck to draw one
        and end your turn.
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
        <b>Draw penalties.</b> Tap DRAW once per card. The last draw ends your turn. If stacking is on,
        play the same draw symbol to pass the total along. Mixed stacking allows either +2 or +4. Your
        first draw commits you to the penalty. By default, stack +2 on +2 and +4 on +4.
      </p>
      <p>
        <b>Last card.</b> With final-card stacking on, a last +2 or +4 keeps the round open. If the stack
        comes back to you, draw the total. Once the penalty is paid, the first player who still has no
        cards wins. A timeout automatically draws the remaining final penalty.
      </p>
      <p>
        <b>Time limits.</b> A timeout skips your turn. Unpaid cards carry over to your next turn and
        cannot be stacked. Each draw resets the timer. With no turn timer, penalties still have a
        30-second limit. Offline auto-draw applies only to ordinary turns.
      </p>
      <p>
        <b>Call UNO</b> when you have one card left. By default, you get {graceDuration} before anyone
        can tap <b>Forgot to say UNO</b>. You can still call after that until someone catches you. A
        catch costs two cards by default. The next play, draw or timeout closes the chance.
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
              onClick={() => void navigator.share({ url, title: 'UNO' }).catch(() => {})}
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
          r.stack ? (r.mixed ? 'Mixed stacking' : 'Same-symbol stacking') : 'No stacking',
          ...(r.stack && r.finalStack ? ['Final-card stacking'] : []),
          ...(r.penalty && r.unoGrace ? [graceSeconds + ' sec UNO protection'] : []),
          r.expanded ? 'Expanded' : 'Classic',
          r.auto ? 'Auto-draw' : 'Standard timer',
          r.penalty ? 'Missed call +' + r.penalty : 'No penalty',
          r.bonus ? 'Token +' + r.bonus : 'Tokens off',
        ].map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      <h3>
        Players · {g.seats.length}/{r.max}
      </h3>
      <div>
        {g.seats.map((p) => (
          <div key={p.id} className="row person">
            <PlayerAvatar player={p} />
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
export function Powers({ game: g, send, clock }: Props & { clock: number }) {
  const panel = g.panel!,
    lobby = g.phase === 'lobby',
    preparing = g.phase === 'preparing',
    cards = lobby || preparing ? panel.custom : g.hand
  const [mode, setMode] = useState(preparing ? 'replace' : 'add'),
    [hue, setHue] = useState(''),
    [target, setTarget] = useState(preparing ? cards[0]?.id : ''),
    [filter, setFilter] = useState('All'),
    [search, setSearch] = useState(''),
    [reveal, setReveal] = useState(false)
  const next = panel.available.find((c) => c.id === panel.next)
  const deck = panel.available.filter(
    (c, i, a) =>
      (!hue || c.color === hue) &&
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
        <button className="mini" disabled={preparing} onClick={() => send({ type: 'reset' })}>
          <RotateCcw size={16} />
          Reset
        </button>
        <button className="mini" onClick={() => send({ type: 'lock' })}>
          <Lock size={16} />
          Lock panel
        </button>
      </div>
      {preparing ? (
        <div className="row">
          <b>Starting hand · Select a slot, then its card</b>
          <Countdown clock={clock} deadline={g.deadline} seconds={10} />
        </div>
      ) : lobby ? (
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
                  setTarget(
                    preparing
                      ? cards[(cards.findIndex((c) => c.id === target) + 1) % cards.length].id
                      : '',
                  )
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
          <div className="tabs hues">
            {['', ...colors, 'black'].map((c) => (
              <button
                key={c}
                aria-label={c || 'Any color'}
                aria-pressed={hue === c}
                onClick={() => setHue(c)}
              >
                {c ? <i style={{ background: c }} /> : 'Any'}
              </button>
            ))}
          </div>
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
                  send({ type: preparing ? 'prepare' : lobby ? 'add' : mode, card: c.id, target })
                  setTarget(
                    preparing
                      ? cards[(cards.findIndex((c) => c.id === target) + 1) % cards.length].id
                      : '',
                  )
                }}
              >
                <Face card={c} />
              </button>
            ))}
            {!deck.length && <p>No matches</p>}
          </div>
        </>
      )}
      {!lobby && !preparing && (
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
