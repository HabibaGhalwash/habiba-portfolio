import { useCallback, useEffect, useRef, useState } from 'react'
import rig from '../assets/avatar/rig.json'
import baseUrl from '../assets/avatar/base.webp'
import depthUrl from '../assets/avatar/depth.webp'
import irisLeftUrl from '../assets/avatar/iris-left.png'
import irisRightUrl from '../assets/avatar/iris-right.png'
import skinLeftUrl from '../assets/avatar/skin-left.webp'
import skinRightUrl from '../assets/avatar/skin-right.webp'
import { createPortrait } from '../lib/livingPortrait'
import Reveal from './Reveal'

/*
  Habiba's living portrait. The engine lives in src/lib/livingPortrait.js.
  • Move the mouse: she wakes up, her eyes follow you and she blinks.
  • Hover her eyes / nose / mouth: she winks, crosses her eyes, blows a kiss.
  • Tap: brows = angry, eye = ouch, nose = sneeze, mouth = kiss, cheek = puffs, chin = laughs.
  • Grab and pull any part of her: the skin stretches like dough and ripples back.
  • Shake the mouse, scroll, hover "Contact" - and leave her alone for a bit to see her idle acts.
*/

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = reject
    i.src = src
  })

export default function AvatarFrame() {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const flyRef = useRef(null)
  const handRef = useRef(null)
  const [fxItems, setFxItems] = useState([])

  const fx = useCallback((kind) => {
    const stamp = Date.now() + Math.random()
    const make = (k, i, extra) => ({ id: `${stamp}-${k}-${i}`, kind: k, delay: i * 0.08, ...extra })
    let batch
    if (kind === 'z') batch = [0, 1, 2].map((i) => make('z', i, { left: 66 + i * 5, top: 20 - i * 3, delay: i * 0.6 }))
    else if (kind === 'tear') batch = [0, 1].map((i) => make('tear', i, { left: i ? 55.5 : 44.5, top: i ? 28 : 30, delay: i * 0.15 }))
    else batch = Array.from({ length: 7 }, (_, i) => make(i % 2 === 0 ? 'heart' : 'sparkle', i, { left: 25 + Math.random() * 50 }))
    setFxItems((h) => [...h, ...batch])
    setTimeout(() => setFxItems((h) => h.filter((x) => !batch.includes(x))), 3200)
  }, [])

  useEffect(() => {
    let disposed = false
    let dispose = () => {}
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    Promise.all([baseUrl, depthUrl, irisLeftUrl, irisRightUrl, skinLeftUrl, skinRightUrl].map(loadImage))
      .then(([base, depth, spL, spR, skL, skR]) => {
        if (disposed) return
        dispose = createPortrait({
          wrap: wrapRef.current,
          canvas: canvasRef.current,
          fly: flyRef.current,
          hand: handRef.current,
          assets: { base, depth, spL, spR, skL, skR, rig },
          fx,
          reduced,
        })
      })
      .catch(() => {})
    return () => {
      disposed = true
      dispose()
    }
  }, [fx])

  return (
    <Reveal className="frame">
      <div className="hi">Hi! 👋</div>
      <div
        className="avw"
        ref={wrapRef}
        role="img"
        aria-label="Animated cartoon portrait of Habiba. Move your mouse over her, tap her, or drag her skin to play."
      >
        <div className="fl">
          <canvas ref={canvasRef} className="av3d" />
          <div className="props" aria-hidden="true">
            <svg className="pfly" ref={flyRef} viewBox="0 0 32 32">
              <path className="wing" d="M15 15C12 9.500 4.500 8.500 2 13c2.500 4.500 10 4.500 13 2z" />
              <path className="wing r" d="M17 15c3-5.500 10.500-6.500 13-2-2.500 4.500-10 4.500-13 2z" />
              <ellipse cx="16" cy="19.500" rx="4" ry="6.500" />
              <circle cx="16" cy="11.500" r="3.300" />
            </svg>
            <svg className="phand" ref={handRef} viewBox="0 0 32 32">
              <path className="open" d="M10.500 16.500V8.200a1.800 1.800 0 0 1 3.600 0V14v-8a1.800 1.800 0 0 1 3.600 0V14 7a1.800 1.800 0 0 1 3.600 0v8-5a1.800 1.800 0 0 1 3.600 0v10.500c0 5-3.400 8.500-8.400 8.500-3.600 0-5.700-1.600-7.600-4.600l-3.500-5.600c-.6-1 .1-2.200 1.200-2.400 1-.2 1.900.2 2.600 1z" />
              <path className="grab" d="M10.500 17v-3.300a1.800 1.800 0 0 1 3.600 0V14v-1.800a1.800 1.800 0 0 1 3.600 0V14v-1.300a1.800 1.800 0 0 1 3.600 0V14v-.3a1.800 1.800 0 0 1 3.600 0v6.800c0 5-3.400 8.500-8.400 8.500-3.600 0-5.700-1.600-7.600-4.600l-2.300-3.700c-.6-1 .1-2.200 1.200-2.400 1-.2 1.900.2 2.700 1z" />
            </svg>
          </div>
        </div>
      </div>
      {fxItems.map((h) => (
        <span
          key={h.id}
          className={`fx fx--${h.kind}`}
          style={{ left: `${h.left ?? 50}%`, top: h.top != null ? `${h.top}%` : undefined, animationDelay: `${h.delay}s` }}
          aria-hidden="true"
        >
          {h.kind === 'heart' ? (
            <svg viewBox="0 0 64 64" role="presentation" aria-hidden="true">
              <defs>
                <linearGradient id={`hg-${h.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffb4d1" />
                  <stop offset="50%" stopColor="#f77bb2" />
                  <stop offset="100%" stopColor="#d44287" />
                </linearGradient>
              </defs>
              <path d="M32 56 10 33.8C3.5 27.3 3.5 16.7 10 10.3 14.6 5.9 21.5 6.6 26 11.3L32 17.6l6-6.3c4.5-4.7 11.4-5.4 16-.9 6.5 6.4 6.5 16.9 0 23.5L32 56Z" fill={`url(#hg-${h.id})`} />
            </svg>
          ) : h.kind === 'sparkle' ? (
            <svg viewBox="0 0 64 64" role="presentation" aria-hidden="true">
              <path d="M32 10v11M32 43v11M10 32h11M43 32h11M17.5 17.5l7.8 7.8M38.7 38.7l7.8 7.8M46.5 17.5l-7.8 7.8M25.3 38.7l-7.8 7.8" stroke="#f4d35e" strokeWidth="5" strokeLinecap="round" />
              <circle cx="32" cy="32" r="7" fill="#f6e7a3" opacity=".7" />
            </svg>
          ) : h.kind === 'z' ? (
            <b>z</b>
          ) : null}
        </span>
      ))}
    </Reveal>
  )
}
