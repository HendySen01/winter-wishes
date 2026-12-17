import { describe, it, expect } from 'vitest'
import { limitGiftName, validGiftName } from './giftName'

describe('gift name code points', () => {
  it.each([
    'a'.repeat(80),
    '礼'.repeat(80),
    '🎄'.repeat(80),
    'A冬🎄!'.repeat(20),
    '👩‍💻❄️'.repeat(16),
  ])('retains the full 80-point value %s', (value) => {
    expect(Array.from(value)).toHaveLength(80)
    expect(validGiftName(value)).toBe(true)
    expect(limitGiftName(value + '🎁')).toBe(value)
    expect(validGiftName(value + '🎁')).toBe(false)
  })
  it('allows trailing spaces during editing and trims for validation', () => {
    expect(limitGiftName(' winter ')).toBe(' winter ')
    expect(validGiftName('  ' + '🎄'.repeat(80) + '  ')).toBe(true)
    expect(limitGiftName(' ' + '🎄'.repeat(81))).toBe('🎄'.repeat(80))
  })
  it('does not count emoji sequences as a single code point or split surrogate pairs', () => {
    const value = '雪'.repeat(79) + '👩‍💻'
    expect(limitGiftName(value)).toBe('雪'.repeat(79) + '👩')
    expect(validGiftName(value)).toBe(false)
  })
  it.each(['', '   ', '\n', 'x\ty', 'A\u0085B', '\ud800', '\udc00'])(
    'rejects invalid text %j',
    (text) => {
      expect(validGiftName(text)).toBe(false)
    },
  )
})
