import { createEngine } from './magicEngine'
import { smoothStep } from './config'

export type StructureCommand = 'scatter' | 'gather' | 'cancel'
export type StructureState = 'whole' | 'scattering' | 'floating' | 'gathering'
export interface StructureSnapshot {
  progress: number
  outward: boolean
  time: number
}

// Reversals keep both the path coordinate and drift phase across renderers.
export function createStructure(snapshot?: StructureSnapshot) {
  let { progress, outward, time } = snapshot ?? {
    progress: 0,
    outward: false,
    time: 0,
  }
  const actions = createEngine<StructureCommand>()
  actions.register('scatter', 0, () => {
    outward = true
  })
  actions.register('gather', 0, () => {
    outward = false
  })
  actions.register('cancel', 0, reset)
  function reset() {
    progress = time = 0
    outward = false
  }
  return {
    reset,
    get state(): StructureState {
      if (outward) return progress === 1 ? 'floating' : 'scattering'
      return progress === 0 ? 'whole' : 'gathering'
    },
    get time() {
      return time
    },
    get spread() {
      return smoothStep(0, 1, progress)
    },
    command(command: StructureCommand, enabled: boolean) {
      actions.update(0, enabled)
      return actions.trigger(command)
    },
    advance(dt: number) {
      progress = outward
        ? Math.min(1, progress + dt / 1.85)
        : Math.max(0, progress - dt / 1.55)
      if (progress > 0) time += dt
      else time = 0
    },
    snapshot: () => ({ progress, outward, time }),
    dispose: actions.dispose,
  }
}
