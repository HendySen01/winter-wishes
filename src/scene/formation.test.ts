import { describe, expect, it } from 'vitest'
import { formationDuration } from './config'
import { formationAt } from './formation'

describe('formation timeline', () => {
  it('starts with only the unformed tree and the environment', () => {
    expect(formationAt(0)).toEqual({
      tree: 0,
      ribbon: 0,
      ornaments: 0,
      star: 0,
      rotation: 0,
      complete: false,
    })
  })

  it('staggers the ribbon, ornaments, star and automatic rotation', () => {
    expect(formationAt(2.4).ribbon).toBe(0)
    expect(formationAt(3.1).ribbon).toBeGreaterThan(0)
    expect(formationAt(3.1).ornaments).toBe(0)
    expect(formationAt(4.0).ornaments).toBeGreaterThan(0)
    expect(formationAt(4.0).star).toBe(0)
    expect(formationAt(4.75).star).toBeGreaterThan(0)
    expect(formationAt(4.75).rotation).toBe(0)
  })

  it('clamps at both ends and fully reveals the ribbon tip', () => {
    const final = formationAt(formationDuration)
    expect(formationAt(-10)).toEqual(formationAt(0))
    expect(formationAt(99)).toEqual(final)
    expect(final).toMatchObject({
      tree: 1,
      ornaments: 1,
      star: 1,
      rotation: 1,
      complete: true,
    })
    expect(final.ribbon).toBeGreaterThan(1.026)
  })
})
