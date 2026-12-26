// Screen-space pan offsets relative to the plan center. Preserve the point
// under the pointer (or the midpoint of both fingers) when zooming.
type Point = { x: number; y: number }
export type View = Point & { z: number }
const home = { x: 0, y: 0, z: 1 }
export function around(v: View, factor: number, anchor: Point, move: Point = home): View {
  const z = Math.max(0.8, Math.min(v.z * factor, 8))
  return {
    x: anchor.x + ((v.x - anchor.x) * z) / v.z + move.x,
    y: anchor.y + ((v.y - anchor.y) * z) / v.z + move.y,
    z,
  }
}
export function mapView(panel: HTMLDivElement) {
  const svg = panel.querySelector('svg')!
  const original = svg.viewBox.baseVal
  const w = original.width,
    h = original.height
  const pointers = new Map<number, Point>()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let v = home,
    frame = 0,
    anim = 0,
    scale = 1,
    width = 0,
    height = 0
  let start = home as Point,
    velocity = { x: 0, y: 0 },
    time = 0,
    drag = false,
    lastTap = 0,
    lastPoint = start
  function measure() {
    width = panel.clientWidth
    height = panel.clientHeight
    scale = Math.min(width / w, height / h) * 0.94
    paint()
  }
  function paint() {
    frame = 0
    if (!scale) return
    const u = scale * v.z
    svg.setAttribute(
      'viewBox',
      [w / 2 - (width / 2 + v.x) / u, h / 2 - (height / 2 + v.y) / u, width / u, height / u].join(' '),
    )
  }
  function apply(next: View) {
    const bound = (offset: number, size: number, screen: number) => {
      const limit = Math.max(0, (size * scale * next.z) / 2 - screen * 0.13)
      return Math.max(-limit, Math.min(limit, offset))
    }
    v = { x: bound(next.x, w, width), y: bound(next.y, h, height), z: next.z }
    if (!frame) frame = requestAnimationFrame(paint)
  }
  function animate(target: View, ms = 235) {
    cancelAnimationFrame(anim)
    if (reduced.matches) return apply(target)
    const from = v,
      begin = performance.now()
    function step(now: number) {
      const n = Math.min(1, Math.max(0, (now - begin) / ms)),
        f = 1 - (1 - n) ** 3
      apply({
        x: from.x + (target.x - from.x) * f,
        y: from.y + (target.y - from.y) * f,
        z: from.z + (target.z - from.z) * f,
      })
      if (n < 1) anim = requestAnimationFrame(step)
    }
    anim = requestAnimationFrame(step)
  }
  function point(e: MouseEvent) {
    const r = panel.getBoundingClientRect()
    return { x: e.clientX - r.left - width / 2, y: e.clientY - r.top - height / 2 }
  }
  function wheel(e: WheelEvent) {
    e.preventDefault()
    cancelAnimationFrame(anim)
    apply(
      around(
        v,
        Math.exp(-Math.max(-160, Math.min(160, e.deltaY * (e.deltaMode ? 15 : 1))) * 0.003),
        point(e),
      ),
    )
  }
  function down(e: PointerEvent) {
    if (e.button !== 0 || pointers.size >= 2) return
    cancelAnimationFrame(anim)
    panel.setPointerCapture(e.pointerId)
    start = point(e)
    pointers.set(e.pointerId, start)
    drag = pointers.size > 1
    velocity = { x: 0, y: 0 }
    time = e.timeStamp
  }
  function move(e: PointerEvent) {
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1]
    const next = point(e),
      dx = next.x - prev.x,
      dy = next.y - prev.y,
      dt = Math.max(8, e.timeStamp - time)
    if (!drag && Math.hypot(next.x - start.x, next.y - start.y) < 4) return
    drag = true
    time = e.timeStamp
    pointers.set(e.pointerId, next)
    if (other) {
      const distance = (p: Point) => Math.hypot(p.x - other.x, p.y - other.y)
      apply(
        around(
          v,
          distance(next) / Math.max(1, distance(prev)),
          { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 },
          { x: dx / 2, y: dy / 2 },
        ),
      )
      velocity = { x: 0, y: 0 }
    } else {
      velocity = { x: dx / dt, y: dy / dt }
      apply({ ...v, x: v.x + dx, y: v.y + dy })
    }
  }
  function release(e: PointerEvent) {
    if (!pointers.delete(e.pointerId) || pointers.size || e.type !== 'pointerup') return
    const pos = point(e)
    if (!drag) {
      if (
        lastTap > 0 &&
        e.timeStamp - lastTap < 315 &&
        Math.hypot(pos.x - lastPoint.x, pos.y - lastPoint.y) < 30
      ) {
        animate(around(v, v.z >= 7.9 ? 1 / v.z : 2, pos))
        lastTap = 0
      } else {
        lastTap = e.timeStamp
        lastPoint = pos
      }
    } else if (!reduced.matches && e.timeStamp - time < 70) {
      const coast = (n: number) => Math.max(-140, Math.min(140, n * 64))
      animate({ ...v, x: v.x + coast(velocity.x), y: v.y + coast(velocity.y) }, 220)
    }
  }
  measure()
  const observer = new ResizeObserver(measure)
  observer.observe(panel)
  const controller = new AbortController(),
    signal = controller.signal
  panel.addEventListener('wheel', wheel, { signal, passive: false })
  panel.addEventListener('pointerdown', down, { signal })
  panel.addEventListener('pointermove', move, { signal })
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    panel.addEventListener(name, release, { signal })
  return {
    zoom: (n: number) => animate(around(v, n, home), 180),
    reset: () => animate(home),
    focus: (room: SVGGElement) => {
      const b = room.getBBox()
      const z = Math.min(
        4,
        Math.max(2.3, Math.min((width * 0.38) / b.width, (height * 0.29) / b.height) / scale),
      )
      animate(
        { x: (w / 2 - b.x - b.width / 2) * scale * z, y: (h / 2 - b.y - b.height / 2) * scale * z, z },
        285,
      )
    },
    destroy: () => {
      observer.disconnect()
      controller.abort()
      cancelAnimationFrame(anim)
      cancelAnimationFrame(frame)
    },
  }
}
