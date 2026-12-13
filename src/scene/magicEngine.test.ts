import { describe, it, expect, vi } from 'vitest'
import { createEngine, createPool, budgets } from './magicEngine'
import { normalizeDraft, selectTemplate } from '../draft/model'

describe('magic session', () => {
  it('requires registration and exploration, isolates cooldowns and retires actions', () => {
    const e = createEngine(),
      run = vi.fn()
    e.register('gift', 0, run)
    e.register('branch', 0.7, run)
    expect(e.trigger('gift')).toBe(false)
    e.update(1, true)
    expect(e.trigger('top')).toBe(false)
    expect(e.trigger('branch')).toBe(true)
    expect(e.trigger('branch')).toBe(false)
    expect(e.trigger('gift')).toBe(true)
    e.cancel()
    expect(e.trigger('gift')).toBe(false)
    e.update(0.01, true)
    expect(e.trigger('gift')).toBe(true)
    expect(e.trigger('branch')).toBe(false)
    e.reset()
    e.update(0, true)
    expect(e.trigger('branch')).toBe(true)
    e.dispose()
    e.update(5, true)
    expect(e.trigger('branch')).toBe(false)
    expect(run).toHaveBeenCalledTimes(4)
  })
  it.each(['lite', 'standard', 'ultra'] as const)(
    'bounds %s emission, lifetime and cancellation',
    (tier) => {
      const pool = createPool(tier),
        budget = budgets[tier]
      const emit = () => pool.emit(1, 2, 3, 4, 5)
      let accepted = 0
      for (let i = 0; i < 100; i++) {
        for (let n = 0; n < 200; n++) if (emit()) accepted++
        expect(pool.count).toBeLessThanOrEqual(budget.capacity)
        pool.update(0.01, vi.fn())
      }
      expect(accepted).toBeLessThanOrEqual(budget.rate)
      expect(accepted).toBeGreaterThanOrEqual(budget.capacity)
      pool.update(budget.life, vi.fn())
      expect(pool.count).toBe(0)
      expect(emit()).toBe(true)
      pool.clear()
      expect(pool.count).toBe(0)
    },
  )
  it('keeps old drafts off and saves only creator data across templates', () => {
    expect(normalizeDraft({ version: 1 }).show.magic).toEqual({
      trail: false,
      gift: false,
      ornaments: false,
      title: '',
      blessing: '',
    })
    const raw = {
      gift: true,
      trail: 'true',
      ornaments: true,
      title: '<b>snow</b>',
      blessing: '🎁'.repeat(330),
      opened: true,
      particles: [1],
    }
    const draft = normalizeDraft({ version: 1, show: { magic: raw } })
    for (const id of ['heart-of-light', 'crystal', 'stardust'] as const)
      expect(selectTemplate(draft, id, 'defaults').show.magic).toEqual({
        gift: true,
        trail: false,
        ornaments: true,
        title: raw.title,
        blessing: '🎁'.repeat(320),
      })
  })
})
