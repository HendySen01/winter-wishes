import { describe, it, expect } from 'vitest'
import { defaultDraft, selectTemplate } from '../src/draft/model'
import { commands, validDraft } from './contracts'
import { randomUUID } from 'node:crypto'

describe('cloud boundary', () => {
  it.each(['heart-of-light', 'crystal', 'stardust'] as const)(
    'accepts %s and local placeholders',
    (id) => {
      const draft = selectTemplate(defaultDraft(), id)
      const item = draft.memories.items[0]
      item.id = 'a'.repeat(32)
      item.asset = { key: item.id, kind: 'session' }
      item.caption = '冬日🌲'
      draft.music.track = { key: '0'.repeat(32), kind: 'session' }
      expect(validDraft(draft)).toBe(true)
    },
  )
  it('rejects noncanonical fields instead of silently changing the gift', () => {
    const draft = defaultDraft()
    const item = draft.memories.items[0]
    for (const patch of [
      { art: { ...draft.art, version: 2 } },
      { art: { ...draft.art, id: 'unknown' } },
      {
        show: {
          ...draft.show,
          magic: { ...draft.show.magic, blessing: '🌲'.repeat(321) },
        },
      },
      { scene: { ...draft.scene, rotationSpeed: -1 } },
      { music: { ...draft.music, url: 'blob:local' } },
      {
        memories: {
          scale: 1,
          items: [
            { ...item, id: 'fake', asset: { kind: 'sample', key: 'fake' } },
          ],
        },
      },
      {
        memories: {
          scale: 1,
          items: [{ ...item, asset: { kind: 'stored', key: item.id } }],
        },
      },
      { camera: {} },
      { opened: true },
      { quality: 'ultra' },
      { version: 42 },
    ])
      expect(validDraft({ ...draft, ...patch })).toBe(false)
  })
  it('requires expected revision and rejects provided identities', () => {
    const base = { action: 'save', id: randomUUID(), draft: defaultDraft() }
    expect(commands.safeParse(base).success).toBe(false)
    expect(commands.safeParse({ ...base, revision: 1 }).success).toBe(true)
    expect(
      commands.safeParse({ ...base, revision: 1, ownerId: 'a' }).success,
    ).toBe(false)
  })
})
