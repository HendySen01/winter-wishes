import { describe, expect, it } from 'vitest'
import { createStructure } from './structure'
import heart from './shaders/heart.vert?raw'
import ice from './shaders/crystal.vert?raw'
import dust from './shaders/particles.vert?raw'
import { dimensions } from './capture'

describe('visitor structure commands', () => {
  it.each([
    ['fan', heart],
    ['ice', ice],
    ['dust', dust],
  ])(
    'keeps the %s flight uniforms independent of formation locals',
    (_, shader) => {
      const main = shader.slice(shader.indexOf('void main'))
      for (const name of ['spread', 'driftTime', 'rhythm']) {
        expect(main).toContain(name)
        expect(main).not.toMatch(new RegExp('\\bfloat\\s+' + name + '\\b'))
      }
    },
  )
  it('ignores gated input and duplicate commands, reverses without a jump', () => {
    const tree = createStructure()
    expect(tree.command('scatter', false)).toBe(false)
    tree.advance(0.4)
    expect(tree.state).toBe('whole')
    tree.command('scatter', true)
    tree.advance(0.925)
    const mid = tree.snapshot()
    tree.command('scatter', true)
    expect(tree.snapshot()).toEqual(mid)
    tree.command('gather', true)
    expect(tree.spread).toBeCloseTo(0.5)
    tree.advance(0.1)
    expect(tree.spread).toBeLessThan(0.5)
    const before = tree.spread
    tree.command('scatter', true)
    expect(tree.spread).toBe(before)
    tree.advance(2)
    expect(tree.state).toBe('floating')
    tree.advance(1)
    expect(tree.spread).toBe(1)
  })
  it('keeps drift through recreation, returns exactly and retires commands', () => {
    const source = createStructure()
    source.command('scatter', true)
    source.advance(2)
    source.command('gather', true)
    source.advance(0.41)
    const tree = createStructure(source.snapshot())
    expect(tree.state).toBe('gathering')
    expect(tree.time).toBe(source.time)
    tree.advance(2)
    expect(tree.state).toBe('whole')
    expect(tree.spread).toBe(0)
    tree.command('scatter', true)
    tree.advance(0.75)
    tree.command('cancel', true)
    expect(tree.snapshot()).toEqual(createStructure().snapshot())
    tree.dispose()
    expect(tree.command('scatter', true)).toBe(false)
  })
})

describe('offscreen PNG budget', () => {
  it('preserves framing and caps edge and area separately', () => {
    expect(dimensions(1440, 900, 2560, 4096, false)).toEqual({
      width: 2560,
      height: 1600,
    })
    expect(dimensions(390, 844, 2560, 4096, true)).toEqual({
      width: 887,
      height: 1920,
    })
    expect(dimensions(320, 568, 1920, 1024, true).height).toBe(1024)
    for (const mobile of [true, false]) {
      const { width, height } = dimensions(900, 900, 2560, 8192, mobile)
      expect(width * height).toBeLessThanOrEqual(mobile ? 2100000 : 4200000)
    }
    expect(() => dimensions(0, 0, 1920, 1024, false)).toThrow()
  })
})
