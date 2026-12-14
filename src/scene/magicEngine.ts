import type { Quality } from './config'
export const budgets = {
  ultra: { rate: 180, capacity: 150, life: 0.82 },
  standard: { rate: 120, capacity: 90, life: 0.74 },
  lite: { rate: 70, capacity: 45, life: 0.62 },
}
export type Spell = 'top' | 'branch' | 'gift' | 'dust'
export function createEngine<Action extends string = Spell>() {
  const actions = new Map<
    Action,
    { run: (x: number, y: number) => void; delay: number; next: number }
  >()
  let time = 0,
    active = false,
    disposed = false
  return {
    register(id: Action, delay: number, run: (x: number, y: number) => void) {
      if (!disposed) actions.set(id, { delay, run, next: 0 })
    },
    update(dt: number, enabled: boolean) {
      active = enabled && !disposed
      if (active) time += dt
    },
    trigger(id: Action, x = 0, y = 0) {
      const action = actions.get(id)
      if (!active || !action || action.next > time) return false
      action.next = time + action.delay
      action.run(x, y)
      return true
    },
    cancel() {
      active = false
    },
    reset() {
      active = false
      time = 0
      for (const action of actions.values()) action.next = 0
    },
    dispose() {
      disposed = true
      active = false
      actions.clear()
    },
  }
}

export function createPool(tier: Quality) {
  const { rate, capacity, life } = budgets[tier]
  const particles = Array.from({ length: capacity }, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    age: 0,
    life: 0,
    size: 0,
  }))
  // The oldest timestamp of the last rate - reserve emissions must be a second old.
  const history = new Float64Array(rate).fill(-Infinity)
  let cursor = 0,
    time = 0,
    count = 0
  return {
    get count() {
      return count
    },
    emit(
      x: number,
      y: number,
      vx: number,
      vy: number,
      size: number,
      reserve = 0,
    ) {
      if (
        count >= capacity - reserve ||
        time - history[(cursor + reserve) % rate] < 1
      )
        return false
      history[cursor] = time
      cursor = (cursor + 1) % rate
      const p = particles[count++]
      p.x = x
      p.y = y
      p.vx = vx
      p.vy = vy
      p.age = 0
      p.life = life * (0.58 + 0.42 * Math.random())
      p.size = size
      return true
    },
    update(
      dt: number,
      write: (
        index: number,
        x: number,
        y: number,
        size: number,
        t: number,
      ) => void,
    ) {
      time += dt
      for (let i = 0; i < count;) {
        const p = particles[i]
        p.age += dt
        if (p.age >= p.life) {
          particles[i] = particles[--count]
          particles[count] = p
          continue
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy += 32 * dt
        write(i++, p.x, p.y, p.size, p.age / p.life)
      }
    },
    clear() {
      count = 0
      history.fill(-Infinity)
      cursor = time = 0
    },
  }
}
