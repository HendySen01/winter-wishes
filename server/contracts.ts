import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { normalizeDraft } from '../src/draft/model.js'
import type { WishDraft } from '../src/draft/model.js'
import { samplePhotos } from '../src/memories/model.js'
import { validGiftName } from '../src/draft/giftName.js'

const localKey = /^[a-f0-9]{32}$/
const stored = (key: string) =>
  z.uuidv4().safeParse(key).success && key === key.toLowerCase()
const samples = new Set(samplePhotos.map((photo) => photo.id))
export function validDraft(input: unknown): input is WishDraft {
  const draft = normalizeDraft(input)
  // Reject unknown fields, coercion, clipping, bad versions and duplicate IDs.
  if (!isDeepStrictEqual(input, draft)) return false
  const { track } = draft.music
  if (
    track.kind !== 'builtin' &&
    !(track.kind === 'stored' && stored(track.key)) &&
    !(track.kind === 'session' && localKey.test(track.key))
  )
    return false
  const mounts = new Set<number>()
  for (const { asset, id, mountOrder } of draft.memories.items) {
    if (id !== asset.key || mounts.has(mountOrder)) return false
    if (
      asset.kind === 'sample'
        ? !samples.has(id)
        : asset.kind === 'stored'
          ? !stored(id)
          : asset.kind !== 'session' || !localKey.test(id)
    )
      return false
    mounts.add(mountOrder)
  }
  return true
}
const id = z.uuidv4()
const revision = z.int().positive().max(2147483646)
const name = z.string().trim().refine(validGiftName)
const draft = z.custom<WishDraft>(validDraft)
export const commands = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ action: z.literal('open'), id }),
  z.strictObject({ action: z.literal('create'), id, name, draft }),
  z.strictObject({ action: z.literal('save'), id, revision, draft }),
  z.strictObject({ action: z.literal('rename'), id, revision, name }),
  z.strictObject({ action: z.literal('delete'), id, revision }),
])
export const credentials = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(12).max(128),
})
