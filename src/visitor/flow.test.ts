import { describe, expect, it } from 'vitest'
import { nextGiftStage } from './flow'

describe('gift journey', () => {
  it('accepts only one open and follows the existing formation', () => {
    expect(nextGiftStage('sealed', 'ready')).toBe('sealed')
    const opening = nextGiftStage('sealed', 'open')
    expect(nextGiftStage(opening, 'open')).toBe(opening)
    const forming = nextGiftStage(opening, 'reveal')
    expect(nextGiftStage(forming, 'reveal')).toBe(forming)
    expect(nextGiftStage(forming, 'ready')).toBe('explore')
  })
  it('distinguishes a tree replay from a fresh gift', () => {
    expect(nextGiftStage('explore', 'replay')).toBe('forming')
    expect(nextGiftStage('explore', 'restart')).toBe('sealed')
    expect(nextGiftStage('opening', 'restart')).toBe('sealed')
  })
})
