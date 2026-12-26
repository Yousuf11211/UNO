import { motion } from 'motion/react'
import { Clock3, Users } from 'lucide-react'
import manifest from './cards.json'
import type { Card } from './game'
const map = new Map(manifest.map((c) => [c.color + c.face, c.url]))
export const label = (c: Card) =>
  c.color + ' ' + (c.face === 'draw_2' ? '+2' : c.face === 'wild_draw_4' ? 'wild +4' : c.face)
export const faceUrl = (card: Card) => map.get(card.color + card.face)!
export function Face({ card }: { card: Card }) {
  return <img draggable={false} className="face" src={faceUrl(card)} alt={label(card)} />
}
export const cardBack = '/back.svg?v=uno-red'
const decoded = new Set<string>()
export function preload() {
  new Image().src = cardBack
  for (const x of manifest.filter(
    (c) =>
      (c.face.startsWith('wild') && c.color === 'black') ||
      c.face === 'skip' ||
      c.face === 'reverse' ||
      c.face === 'draw_2',
  ))
    if (!decoded.has(x.url)) {
      decoded.add(x.url)
      const image = new Image()
      image.src = x.url
      void image.decode().catch(() => decoded.delete(x.url))
    }
}
export function Wordmark() {
  return (
    <span className="wordmark" aria-label="UNO">
      <span>UN</span>
      <span>O</span>
    </span>
  )
}
export function Hero() {
  return (
    <div className="hero" aria-label="UNO">
      <div className="art">
        <svg
          className="burst"
          viewBox="0 0 600 430"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M90 320C-8 146 189 60 327 55C513 47 624 237 492 337S154 430 90 320"
            fill="#b598ff"
            opacity=".22"
          />
          <path
            d="M81 314 C-129 162 343 -16 525 120 M474 154 C682 213 426 404 180 375"
            stroke="white"
            strokeWidth="6"
          />
          <g stroke="#282043" strokeWidth="4">
            <path fill="#ffda29" d="M72 85 17 65 39 101 15 100 91 154 59 111 84 118Z" />
            <path fill="#ffda29" d="m502 94 51-50-8 48 35-12-62 71 18-48-29 12Z" />
            <path fill="#fff" d="M136 22Q136 48 156 50Q136 52 136 78Q134 52 114 50Q134 48 136 22Z" />
            <path
              transform="translate(18 -9)"
              fill="#ffda29"
              d="M552 277Q554 300 578 303Q554 307 552 334Q548 307 527 303Q548 300 552 277Z"
            />
            <path
              transform="translate(-24 -17)"
              fill="#fff"
              d="M71 320Q73 339 90 342Q73 345 71 364Q69 345 52 342Q69 339 71 320Z"
            />
            <path
              strokeWidth="5"
              d="m75 178-42-21m32 42-53-10m526-15 36-22m-26 42 40-7M218 36l-6-24m190 24 13-21"
            />
            <g strokeWidth="3.5">
              <path d="m472 34 12-15 11 9-12 15Z" fill="#fe708d" />
              <path d="m70 16 14 12-7 8-14-11Z" fill="#9b69fa" />
              <path d="m13 263 15-12 7 11-17 11Z" fill="#ff678c" />
              <path d="M561 219l12 4-5 17-13-4Z" fill="#68e8ce" />
              <circle cx="184" cy="55" r="6" fill="#65daca" />
              <circle cx="442" cy="67" r="5" fill="#fff" />
            </g>
          </g>
        </svg>
        <div className="fan">
          {[23, 12, 58, 41].map((id, i) => (
            <motion.div
              className={'fanCard c' + i}
              key={id}
              initial={{ opacity: 0, y: 25 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.27, delay: 0.04 * i }}
            >
              <img draggable={false} alt="" src={manifest[id - 1].url} />
            </motion.div>
          ))}
        </div>
        <h1>
          <Wordmark />
        </h1>
      </div>
      <div className="details">
        <Users /> 2–8 Players <i />
        <Clock3 /> 10–15 Min
      </div>
    </div>
  )
}

export const names = ['Cool cat', 'Panda', 'Space buddy', 'Bunny', 'Bear', 'Frog', 'Ghost', 'Tiger']
const fill = ['#ff9947', '#faf7ff', '#95e6fc', '#fff3eb', '#b97755', '#83dc78', '#faf8ff', '#ffbb38']
const bg = ['#ffdd51', '#c7aaff', '#ff9ab7', '#7adecf', '#96cdff', '#ffd867', '#af9aff', '#f5a1eb']
export function Avatar({ index: i }: { index: number }) {
  const ink = '#221d3e',
    cat = i === 0 || i === 7,
    panda = i === 1
  return (
    <svg
      className="avatar"
      role="img"
      aria-label={names[i]}
      viewBox="0 0 100 100"
      style={{ background: bg[i] }}
      stroke={ink}
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={fill[i]}
    >
      <path
        fill="white"
        opacity=".6"
        stroke="none"
        d="M13 38q7 0 8-9 1 9 8 9-7 0-8 9-1-9-8-9m60-18q6 0 7-8 1 8 7 8-6 0-7 8-1-8-7-8"
      />
      <g transform={cat ? 'rotate(-6 50 55)' : ''}>
        {i === 3 ? (
          <>
            <ellipse cx="36" cy="32" rx="10" ry="27" transform="rotate(-12 36 32)" />
            <ellipse cx="64" cy="32" rx="10" ry="27" transform="rotate(12 64 32)" />
          </>
        ) : null}
        {(panda || i === 4 || i === 5) && (
          <g fill={panda ? ink : fill[i]}>
            <circle cx="28" cy="35" r="14" />
            <circle cx="72" cy="35" r="14" />
          </g>
        )}
        {i === 2 && (
          <>
            <path d="M50 36V17" />
            <circle cx="50" cy="16" r="6" />
          </>
        )}
        <path d="M22 104Q23 75 50 74Q77 75 78 104" />
        <path
          d={
            cat
              ? 'M17 55 18 24Q18 17 24 21L40 32Q50 29 60 32L76 21Q82 17 82 24L83 55C95 96 5 96 17 55Z'
              : i === 6
                ? 'M16 85V59C16 11 84 11 84 59V85L72 76 60 85 48 76 37 85 27 76Z'
                : 'M16 58C16 15 84 15 84 58C84 92 16 92 16 58Z'
          }
        />
        {cat && (
          <>
            <path d="m24 40 1-11 9 8m32 0 9-8 1 11" fill="#f56956" stroke="none" />
            <path d="M43 33l1 6m6-7v9m7-8-1 6" stroke="#ae4b25" />
            <path d="M17 62Q33 58 50 65Q68 58 83 62C81 88 21 88 17 62" fill="#fff1d4" stroke="none" />
          </>
        )}
        {panda && (
          <g fill={ink}>
            <circle cx="35" cy="53" r="10" />
            <circle cx="65" cy="53" r="10" />
          </g>
        )}
        {i === 0 ? (
          <>
            <path
              fill={ink}
              d="M17 46Q50 43 83 46L81 52C79 67 55 67 54 53Q50 49 46 53C45 67 21 67 19 52Z"
            />
            <path stroke="#faf7ff" strokeWidth="2.5" d="m26 54 5-5m1 8 8-8m22 6 6-6m0 8 7-7" />
          </>
        ) : (
          <g fill={panda ? 'white' : ink} stroke="none">
            <ellipse cx="35" cy="53" rx="4" ry="5" />
            <ellipse cx="65" cy="53" rx="4" ry="5" />
            <g fill="#ff989b">
              <ellipse cx="26" cy="62" rx="6" ry="3" />
              <ellipse cx="74" cy="62" rx="6" ry="3" />
            </g>
          </g>
        )}
        {cat ? (
          <>
            <path d="m47 63 3 3 3-3z" fill={ink} />
            <path
              d="M50 66q-3 7-9 3m9-3q3 7 9 3M24 63l-12-2m13 6-11 3m62-7 12-2m-13 6 11 3"
              strokeWidth="2.6"
              fill="none"
            />
          </>
        ) : (
          <path d="M43 64Q50 72 57 64" fill="none" />
        )}
      </g>
    </svg>
  )
}
