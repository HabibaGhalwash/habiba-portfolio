import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/*
  Puffer-jacket landing intro.
  The whole screen is a pink puffer jacket with big inflated letters. Drag the
  "PULL ME" zipper down and the jacket unzips, opening up onto the portfolio.

  • Two halves (left / right) are clipped with a V-shaped polygon that follows the zipper slider.
  • The zipper teeth are dashed strokes along the polygon edge (left row + right row interlock).
  • Everything is updated straight on the DOM every frame (no React re-render while dragging).
  • Release past ~55% and it finishes by itself; release earlier and the slider drops back up.
  • Keyboard: focus the zipper and press Enter / Space. A "Skip" button is always there.
*/

const WORDS = ['HABIBA', 'Portfolio']
const TOOTH = 10 // length of one tooth + gap, in px (dash pattern below)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function shouldSkip() {
  try {
    if (location.hash && location.hash !== '#') return true
    if (new URLSearchParams(location.search).has('nozip')) return true
    if (window.scrollY > 40) return true
  } catch {
    /* ignore */
  }
  return false
}

/* One half of the jacket: quilted bands, inflated lettering, and the zipper tape + teeth for its own edge. */
function Half({ side, W, H, refs, layout }) {
  const uid = `z${side}`
  const bandH = clamp(H / 4.2, 140, 260)
  const n = Math.ceil(H / bandH) + 1
  const bands = Array.from({ length: n }, (_, i) => i)
  return (
    <svg className="zip-art" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" ref={refs.svg}>
      <defs>
        <linearGradient id={`${uid}-band`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a140d" />
          <stop offset=".07" stopColor="#5a3226" />
          <stop offset=".26" stopColor="#9a6a58" />
          <stop offset=".46" stopColor="#6e4033" />
          <stop offset=".82" stopColor="#5a3226" />
          <stop offset="1" stopColor="#f3a9bc" />
        </linearGradient>
        <linearGradient id={`${uid}-side`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#1a0b07" stopOpacity=".38" />
          <stop offset=".18" stopColor="#1a0b07" stopOpacity="0" />
          <stop offset=".82" stopColor="#1a0b07" stopOpacity="0" />
          <stop offset="1" stopColor="#1a0b07" stopOpacity=".38" />
        </linearGradient>
        <filter id={`${uid}-wob`} x="-2%" y="-2%" width="104%" height="104%">
          <feTurbulence type="fractalNoise" baseFrequency="0.005 0.028" numOctaves="2" seed="4" result="t" />
          <feDisplacementMap in="SourceGraphic" in2="t" scale="18" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id={`${uid}-streak`} x="-5%" y="-300%" width="110%" height="700%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
        {/* inflated, glossy lettering: blurred alpha used as a height map for the lights */}
        <filter id={`${uid}-puff`} x="-6%" y="-14%" width="112%" height="128%" colorInterpolationFilters="sRGB">
          <feMorphology in="SourceAlpha" operator="dilate" radius="3" result="grow" />
          <feFlood floodColor="#3a1d14" result="ink" />
          <feComposite in="ink" in2="grow" operator="in" result="outline" />
          {/* inner shade (bottom-right) */}
          <feOffset in="SourceAlpha" dx="-7" dy="-9" result="o1" />
          <feGaussianBlur in="o1" stdDeviation="7" result="b1" />
          <feComposite in="SourceAlpha" in2="b1" operator="out" result="e1" />
          <feFlood floodColor="#d9b95a" floodOpacity=".85" />
          <feComposite in2="e1" operator="in" result="shade" />
          {/* inner highlight (top-left) */}
          <feOffset in="SourceAlpha" dx="6" dy="8" result="o2" />
          <feGaussianBlur in="o2" stdDeviation="5" result="b2" />
          <feComposite in="SourceAlpha" in2="b2" operator="out" result="e2" />
          <feFlood floodColor="#fffdf0" floodOpacity=".95" />
          <feComposite in2="e2" operator="in" result="hi" />
          <feOffset in="grow" dx="0" dy="12" result="so" />
          <feGaussianBlur in="so" stdDeviation="9" result="sb" />
          <feFlood floodColor="#f3a9bc" floodOpacity=".5" />
          <feComposite in2="sb" operator="in" result="shadow" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="outline" />
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="shade" />
            <feMergeNode in="hi" />
          </feMerge>
        </filter>
      </defs>

      <rect width={W} height={H} fill="#5a3226" />
      <g filter={`url(#${uid}-wob)`}>
        {bands.map((i) => (
          <rect key={i} x={-30} y={i * bandH - bandH * 0.1} width={W + 60} height={bandH * 0.98} rx={bandH * 0.22} fill={`url(#${uid}-band)`} />
        ))}
      </g>
      <g filter={`url(#${uid}-streak)`} opacity=".7">
        {bands.map((i) => (
          <rect key={i} x={W * 0.04} y={i * bandH + bandH * 0.2} width={W * 0.92} height="5" rx="2.5" fill="#fff" />
        ))}
      </g>
      <rect width={W} height={H} fill={`url(#${uid}-side)`} />

      <g filter={`url(#${uid}-puff)`} fill="#f4eba9" textAnchor="middle" stroke="#f4eba9" strokeLinejoin="round" strokeWidth={layout.fs1 * 0.01}>
        <text ref={refs.t1} x={W / 2} y={layout.y1} fontSize={layout.fs1} fontFamily="'Bricolage Grotesque','Arial Black',sans-serif" fontWeight="800" letterSpacing={-layout.fs1 * 0.05}>
          {WORDS[0]}
        </text>
        <text ref={refs.t2} x={W / 2 + layout.fs1 * 0.12} y={layout.y2} fontSize={layout.fs2} fontFamily="'Mrs Saint Delafield',cursive" stroke="#f4eba9" strokeWidth={layout.fs2 * 0.012}>
          {WORDS[1]}
        </text>
      </g>

      {/* zipper tape + teeth, updated every frame */}
      <path ref={refs.tape} fill="none" stroke="#f3a9bc" strokeWidth="26" strokeLinejoin="round" />
      <path ref={refs.tapeEdge} fill="none" stroke="#7e2d47" strokeWidth="8" strokeLinejoin="round" opacity=".28" />
      <path ref={refs.stitch} fill="none" stroke="#ffd6df" strokeWidth="1.6" strokeDasharray="5 5" opacity=".75" strokeLinejoin="round" />
      <path ref={refs.toothBase} fill="none" stroke="#2a140d" strokeWidth="11" strokeLinejoin="round" />
      <path ref={refs.teeth} fill="none" stroke="#eef1f6" strokeWidth="8" strokeLinejoin="round" />
    </svg>
  )
}

export default function ZipperIntro() {
  const [active, setActive] = useState(() => !shouldSkip())
  const [size, setSize] = useState(() => ({ W: window.innerWidth, H: window.innerHeight }))
  const [layout, setLayout] = useState(() => ({ fs1: 200, fs2: 150, y1: 300, y2: 460 }))

  const root = useRef(null)
  const halfL = useRef(null)
  const halfR = useRef(null)
  const slider = useRef(null)
  const refsL = { svg: useRef(null), t1: useRef(null), t2: useRef(null), tape: useRef(null), tapeEdge: useRef(null), stitch: useRef(null), toothBase: useRef(null), teeth: useRef(null) }
  const refsR = { svg: useRef(null), t1: useRef(null), t2: useRef(null), tape: useRef(null), tapeEdge: useRef(null), stitch: useRef(null), toothBase: useRef(null), teeth: useRef(null) }
  const api = useRef({ finish: () => {} })

  // lock page scroll while the jacket is closed
  useEffect(() => {
    if (!active) return
    const html = document.documentElement
    html.classList.add('zipping')
    return () => html.classList.remove('zipping')
  }, [active])

  useEffect(() => {
    if (!active) return
    const onResize = () => setSize({ W: window.innerWidth, H: window.innerHeight })
    addEventListener('resize', onResize)
    return () => removeEventListener('resize', onResize)
  }, [active])

  // size the two words so each one spans the jacket (measured, so it works with any font)
  useLayoutEffect(() => {
    if (!active) return
    const { W, H } = size
    const el1 = refsL.t1.current
    const el2 = refsL.t2.current
    if (!el1 || !el2) return
    const fit = () => {
      const w1 = el1.getBBox().width || 1
      const w2 = el2.getBBox().width || 1
      const cur1 = parseFloat(el1.getAttribute('font-size')) || 200
      const cur2 = parseFloat(el2.getAttribute('font-size')) || 150
      const portrait = H / W > 1.3
      const target = W * (portrait ? 0.94 : 0.9)
      let fs1 = (cur1 * target * (portrait ? 0.94 : 0.9)) / w1
      let fs2 = (cur2 * target * (portrait ? 0.7 : 0.5)) / w2
      const cap = 0.72
      const gap = fs1 * 0.3
      const block = fs1 * cap + fs2 * 0.3 + gap
      const room = H * 0.78
      if (block > room) {
        const k = room / block
        fs1 *= k
        fs2 *= k
      }
      const totalH = fs1 * cap + fs2 * 0.3 + gap
      const top = (H - totalH) / 2 + H * 0.02
      const y1 = top + fs1 * cap
      const y2 = y1 + gap + fs2 * 0.3
      setLayout((p) => (Math.abs(p.fs1 - fs1) + Math.abs(p.fs2 - fs2) + Math.abs(p.y1 - y1) < 0.5 ? p : { fs1, fs2, y1, y2 }))
    }
    fit()
    let alive = true
    document.fonts?.ready.then(() => alive && fit())
    Promise.all([document.fonts?.load("100px 'Mrs Saint Delafield'"), document.fonts?.load("800 100px 'Bricolage Grotesque'")]).then(() => alive && fit()).catch(() => {})
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, size.W, size.H, layout.fs1, layout.fs2])

  // the zipper itself
  useEffect(() => {
    if (!active) return
    const { W, H } = size
    const cx = W / 2
    const s0 = H * 0.22
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const S = { s: s0, target: s0, drag: false, grab: 0, finishing: false, fo: 0, touched: false, vel: 0, last: performance.now() }
    let raf = 0
    let finished = false

    const lines = (xEdge, s, dir) => {
      // path of one zipper row: down the V edge to the slider, then straight down the closed seam
      const sx = cx + dir * 3
      const ex = xEdge + dir * 3
      return `M${ex.toFixed(1)} -10 L${sx.toFixed(1)} ${s.toFixed(1)} L${sx.toFixed(1)} ${H + 20}`
    }

    const render = (t) => {
      const p = clamp((S.s - s0) / (H - s0), 0, 1)
      const tan = 0.13 + 0.66 * p * p * (3 - 2 * p)
      const g = S.s * tan
      const xl = Math.max(-40, cx - g)
      const xr = Math.min(W + 40, cx + g)
      const ext = 1
      const fo = S.fo
      const e = fo * fo * (3 - 2 * fo)
      const shift = e * W * 0.62

      halfL.current.style.clipPath = `polygon(0px 0px, ${xl + ext}px 0px, ${cx + ext}px ${S.s}px, ${cx + ext}px ${H}px, 0px ${H}px)`
      halfR.current.style.clipPath = `polygon(${xr - ext}px 0px, ${W}px 0px, ${W}px ${H}px, ${cx - ext}px ${H}px, ${cx - ext}px ${S.s}px)`
      halfL.current.style.transform = `translate3d(${-shift}px, ${e * H * 0.05}px, 0) rotate(${-e * 3}deg)`
      halfR.current.style.transform = `translate3d(${shift}px, ${e * H * 0.05}px, 0) rotate(${e * 3}deg)`

      const dl = lines(xl, S.s, -1)
      const dr = lines(xr, S.s, 1)
      const setAll = (r, d, dir) => {
        r.tape.current?.setAttribute('d', d)
        r.tapeEdge.current?.setAttribute('d', d)
        r.stitch.current?.setAttribute('d', d)
        r.toothBase.current?.setAttribute('d', d)
        r.teeth.current?.setAttribute('d', d)
        // the tape sits on the jacket side of the teeth
        r.tape.current?.setAttribute('transform', `translate(${dir * 13.5} 0)`)
        r.tapeEdge.current?.setAttribute('transform', `translate(${dir * 28} 0)`)
        r.stitch.current?.setAttribute('transform', `translate(${dir * 13.5} 0)`)
      }
      setAll(refsL, dl, -1)
      setAll(refsR, dr, 1)
      const off = (S.s * 0.0) % TOOTH
      refsL.teeth.current?.setAttribute('stroke-dasharray', `6 ${TOOTH - 6}`)
      refsL.toothBase.current?.setAttribute('stroke-dasharray', `7 ${TOOTH - 7}`)
      refsR.teeth.current?.setAttribute('stroke-dasharray', `6 ${TOOTH - 6}`)
      refsR.toothBase.current?.setAttribute('stroke-dasharray', `7 ${TOOTH - 7}`)
      refsR.teeth.current?.setAttribute('stroke-dashoffset', String(TOOTH / 2 + off))
      refsR.toothBase.current?.setAttribute('stroke-dashoffset', String(TOOTH / 2 + off))

      // slider rides the zipper; its tab swings a little with the motion
      const hint = !S.touched ? Math.max(0, Math.sin(t / 420)) * 11 : 0
      slider.current.style.transform = `translate3d(${cx - 32}px, ${S.s + hint - 22 + e * H * 0.4}px, 0) rotate(${clamp(S.vel * 0.012, -9, 9)}deg)`
      slider.current.style.opacity = String(1 - smooth(0.1, 0.5, fo))
      root.current.style.opacity = String(1 - smooth(0.82, 1, fo))
      root.current.style.pointerEvents = fo > 0.5 ? 'none' : ''
    }

    const done = () => {
      if (finished) return
      finished = true
      cancelAnimationFrame(raf)
      setActive(false)
    }

    const frame = (t) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.12, (t - S.last) / 1000)
      S.last = t
      const prev = S.s
      if (S.finishing) {
        if (S.s < H + 30) {
          S.s += Math.max(260 * dt, (H + 60 - S.s) * (1 - Math.exp(-dt * 5)))
        } else {
          S.fo = Math.min(1, S.fo + dt / (reduced ? 0.25 : 0.95))
          if (S.fo >= 1) return done()
        }
      } else if (S.drag) {
        S.s += (S.target - S.s) * (1 - Math.exp(-dt * 26))
      } else {
        // let go early: gravity pulls the slider back to where it started
        S.s += (s0 - S.s) * (1 - Math.exp(-dt * 6))
      }
      S.vel += ((S.s - prev) / Math.max(dt, 0.001) - S.vel) * 0.25
      render(t)
    }

    const finish = () => {
      if (S.finishing) return
      S.finishing = true
      S.drag = false
      S.touched = true
      if (reduced) {
        S.s = H + 40
        S.fo = 0.6
      }
    }
    api.current.finish = finish

    const el = slider.current
    const down = (e) => {
      S.drag = true
      S.touched = true
      S.grab = e.clientY - S.s
      S.target = S.s
      el.setPointerCapture?.(e.pointerId)
      el.classList.add('grab')
      e.preventDefault()
    }
    const move = (e) => {
      if (!S.drag) return
      S.target = clamp(e.clientY - S.grab, s0 * 0.4, H + 40)
      if (S.target > H * 0.97) finish()
    }
    const up = () => {
      if (!S.drag) return
      S.drag = false
      el.classList.remove('grab')
      if (S.s > H * 0.55) finish()
    }
    const key = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        finish()
      }
    }
    const onHash = () => finish()

    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('keydown', key)
    addEventListener('hashchange', onHash)
    raf = requestAnimationFrame(frame)
    render(performance.now())

    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('keydown', key)
      removeEventListener('hashchange', onHash)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, size.W, size.H])

  if (!active) return null

  return (
    <div className="zip" ref={root} role="region" aria-label="Portfolio intro. Pull the zipper down to open it.">
      <div className="zip-half" ref={halfL}>
        <Half side="l" W={size.W} H={size.H} refs={refsL} layout={layout} />
      </div>
      <div className="zip-half" ref={halfR}>
        <Half side="r" W={size.W} H={size.H} refs={refsR} layout={layout} />
      </div>

      <div className="zip-slider" ref={slider} role="button" tabIndex={0} aria-label="Zipper. Drag down, or press Enter, to open the portfolio.">
        <svg width="64" height="214" viewBox="0 0 64 214" aria-hidden="true">
          <defs>
            <linearGradient id="zs-metal" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#8b93a1" />
              <stop offset=".35" stopColor="#f6f8fb" />
              <stop offset=".7" stopColor="#c3c9d4" />
              <stop offset="1" stopColor="#7c8493" />
            </linearGradient>
            <linearGradient id="zs-tab" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#e6d98a" />
              <stop offset=".4" stopColor="#fff6bf" />
              <stop offset="1" stopColor="#dccb72" />
            </linearGradient>
          </defs>
          <g className="zip-tab">
            <rect x="18" y="62" width="28" height="144" rx="14" fill="url(#zs-tab)" stroke="#3a1d14" strokeWidth="2.5" />
            <circle cx="32" cy="76" r="4" fill="#3a1d14" opacity=".85" />
            <text transform="rotate(90 32 142)" x="32" y="142" textAnchor="middle" dominantBaseline="central" fontFamily="'Bricolage Grotesque','Arial Black',sans-serif" fontWeight="800" fontSize="15" letterSpacing="2" fill="#3a1d14">
              PULL ME
            </text>
          </g>
          <path d="M16 2h32c5 0 8 3 9 8l4 38c.5 5-3 9-8 9H11c-5 0-8-4-8-9l4-38c1-5 4-8 9-8Z" fill="url(#zs-metal)" stroke="#2a140d" strokeWidth="2.5" />
          <rect x="22" y="14" width="20" height="26" rx="8" fill="#2a140d" opacity=".78" />
          <rect x="25" y="18" width="14" height="4" rx="2" fill="#fff" opacity=".35" />
        </svg>
      </div>

      <button type="button" className="zip-skip" onClick={() => api.current.finish()}>
        Skip intro
      </button>
    </div>
  )
}

