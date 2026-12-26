import {
  useLayoutEffect,
  useState,
  useRef,
  useEffect,
  type RefObject,
  type PointerEvent as ReactPointer,
  type CSSProperties,
} from 'react'
import { Face, label, cardBack } from './art'
import { colors, faces, type Card, type View } from './game'

export type Order = 'Dealt' | 'Color' | 'Number' | 'Action'
export function ordered(cards: Card[], sort: Order) {
  if (sort === 'Dealt') return cards
  const rank = (c: Card) => {
    const color = [...colors, 'black'].indexOf(c.color),
      face = faces.indexOf(c.face)
    return sort === 'Color'
      ? color * 16 + face
      : (sort === 'Action' && face < 10 ? face + 16 : face) * 5 + color
  }
  return [...cards].sort((a, b) => rank(a) - rank(b))
}
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
// Each exposed corner has its own hit rectangle. The visual layer never masks a neighbor's hit area.
export function layout(width: number, height: number, count: number, expanded: boolean) {
  const ratio = 1507 / 965
  let w = expanded
    ? clamp(Math.floor((width - 30) / 4), 62, 100)
    : clamp(Math.floor((height - 8) / ratio), 52, 124)
  const capacity = (w: number) =>
    Math.max(1, Math.floor((width - w) / Math.max(27, Math.round(w * 0.3))) + 1)
  let columns = expanded ? Math.max(1, Math.floor((width + 9) / (w + 9))) : capacity(w)
  if (!expanded && count > columns) {
    // Prefer the largest readable card that leaves a 32px corner in every row.
    const minimum = Math.min(w, 62)
    for (; w > minimum; w -= 1) {
      const requiredRows = Math.ceil(count / capacity(w))
      if (w * ratio + (requiredRows - 1) * 32 <= height - 4) break
    }
    columns = capacity(w)
  }
  const h = w * ratio
  const rows = expanded
    ? Math.ceil(count / columns)
    : Math.max(1, Math.min(Math.ceil(count / columns), 1 + Math.floor((height - h) / 32)))
  const shown = Math.min(count, rows * columns)
  const perRow = Math.max(1, expanded ? columns : Math.ceil(shown / rows))
  const stepY = expanded ? h + 10 : Math.min(h * 0.6, (height - h) / Math.max(1, rows - 1))
  const y0 = expanded ? 0 : Math.max(0, (height - h - stepY * (rows - 1)) / 2)
  const slots = Array.from({ length: shown }, (_, i) => {
    const r = Math.floor(i / perRow),
      n = Math.min(perRow, shown - r * perRow),
      col = i % perRow
    const dx = Math.min(w + 9, (width - w) / Math.max(1, n - 1))
    const x = (width - w - (n - 1) * dx) / 2 + dx * col
    return {
      x,
      y: y0 + stepY * r,
      w,
      h,
      hitW: col === n - 1 ? w : Math.min(w, dx),
      hitH: r === rows - 1 ? h : Math.min(h, stepY),
    }
  })
  return { slots, total: expanded ? rows * (h + 10) : height }
}
const symbols: Record<string, string> = {
  skip: '⊘',
  reverse: '⇄',
  draw_2: '+2',
  wild: '◆',
  wild_draw_4: '+4',
}
type Feedback = 'valid' | 'invalid' | 'aim' | ''
type Gesture = {
  id: number
  card: Card
  from: DOMRect
  button: HTMLButtonElement
  x: number
  y: number
  ghost?: HTMLElement
}
type HandProps = {
  g: View
  sort: Order
  expanded: boolean
  expand: () => void
  drop: RefObject<HTMLDivElement | null>
  feedback: (value: Feedback) => void
  play: (c: Card, rect?: DOMRect) => void
  blocked: boolean
  reduce: boolean
}
export function Hand({ g, sort, expanded, expand, drop, feedback, play, blocked, reduce }: HandProps) {
  const prep = g.phase === 'preparing'
  const count = g.seats.find((p) => p.id === g.me)!.count
  const cards = ordered(g.hand, sort)
  const area = useRef<HTMLDivElement>(null),
    gesture = useRef<Gesture | null>(null)
  const [size, resize] = useState({ w: 0, h: 0 })
  const [selected, select] = useState(''),
    [hover, setHover] = useState('')
  const [dragging, drag] = useState('')
  const prevPhase = useRef(g.phase)
  const revealing = prevPhase.current === 'preparing' && !prep
  useEffect(() => {
    prevPhase.current = g.phase
  }, [g.phase])
  useLayoutEffect(() => {
    const el = area.current!
    const observe = new ResizeObserver(() => resize({ w: el.clientWidth - 10, h: el.clientHeight - 6 }))
    observe.observe(el)
    return () => observe.disconnect()
  }, [])
  const { slots, total } = layout(size.w - (expanded ? 32 : 0), size.h, count, expanded)
  const extra = count - slots.length
  function cancel(animate = true) {
    const active = gesture.current
    gesture.current = null
    if (!active) return
    const ghost = active.ghost
    if (ghost) {
      if (animate && !reduce) {
        const { left, top } = active.from
        ghost.animate(
          [
            { transform: ghost.style.transform },
            { transform: 'translate3d(' + left + 'px,' + top + 'px,0)', opacity: 0.35 },
          ],
          { duration: 190, easing: 'ease-out' },
        ).onfinish = () => ghost.remove()
      } else ghost.remove()
    }
    if (active.button.hasPointerCapture(active.id)) active.button.releasePointerCapture(active.id)
    drag('')
    feedback('')
  }
  useLayoutEffect(() => {
    cancel()
    select('')
    setHover('')
    return () => cancel(false)
  }, [g.revision, g.phase, blocked, sort, expanded, size.w, size.h])
  useEffect(() => {
    const clear = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.handCard')) select('')
    }
    const abort = () => cancel()
    window.addEventListener('pointerdown', clear)
    window.addEventListener('blur', abort)
    document.addEventListener('visibilitychange', abort)
    return () => {
      window.removeEventListener('pointerdown', clear)
      window.removeEventListener('blur', abort)
      document.removeEventListener('visibilitychange', abort)
    }
  }, [])
  function begin(e: ReactPointer<HTMLButtonElement>, card: Card) {
    if (blocked || gesture.current || !e.isPrimary || e.button !== 0) return
    const button = e.currentTarget
    button.setPointerCapture(e.pointerId)
    gesture.current = {
      button,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      card,
      from: button.querySelector('.cardArt')!.getBoundingClientRect(),
    }
  }
  function inside(x: number, y: number) {
    const box = drop.current!.getBoundingClientRect()
    const pad = Math.min(25, box.width * 0.3)
    return x >= box.left - pad && x <= box.right + pad && y >= box.top - pad && y <= box.bottom + pad
  }
  function move(e: ReactPointer) {
    const active = gesture.current
    if (!active || e.pointerId !== active.id) return
    const { from, button, card } = active,
      x = e.clientX,
      y = e.clientY
    if (!active.ghost) {
      if (Math.hypot(x - active.x, y - active.y) < (e.pointerType === 'mouse' ? 6 : 11)) return
      const node = button.querySelector('.cardArt')!.cloneNode(true) as HTMLElement
      node.className = 'movingCard'
      node.setAttribute('aria-hidden', 'true')
      node.style.width = from.width + 'px'
      document.body.append(node)
      active.ghost = node
      drag(card.id)
      select('')
      setHover('')
    }
    active.ghost.style.transform =
      'translate3d(' + (x - from.width * 0.5) + 'px,' + (y - from.height * 0.62) + 'px,0) rotate(5deg)'
    feedback(g.legal.includes(card.id) ? (inside(x, y) ? 'valid' : 'aim') : 'invalid')
  }
  function release(e: ReactPointer) {
    const active = gesture.current
    if (!active || active.id !== e.pointerId) return
    const c = active.card
    if (!active.ghost) {
      select((old) => (old === c.id ? '' : c.id))
      cancel(false)
      return
    }
    const valid = !blocked && g.legal.includes(c.id) && inside(e.clientX, e.clientY)
    const rect = active.ghost.getBoundingClientRect()
    cancel(!valid)
    if (valid) play(c, rect)
  }
  return (
    <div className={'hand ' + (expanded ? 'gridView' : '')} ref={area} aria-label="Your hand">
      <div className="cardLayout" style={{ height: total, marginInline: expanded ? 21 : 5 }}>
        {size.w > 0 &&
          slots.map(({ x, y, w, h, hitW, hitH }, i) => {
            const card = cards[i]
            const id = card?.id ?? 'back' + i
            const raised = (hover || selected) === id && !dragging
            const legal = g.legal.includes(id)
            const style = {
              transform: 'translate3d(' + x + 'px,' + y + 'px,0)',
              width: hitW,
              height: hitH,
              zIndex: raised ? 200 : i + 1,
              '--cw': w + 'px',
              '--ch': h + 'px',
              '--delay': i * 35 + 'ms',
            } as CSSProperties
            if (extra && i === slots.length - 1)
              return (
                <button
                  key="more"
                  className="handCard more"
                  style={style}
                  onClick={expand}
                  aria-label="View all cards"
                >
                  +{extra + 1}
                </button>
              )
            if (!card)
              return (
                <div key={id} style={style} className="handCard">
                  <img className="cardArt" src={cardBack} alt="Face down" />
                </div>
              )
            return (
              <button
                key={id}
                style={style}
                className={
                  'handCard ' +
                  (legal ? 'legal ' : '') +
                  (raised ? 'raised ' : '') +
                  (dragging === id ? 'dragSource ' : '') +
                  (revealing ? 'flipIn ' : '') +
                  (g.turn === g.me && !legal ? 'unplayable' : '')
                }
                data-card={id}
                aria-label={label(card)}
                aria-pressed={selected === id}
                aria-keyshortcuts="P"
                onPointerDown={(e) => begin(e, card)}
                onPointerMove={move}
                onPointerUp={release}
                onPointerCancel={() => cancel()}
                onLostPointerCapture={() => cancel()}
                onPointerEnter={(e) => {
                  if (
                    e.pointerType === 'mouse' &&
                    !gesture.current &&
                    e.buttons === 0 &&
                    window.matchMedia('(hover:hover)').matches
                  )
                    setHover(id)
                }}
                onPointerLeave={() => setHover('')}
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}
                onClick={(e) => {
                  if (e.detail === 0) select((old) => (old === id ? '' : id))
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    cancel()
                    select('')
                  }
                  if (!blocked && !e.repeat && e.key.toLowerCase() === 'p' && selected === id && legal) {
                    e.preventDefault()
                    play(card)
                  }
                }}
              >
                <span className="cardArt">
                  <Face card={card} />
                  {(w < 76 || hitW < 0.3 * w || hitH < 0.24 * w) && (
                    <b aria-hidden="true" className={'corner ' + card.color}>
                      {symbols[card.face] || card.face}
                    </b>
                  )}
                </span>
              </button>
            )
          })}
      </div>
      {extra > 0 && prep && <span className="sr-only">{count} cards</span>}
    </div>
  )
}
