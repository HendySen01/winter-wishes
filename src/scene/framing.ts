import type { BufferAttribute, InterleavedBufferAttribute } from 'three'

export interface Ring {
  y: number
  radius: number
}

export interface SafeBand {
  top: number
  bottom: number
  left?: number
  right?: number
}

export function ringsFor(
  attribute: BufferAttribute | InterleavedBufferAttribute,
  padding = 0,
): Ring[] {
  const bands = new Map<number, { low: number; high: number; radius: number }>()
  for (let index = 0; index < attribute.count; index++) {
    const y = attribute.getY(index)
    const bucket = Math.floor(y * 8)
    const radius =
      Math.hypot(attribute.getX(index), attribute.getZ(index)) + padding
    const band = bands.get(bucket)
    if (band) {
      band.low = Math.min(band.low, y)
      band.high = Math.max(band.high, y)
      band.radius = Math.max(band.radius, radius)
    } else bands.set(bucket, { low: y, high: y, radius })
  }
  return [...bands.values()].flatMap(({ low, high, radius }) => [
    { y: low - padding, radius },
    { y: high + padding, radius },
  ])
}

export function calculateFraming(
  rings: readonly Ring[],
  width: number,
  height: number,
  band: SafeBand,
  scale: number,
  pitch: number,
  fov: number,
) {
  const minimum = Math.min(8, height)
  const top = Math.max(0, Math.min(band.top, height - minimum))
  const bottom = Math.min(height, Math.max(top + minimum, band.bottom))
  const horizontalMinimum = Math.min(8, width)
  const left = Math.max(0, Math.min(band.left ?? 0, width - horizontalMinimum))
  const right = Math.min(
    width,
    Math.max(left + horizontalMinimum, band.right ?? width),
  )
  const availableWidth = right - left
  const focalTangent = Math.tan((fov * Math.PI) / 360)
  const xLimit =
    (focalTangent * (availableWidth - Math.min(38, availableWidth * 0.1))) /
    height
  const yLimit = (focalTangent * (bottom - top)) / height
  const sin = Math.sin(pitch)
  const cos = Math.cos(pitch)
  const low = Math.min(...rings.map((ring) => ring.y))
  const high = Math.max(...rings.map((ring) => ring.y))
  const focus = ((low + high) * scale) / 2
  // Solve the projection inequalities for every point of each horizontal ring.
  const horizontal = Math.hypot(cos, 1 / xLimit)
  const upper = Math.abs(cos - sin / yLimit)
  const lower = Math.abs(cos + sin / yLimit)
  let distance = Math.max(11.8, 7.25 / (width / height))
  for (const ring of rings) {
    const y = ring.y * scale - focus
    const r = ring.radius * scale
    distance = Math.max(
      distance,
      y * sin + r * horizontal,
      y * (sin + cos / yLimit) + r * upper,
      y * (sin - cos / yLimit) + r * lower,
    )
  }
  return {
    distance,
    focus,
    offsetX: (width - left - right) / 2,
    offset: (height - top - bottom) / 2,
    height: bottom - top,
  }
}

export function observeSafeBand(
  surface: HTMLElement,
  heading: HTMLElement,
  footer: HTMLElement,
  update: (band: SafeBand, width: number, height: number) => void,
  split: () => boolean = () => false,
) {
  const masthead = surface.closest('.scene-pane')?.querySelector('.masthead')
  function read() {
    const canvas = surface.getBoundingClientRect()
    const title = heading.getBoundingClientRect()
    const tools = Array.from(
      footer.querySelectorAll(
        '.scene-entries, .scene-controls-inline, .visitor-audio',
      ),
    )
      .map((node) => node.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
    const gap = Math.min(16, Math.max(7, canvas.height * 0.016))
    const wide = split()
    const top =
      (wide
        ? (masthead?.getBoundingClientRect().bottom ?? canvas.top)
        : title.bottom) -
      canvas.top +
      gap
    const bottom =
      Math.min(canvas.bottom, ...tools.map((rect) => rect.top)) -
      canvas.top -
      gap
    if (canvas.width && canvas.height) {
      const band: SafeBand = { top, bottom }
      if (wide) {
        band.left = title.right - canvas.left + gap * 2
        band.right = footer.getBoundingClientRect().right - canvas.left
      }
      update(band, canvas.width, canvas.height)
    }
  }
  const observer = new ResizeObserver(read)
  for (const el of [surface, heading, footer]) observer.observe(el)
  if (masthead) observer.observe(masthead)
  for (const el of footer.querySelectorAll(
    '.scene-entries, .scene-controls-inline',
  ))
    observer.observe(el)
  read()
  return { read, dispose: () => observer.disconnect() }
}
