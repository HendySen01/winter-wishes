type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

// Clip the sample segment against each line, including jumps over entire words.
export function crossesText(
  lines: readonly Box[],
  x: number,
  y: number,
  fromX = x,
  fromY = y,
) {
  const dx = x - fromX,
    dy = y - fromY
  for (const { left, right, top, bottom } of lines) {
    if (
      Math.max(fromX, x) < left ||
      Math.min(fromX, x) > right ||
      Math.max(fromY, y) < top ||
      Math.min(fromY, y) > bottom
    )
      continue
    if (!dx || !dy) return true
    const x1 = (left - fromX) / dx,
      x2 = (right - fromX) / dx,
      y1 = (top - fromY) / dy,
      y2 = (bottom - fromY) / dy
    if (
      Math.max(0, Math.min(x1, x2), Math.min(y1, y2)) <=
      Math.min(1, Math.max(x1, x2), Math.max(y1, y2))
    )
      return true
  }
  return false
}

function measure(heading: HTMLElement, surface: HTMLElement) {
  const lines: Box[] = []
  const origin = surface.getBoundingClientRect()
  const nodes = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    if (!node.textContent?.trim()) continue
    let left = origin.left,
      right = origin.right,
      top = origin.top,
      bottom = origin.bottom
    for (let el = node.parentElement; el; el = el.parentElement) {
      const style = getComputedStyle(el)
      if (style.visibility !== 'visible' || Number(style.opacity) === 0) {
        right = left
        break
      }
      if (style.overflow !== 'visible') {
        const r = el.getBoundingClientRect()
        left = Math.max(left, r.left)
        right = Math.min(right, r.right)
        top = Math.max(top, r.top)
        bottom = Math.min(bottom, r.bottom)
      }
      if (el === heading) break
    }
    if (right <= left || bottom <= top) continue
    range.selectNodeContents(node)
    for (const rect of range.getClientRects()) {
      const box = {
        left: Math.max(rect.left, left) - origin.left,
        right: Math.min(rect.right, right) - origin.left,
        top: Math.max(rect.top, top) - origin.top,
        bottom: Math.min(rect.bottom, bottom) - origin.top,
      }
      if (box.left < box.right && box.top < box.bottom) lines.push(box)
    }
  }
  return lines
}

export function observeText(heading: HTMLElement, surface: HTMLElement) {
  let cache: Box[] | undefined
  const invalidate = () => {
    cache = undefined
  }
  const resize = new ResizeObserver(invalidate)
  resize.observe(surface)
  resize.observe(heading)
  const mutation = new MutationObserver(invalidate)
  mutation.observe(heading, {
    attributes: true,
    childList: true,
    characterData: true,
    subtree: true,
  })
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  heading.addEventListener('transitionend', invalidate, options)
  heading.addEventListener('animationend', invalidate, options)
  document.fonts.addEventListener('loadingdone', invalidate, options)
  return {
    blocks(x: number, y: number, fromX?: number, fromY?: number) {
      cache ??= measure(heading, surface)
      return crossesText(cache, x, y, fromX, fromY)
    },
    dispose() {
      listeners.abort()
      resize.disconnect()
      mutation.disconnect()
    },
  }
}
