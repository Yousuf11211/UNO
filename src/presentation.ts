import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { dealStep, dealSettle, type View } from './game'
import { layout, ordered, type Order } from './hand'
import { cardBack, faceUrl } from './art'

type Board = RefObject<HTMLElement | null>
function handTarget(board: HTMLElement, id: string, me: string, count: number, index = count - 1) {
  if (id !== me) {
    const seat = board.querySelector('[data-seat="' + id + '"]')!
    const fan = seat.querySelector('.miniFan')!
    const r = (fan.clientHeight ? fan : seat).getBoundingClientRect()
    const w = fan.querySelector('img')?.clientWidth || 22
    return new DOMRect(r.x + (r.width - w) / 2, r.y, w, (w * 1507) / 965)
  }
  const area = board.querySelector('.hand')!
  const expanded = area.classList.contains('gridView')
  const { slots } = layout(
    area.clientWidth - (expanded ? 42 : 10),
    area.clientHeight - 6,
    count,
    expanded,
  )
  const slot = slots[Math.min(index, slots.length - 1)]
  const r = area.querySelector('.cardLayout')!.getBoundingClientRect()
  const bounds = area.getBoundingClientRect()
  return new DOMRect(
    r.x + slot.x,
    Math.max(bounds.y, Math.min(r.y + slot.y, bounds.bottom - slot.h)),
    slot.w,
    slot.h,
  )
}
function flight(
  board: HTMLElement,
  from: DOMRect,
  to: DOMRect,
  src: string,
  duration: number,
  delay = 0,
) {
  const img = document.createElement('img')
  img.src = src
  img.alt = ''
  img.className = 'flight'
  img.style.width = to.width + 'px'
  board.append(img)
  const transform = (r: DOMRect, angle: number) =>
    'translate(' +
    (r.x + r.width / 2) +
    'px,' +
    (r.y + r.height / 2) +
    'px) rotate(' +
    angle +
    'deg) scale(' +
    r.width / to.width +
    ')'
  const animation = img.animate(
    [
      { transform: transform(from, src === cardBack ? 0 : 5), opacity: 1 },
      { transform: transform(to, src === cardBack ? 0 : 3), opacity: 1 },
    ],
    { duration, delay, fill: 'forwards', easing: 'cubic-bezier(.28,.55,.47,1)' },
  )
  return {
    animation,
    img,
    remove() {
      animation.cancel()
      img.remove()
    },
  }
}

// The server commits one full deal. A shared deadline determines which flights
// have already landed when a browser joins, resumes or returns from the background.
function useDeal(game: View, board: Board, clock: number, reduced: boolean) {
  const dealing = game.phase === 'dealing'
  const seats = game.seats.length,
    total = seats * game.rules.size
  const [arrived, setArrived] = useState(0)
  useLayoutEffect(() => {
    const el = board.current
    if (!dealing || !el) return
    // Ignore clock jitter from unrelated socket updates during this deal.
    const start = game.deadline - total * dealStep - dealSettle
    let active: ReturnType<typeof flight> | undefined,
      timer = 0
    function next() {
      active?.remove()
      const elapsed = Date.now() + clock - start
      const i = Math.max(0, Math.min(total, Math.floor(elapsed / dealStep)))
      setArrived(i)
      if (i === total) return
      const remaining = (i + 1) * dealStep - elapsed
      if (elapsed < 0 || reduced || document.hidden || remaining < 25) {
        timer = window.setTimeout(next, elapsed < 0 ? -elapsed : remaining)
        return
      }
      const id = game.seats[i % seats].id
      const target = handTarget(el!, id, game.me, Math.floor(i / seats) + 1)
      active = flight(
        el!,
        el!.querySelector('.drawStack')!.getBoundingClientRect(),
        target,
        cardBack,
        remaining,
      )
      active.img.dataset.to = id
      active.animation.onfinish = next
    }
    function sync() {
      clearTimeout(timer)
      next()
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearTimeout(timer)
      active?.remove()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [game.deadline, dealing, reduced, board, seats, total])
  if (!dealing) return game
  return {
    ...game,
    count: game.count + total - arrived,
    seats: game.seats.map((s, i) => ({
      ...s,
      count: Math.ceil((arrived - i) / seats),
    })),
  }
}

// Only animate consecutive live updates. Keep the last rendered snapshot until
// the card lands. A reconnect or a missed revision jumps straight to current state.
export function useTableView(
  game: View,
  board: Board,
  clock: number,
  reduced: boolean,
  connected: boolean,
  sort: Order,
) {
  const deal = useDeal(game, board, clock, reduced)
  const [previous, commit] = useState({ game, connected })
  const shown = previous.game
  const origin = useRef<{ id: string; rect: DOMRect } | null>(null)
  const pending =
    connected &&
    previous.connected &&
    !reduced &&
    shown.phase === 'playing' &&
    game.revision === shown.revision + 1
  useLayoutEffect(() => {
    if (!pending && (game !== shown || connected !== previous.connected)) commit({ game, connected })
  }, [game, pending, connected, previous, shown])
  useLayoutEffect(() => {
    const el = board.current
    if (!pending) return
    if (!el || document.hidden) {
      commit({ game, connected })
      return
    }
    // A successful catch draws into the previous player's hand, even off turn.
    const actor =
      shown.uno &&
      game.turnNumber === shown.turnNumber &&
      !game.uno &&
      game.seats.some((s) => s.id === shown.uno && s.count > 1)
        ? shown.uno
        : shown.turn
    const before = shown.seats.find((s) => s.id === actor)!
    const after = game.seats.find((s) => s.id === actor)!
    const played = shown.top.id !== game.top.id
    const gain = after.count - before.count + Number(played)
    const discard = el.querySelector('.discard')!.getBoundingClientRect()
    const deck = el.querySelector('.drawStack')!.getBoundingClientRect()
    const flights: ReturnType<typeof flight>[] = []
    const source = el.querySelector<HTMLElement>('[data-card="' + game.top.id + '"] .cardArt')
    if (played) {
      const drag = origin.current
      const from =
        actor === game.me && drag?.id === game.top.id
          ? drag.rect
          : (source?.getBoundingClientRect() ?? handTarget(el, actor, game.me, before.count))
      if (source) source.style.visibility = 'hidden'
      flights.push(flight(el, from, discard, faceUrl(game.top), 220))
    }
    origin.current = null
    for (let i = 0; i < gain; i++) {
      const card = game.hand[after.count - gain + i]
      const index = actor === game.me ? ordered(game.hand, sort).indexOf(card) : undefined
      flights.push(
        flight(
          el,
          deck,
          handTarget(el, actor, game.me, after.count, index),
          cardBack,
          225,
          (played ? 220 : 0) + i * 90,
        ),
      )
    }
    if (!flights.length) {
      commit({ game, connected })
      return
    }
    const finish = () => commit({ game, connected })
    flights.at(-1)!.animation.onfinish = finish
    document.addEventListener('visibilitychange', finish)
    return () => {
      document.removeEventListener('visibilitychange', finish)
      for (const f of flights) f.remove()
      if (source) source.style.visibility = ''
    }
  }, [game.revision, pending, board])
  return { display: pending ? shown : deal, pending, origin }
}
