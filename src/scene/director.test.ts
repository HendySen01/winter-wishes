import { describe, expect, it, vi } from 'vitest'
import { InstancedMesh, Mesh, Points, PerspectiveCamera } from 'three'
import { stardust, heartOfLight, crystal } from '../art/templates'
import {
  defaultDraft,
  normalizeDraft,
  selectedTopper,
  selectTemplate,
  poemLimit,
} from '../draft/model'
import { cameraDistance, createDirector, advanceFormation } from './director'
import { formationAt } from './formation'
import { createCrystal } from './crystal'
import { createStardust } from './stardust'
import { qualityProfiles, crystalProfiles } from './config'
import { iceGeometry } from './crystalGeometry'

describe('one clock for direction and formation', () => {
  for (const template of [stardust, heartOfLight, crystal]) {
    it(
      template.id + ' holds safe framing and settles on its own last beat',
      () => {
        const director = createDirector(template, true)
        const track = template.camera
        const timeline = template.timeline.formation
        const [verse, title, final] = template.narrative
        expect(track[track.length - 1]).toEqual([timeline.duration, 1])
        for (const [time, zoom] of track)
          expect(cameraDistance(track, time)).toBeCloseTo(zoom)
        let previous = track[0][1] as number
        for (let frame = 0; frame < timeline.duration * 60; frame++) {
          const time = frame / 60
          const step = director.sample(time)
          expect(step.progress).toBe(formationAt(time, timeline).tree)
          expect(step.distance).toBeGreaterThanOrEqual(1)
          expect(Math.abs(step.distance! - previous)).toBeLessThan(0.005)
          previous = step.distance!
        }
        expect(director.sample(0).cue).toBe('opening')
        expect(director.sample(verse)).toMatchObject({ cue: 'verse', lines: 1 })
        expect(director.sample(title - 0.01).lines).toBe(3)
        expect(director.sample(title).cue).toBe('title')
        expect(director.sample(final).cue).toBe('final')
        expect(director.sample(0, true)).toEqual(
          director.sample(timeline.duration),
        )
        expect(director.sample(100)).toMatchObject({
          owner: 'free',
          distance: undefined,
          cue: 'final',
          progress: 1,
        })
      },
    )
  }
  it('freezes in an overlay or on the first frame after background suspension', () => {
    const director = createDirector(crystal, true)
    const time = 6.5
    for (const [dt, held] of [
      [20, true],
      [0, false],
    ] as const)
      expect(director.sample(advanceFormation(time, dt, 10.8, held))).toEqual(
        director.sample(time),
      )
    expect(advanceFormation(time, 0.1, 10.8, false)).toBe(6.6)
    expect(advanceFormation(10.78, 0.1, 10.8, false)).toBe(10.8)
  })
  it('does not reacquire a manual camera on restore or setting changes', () => {
    const d = createDirector(crystal, false)
    expect(d.sample(1).distance).toBeUndefined()
    d.setEnabled(true)
    expect(d.sample(6.7).distance).toBe(1.26)
    d.takeOver()
    const restored = createDirector(
      crystal,
      true,
      d.sample(7).owner === 'manual',
    )
    restored.setEnabled(false)
    restored.setEnabled(true)
    expect(restored.sample(8)).toMatchObject({
      owner: 'manual',
      distance: undefined,
    })
    restored.replay()
    expect(restored.sample(0).owner).toBe('director')
  })
})
describe('persistent presentation', () => {
  it('leaves old gifts opt-in and ignores runtime data', () => {
    const magic = {
      trail: false,
      gift: false,
      ornaments: false,
      title: '',
      blessing: '',
    }
    expect(normalizeDraft({ version: 1 }).show).toEqual({
      magic,
      director: false,
      narrative: false,
      poetry: false,
      poem: '',
      topper: 'auto',
    })
    const poem = '<script>hello()</script>\r\n' + '❄'.repeat(400)
    const show = normalizeDraft({
      version: 1,
      show: {
        director: 1,
        narrative: true,
        topper: 'unknown',
        poetry: true,
        poem,
        elapsed: 7,
        quality: 'lite',
      },
    }).show
    expect(show).toEqual({
      magic,
      director: false,
      narrative: true,
      topper: 'auto',
      poetry: true,
      poem: poem.replace('\r', '').slice(0, poemLimit),
    })
  })
  it('resolves one choice for illustration and WebGL even with an explicit native override', () => {
    const d = defaultDraft()
    expect(selectedTopper(selectTemplate(d, 'crystal'))).toBe('snowflake')
    d.show.topper = 'open-star'
    d.show.poetry = true
    d.show.poem = '❄'
    const next = normalizeDraft(selectTemplate(d, 'heart-of-light'))
    expect(selectedTopper(next)).toBe('open-star')
    expect(next.show).toEqual(d.show)
    expect(
      selectedTopper(selectTemplate(next, 'heart-of-light', 'defaults')),
    ).toBe('heart')
  })
})
describe('interchangeable toppers', () => {
  it('keeps the same branch matrices and flight attributes without the native flake', () => {
    const full = iceGeometry(790)
    const bare = iceGeometry(790, 'branches')
    expect(full.topperCount).toBe(31)
    expect(full.matrices.slice(31)).toEqual(bare.matrices)
    expect(full.geometry.attributes.traits.array.slice(124)).toEqual(
      bare.geometry.attributes.traits.array,
    )
    full.geometry.dispose()
    bare.geometry.dispose()
  })
  it.each(['none', 'open-star', 'heart', 'snowflake'] as const)(
    'mounts, seeks and releases %s',
    (id) => {
      const scene = defaultDraft().scene
      for (const tree of [
        createStardust(qualityProfiles.lite, scene, id, 'lite'),
        createCrystal(crystalProfiles.lite, scene, id, 'lite'),
      ]) {
        const camera = new PerspectiveCamera()
        tree.resize(1, 900)
        const seek = (time: number) =>
          tree.update({
            time,
            camera,
            dt: 0,
            yaw: 1,
            reduced: true,
            phases: formationAt(time),
          })
        const top = tree.root.getObjectByName(id)
        seek(0)
        if (top) expect(top.visible).toBe(false)
        seek(12)
        if (top) expect(top.visible).toBe(true)
        const ice = tree.root.getObjectByName('crystal') as
          InstancedMesh | undefined
        if (ice) expect(ice.count).toBe(id === 'snowflake' ? 790 : 759)
        if (id !== 'none' && !(ice && id === 'snowflake'))
          expect(top).toBeDefined()
        const release = vi.fn()
        let count = 0
        tree.root.traverse((obj) => {
          if (obj instanceof Mesh || obj instanceof Points) {
            obj.geometry.addEventListener('dispose', release)
            obj.material.addEventListener('dispose', release)
            count += 2
          }
          if (obj instanceof InstancedMesh) {
            obj.addEventListener('dispose', release)
            count++
          }
        })
        tree.dispose()
        expect(release).toHaveBeenCalledTimes(count)
      }
    },
  )
})
