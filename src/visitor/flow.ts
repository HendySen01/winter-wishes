export type GiftStage = 'sealed' | 'opening' | 'forming' | 'explore'

export type GiftEvent = 'open' | 'reveal' | 'ready' | 'replay' | 'restart'

export function nextGiftStage(stage: GiftStage, event: GiftEvent): GiftStage {
  if (event === 'restart') return 'sealed'
  if (stage === 'sealed' && event === 'open') return 'opening'
  if (stage === 'opening' && event === 'reveal') return 'forming'
  if (stage === 'forming' && event === 'ready') return 'explore'
  if (stage === 'explore' && event === 'replay') return 'forming'
  return stage
}
