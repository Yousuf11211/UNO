import { describe, it, expect } from 'vitest'
import { layout, ordered } from '../src/hand'
import { makeDeck } from '../src/game'

describe('adaptive hand geometry', () => {
  for (const [width, height] of [
    [270, 135],
    [358, 205],
    [600, 100],
    [728, 220],
    [1220, 176],
  ]) {
    it(
      'keeps tap targets separated at ' +
        width +
        ' × ' +
        height +
        ', with all cards reachable in expanded mode',
      () => {
        for (const count of [1, 7, 15, 20, 30, 50, 52, 112, 133]) {
          for (const expanded of [false, true]) {
            const { slots, total } = layout(width, height, count, expanded)
            if (expanded) expect(slots).toHaveLength(count)
            else expect(total).toBeLessThanOrEqual(height)
            expect(slots.length).toBeGreaterThan(0)
            for (const [i, r] of slots.entries()) {
              expect(r.hitW).toBeGreaterThanOrEqual(26.99)
              expect(r.hitH).toBeGreaterThanOrEqual(31.99)
              expect(r.w / r.h).toBeCloseTo(965 / 1507)
              expect(r.x).toBeGreaterThanOrEqual(-0.01)
              expect(r.y).toBeGreaterThanOrEqual(-0.01)
              expect(r.x + r.w).toBeLessThanOrEqual(width + 0.01)
              expect(r.y + r.h).toBeLessThanOrEqual(total + 0.01)
              const prev = slots[i - 1]
              if (prev && prev.y === r.y) expect(prev.x + prev.hitW).toBeLessThanOrEqual(r.x + 0.01)
              if (prev && prev.y !== r.y) expect(prev.y + prev.hitH).toBeLessThanOrEqual(r.y + 0.01)
            }
          }
        }
      },
    )
  }
  it('sorts presentation only and returns the original order on demand', () => {
    const cards = makeDeck(true).reverse()
    const order = cards.map((c) => c.id)
    for (const key of ['Number', 'Color', 'Action'] as const) {
      expect(ordered(cards, key).map((c) => c.id)).not.toEqual(order)
      expect(ordered(cards, 'Dealt').map((c) => c.id)).toEqual(order)
    }
  })
})
