import type { MemoryDraft, WishDraft } from './model.js'
import type { TrackId } from '../music/model.js'
export interface GiftSummary {
  id: string
  name: string
  revision: number
  updatedAt: string
}
export interface CloudGift extends GiftSummary {
  draft: WishDraft
}
export interface Creator {
  id: string
  email: string
  sessionId: string
  remainingMs: number
}

// 05B resolves opaque IDs under an authenticated grant. No URLs in documents.
type StoredMedia = { kind: 'stored'; key: string; version: number }
type PublishedPhoto = { kind: 'sample'; key: string } | StoredMedia
type PublishedTrack = { kind: 'builtin'; key: TrackId } | StoredMedia
export type MediaReference = PublishedPhoto | PublishedTrack
type SnapshotContent = Omit<WishDraft, 'memories' | 'music'> & {
  memories: {
    scale: number
    items: readonly (Omit<MemoryDraft, 'asset'> & { asset: PublishedPhoto })[]
  }
  music: Omit<WishDraft['music'], 'track'> & { track: PublishedTrack }
}

// 05C freezes a copy and pins asset versions independently of the editor.
export interface GiftSnapshot {
  readonly snapshotId: string
  readonly sourceRevision: number
  readonly content: SnapshotContent
  readonly assets: readonly MediaReference[]
}
export function hasLocalMedia(draft: WishDraft) {
  return (
    draft.music.track.kind === 'session' ||
    draft.memories.items.some((item) => item.asset.kind === 'session')
  )
}
