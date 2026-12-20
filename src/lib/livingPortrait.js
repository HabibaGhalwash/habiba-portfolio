/*
  Living portrait engine for Habiba's avatar.

  Same idea as the "living portrait" example:
  • the face is a soft, stretchy sheet drawn in WebGL (a damped wave equation) - grab her skin, pull it,
    and it stretches like dough and ripples back. The sheet can never fold over itself.
  • the eyes are whole "states" (16 gaze directions x 3 distances, half / closed lids, winks, cross-eyed,
    heart eyes, star eyes ...). Only ONE state is on screen at a time and changes are a crossfade of 70ms or less.
  • eyebrows, smile, kiss and puffed cheeks are soft warps of the same sheet.
  • she wakes up on the first move, follows the cursor, blinks, reacts to hover / tap / pull / shaking /
    scrolling, and plays little idle acts when nobody is around.

  A depth map still turns her head toward the cursor (parallax) so she stays 3D.
*/

const SZ = 820 // the portrait is an 820 x 820 picture
const OVER = 1.7 // the sheet is 170% of the picture so skin can stretch past its edges
const N = 80
const M = N + 1
const SPAN = OVER / N
const ORIGIN = 0.5 - OVER / 2
const WOBBLE = 2.3 * 2 * Math.PI
const REACH = 0.085 / SPAN
const C = REACH * WOBBLE
const GAMMA = 2 * 0.14 * WOBBLE
const NU = 0.2 * C
const STEP = 1 / 240

// landmarks of her face, as fractions of the picture
const LM = {
  brow: [0.5, 0.2],
  nose: [0.512, 0.309],
  mouth: [0.512, 0.351],
  eyes: [0.506, 0.2465],
}
const SPOT = { nose: LM.nose, cheekR: [0.613, 0.305], cheekL: [0.412, 0.311], mouth: LM.mouth }

// 16 gaze directions, counter-clockwise from "east" (the viewer's right)
const RING_ANGLE = (k) => (k * Math.PI) / 8
const RX = 8.8 // how far an iris can travel sideways inside the eye, px of the 820 picture
const RY = 3.6

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const tracePath = (ctx, pts) => {
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}

/* ───────────────────────── eye states (whole pictures of the eye area) ───────────────────────── */

function makeEyeFactory({ base, spL, spR, skL, skR, rig }) {
  const PX = 322, PY = 166, PW = 192, PH = 66 // the patch of the picture that holds both eyes
  const skins = { L: skL, R: skR }
  const tmp = { L: document.createElement('canvas'), R: document.createElement('canvas') }
  const cache = new Map()

  const closeLid = (ctx, k, q) => {
    const m = rig.sq[k]
    const [bx, by, bw, bh] = m.box
    const t = tmp[k]
    if (t.width !== bw || t.height !== bh) {
      t.width = bw
      t.height = bh
    }
    const t2 = t.getContext('2d')
    t2.globalCompositeOperation = 'source-over'
    t2.clearRect(0, 0, bw, bh)
    t2.drawImage(ctx.canvas, bx - PX, by - PY, bw, bh, 0, 0, bw, bh)
    t2.globalCompositeOperation = 'destination-in'
    t2.save()
    t2.translate(-bx, -by)
    tracePath(t2, m.poly)
    t2.fill()
    t2.restore()
    t2.globalCompositeOperation = 'source-over'
    ctx.save()
    ctx.translate(-PX, -PY)
    ctx.drawImage(skins[k], bx, by, bw, bh)
    ctx.translate(m.anchor[0], m.anchor[1])
    ctx.rotate(m.ang)
    ctx.scale(1, 1 - 0.9 * q)
    ctx.rotate(-m.ang)
    ctx.translate(-m.anchor[0], -m.anchor[1])
    ctx.drawImage(t, bx, by)
    ctx.restore()
  }

  const heart = (ctx, cx, cy, s) => {
    const g = ctx.createLinearGradient(cx, cy - s * 0.5, cx, cy + s * 0.45)
    g.addColorStop(0, '#ff8fb5')
    g.addColorStop(1, '#d4306f')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(cx, cy + s * 0.42)
    ctx.bezierCurveTo(cx + s * 0.72, cy - s * 0.02, cx + s * 0.46, cy - s * 0.56, cx, cy - s * 0.2)
    ctx.bezierCurveTo(cx - s * 0.46, cy - s * 0.56, cx - s * 0.72, cy - s * 0.02, cx, cy + s * 0.42)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,.75)'
    ctx.beginPath()
    ctx.ellipse(cx - s * 0.2, cy - s * 0.18, s * 0.1, s * 0.06, -0.6, 0, 7)
    ctx.fill()
  }
  const star = (ctx, cx, cy, s) => {
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const r = i % 2 ? s * 0.22 : s * 0.55
      ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    }
    ctx.closePath()
    const g = ctx.createLinearGradient(cx, cy - s * 0.5, cx, cy + s * 0.5)
    g.addColorStop(0, '#ffe98a')
    g.addColorStop(1, '#f1a919')
    ctx.fillStyle = g
    ctx.fill()
  }
  const spiral = (ctx, cx, cy, s) => {
    ctx.strokeStyle = '#3b2a22'
    ctx.lineWidth = 2.3
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (let i = 0; i <= 70; i++) {
      const a = i * 0.34
      const r = (i / 70) * s * 0.5
      ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    }
    ctx.stroke()
  }

  function spec(name) {
    switch (name) {
      case 'rest': return {}
      case 'half': return { lidL: 0.5, lidR: 0.5 }
      case 'closed': return { lidL: 0.92, lidR: 0.92 }
      case 'winkL': return { lidL: 0.92 }
      case 'winkR': return { lidR: 0.92 }
      case 'cross': return { oxL: 6.8, oxR: -6.8, oyL: 1.2, oyR: 1.2 }
      case 'shock': return { scale: 0.7 }
      case 'hearts': return { glyph: heart }
      case 'stars': return { glyph: star }
      case 'dizzy': return { glyph: spiral }
      case 'sleepy': return { lidL: 0.6, lidR: 0.6, oyL: 2, oyR: 2 }
      default: {
        const m = /^g(\d+)_(\d)$/.exec(name)
        if (m) {
          const a = RING_ANGLE(+m[1])
          const r = +m[2] / 3
          const ox = Math.cos(a) * RX * r
          const oy = -Math.sin(a) * RY * r
          return { oxL: ox, oxR: ox, oyL: oy, oyR: oy }
        }
        return {}
      }
    }
  }

  const draw = (ctx, name) => {
    const s = spec(name)
    ctx.clearRect(0, 0, PW, PH)
    ctx.drawImage(base, PX, PY, PW, PH, 0, 0, PW, PH)
    ctx.save()
    ctx.translate(-PX, -PY)
    const eyes = [
      ['L', spL, rig.spL, rig.openL, s.oxL || 0, s.oyL || 0],
      ['R', spR, rig.spR, rig.openR, s.oxR || 0, s.oyR || 0],
    ]
    for (const [, img, [x, y, w, h], poly, ox, oy] of eyes) {
      ctx.save()
      tracePath(ctx, poly)
      ctx.clip()
      if (s.glyph) s.glyph(ctx, x + w / 2 + ox, y + h / 2 + oy, 25)
      else {
        const k = s.scale || 1
        ctx.drawImage(img, x + ox + (w - w * k) / 2, y + oy + (h - h * k) / 2, w * k, h * k)
      }
      ctx.restore()
    }
    ctx.restore()
    if (s.lidL) closeLid(ctx, 'L', s.lidL)
    if (s.lidR) closeLid(ctx, 'R', s.lidR)
  }

  return {
    PX, PY, PW, PH,
    get(name) {
      let c = cache.get(name)
      if (!c) {
        c = document.createElement('canvas')
        c.width = PW
        c.height = PH
        draw(c.getContext('2d'), name)
        cache.set(name, c)
      }
      return c
    },
  }
}

/* ───────────────────────── the engine ───────────────────────── */

export function createPortrait({ wrap, canvas, fly, hand, assets, fx, reduced }) {
  const { base, depth } = assets
  const eyes = makeEyeFactory(assets)
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true })

  // ---- no WebGL: a still portrait with open eyes, drawn flat
  if (!gl) {
    const g2 = canvas.getContext('2d')
    canvas.width = SZ
    canvas.height = SZ
    g2.drawImage(base, 0, 0, SZ, SZ)
    g2.drawImage(eyes.get('rest'), eyes.PX, eyes.PY)
    return () => {}
  }

  const VS = `attribute vec2 a, d; attribute float s; varying vec2 vUv; varying float vS;
    uniform vec2 lean; uniform float overS;
    void main(){ vUv = a; vS = s; vec2 p = a + d + lean; gl_Position = vec4(vec2(p.x-.5, .5-p.y)*2./overS, 0., 1.); }`
  const FS = `precision highp float; varying vec2 vUv; varying float vS;
    uniform sampler2D faceA, faceB, depth; uniform float fade; uniform vec2 par;
    void main(){
      vec2 u = vUv;
      if(u.x<0.||u.y<0.||u.x>1.||u.y>1.){ gl_FragColor = vec4(0.); return; }
      float d0 = texture2D(depth,u).r;   vec2 u1 = u - par*.028*(d0-.45);
      float d1 = texture2D(depth,u1).r;  vec2 u2 = u - par*.028*(d1-.45);
      float d2 = texture2D(depth,u2).r;  vec2 u3 = u - par*.028*(d2-.45);
      vec4 c = mix(texture2D(faceA,u3), texture2D(faceB,u3), fade);
      if(c.a<.004){ gl_FragColor = vec4(0.); return; }
      gl_FragColor = vec4(c.rgb*vS, c.a);
    }`
  const sh = (t, s) => {
    const o = gl.createShader(t)
    gl.shaderSource(o, s)
    gl.compileShader(o)
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o))
    return o
  }
  const pr = gl.createProgram()
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS))
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS))
  gl.linkProgram(pr)
  gl.useProgram(pr)
  const U = {}
  for (const n of ['lean', 'faceA', 'faceB', 'depth', 'fade', 'par', 'overS']) U[n] = gl.getUniformLocation(pr, n)
  gl.uniform1f(U.overS, OVER)
  gl.uniform1i(U.faceA, 0)
  gl.uniform1i(U.faceB, 1)
  gl.uniform1i(U.depth, 2)

  // ---- the sheet: a damped wave equation on the displacement of each node ----
  const count = M * M
  const ux = new Float32Array(count), uy = new Float32Array(count), vx = new Float32Array(count), vy = new Float32Array(count)
  const rest = new Float32Array(count * 2), dyn = new Float32Array(count * 3)
  const sx = new Float32Array(count), sy = new Float32Array(count)
  const restX = new Float32Array(count), restY = new Float32Array(count)
  for (let j = 0, k = 0; j < M; j++) for (let i = 0; i < M; i++) { rest[k++] = ORIGIN + i * SPAN; rest[k++] = ORIGIN + j * SPAN }
  for (let k = 0; k < count; k++) { restX[k] = rest[k * 2]; restY[k] = rest[k * 2 + 1] }
  const idx = new Uint16Array(N * N * 6)
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * M + i, b = a + 1, c = a + M, d = c + 1
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, rest, gl.STATIC_DRAW)
  const aa = gl.getAttribLocation(pr, 'a')
  gl.enableVertexAttribArray(aa)
  gl.vertexAttribPointer(aa, 2, gl.FLOAT, false, 0, 0)
  const dynBuf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf)
  gl.bufferData(gl.ARRAY_BUFFER, dyn, gl.DYNAMIC_DRAW)
  const ad = gl.getAttribLocation(pr, 'd'), as = gl.getAttribLocation(pr, 's')
  gl.enableVertexAttribArray(ad)
  gl.vertexAttribPointer(ad, 2, gl.FLOAT, false, 12, 0)
  gl.enableVertexAttribArray(as)
  gl.vertexAttribPointer(as, 1, gl.FLOAT, false, 12, 8)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(0, 0, 0, 0)

  // ---- soft warps of the sheet: eyebrows, smile, kiss, puffed cheeks (unit-sized displacement fields) ----
  const g2d = (x, y, cx, cy, sxx, syy) => Math.exp(-(((x - cx) / sxx) ** 2 + ((y - cy) / syy) ** 2))
  const field = (fn) => {
    const fxs = new Float32Array(count), fys = new Float32Array(count)
    for (let k = 0; k < count; k++) {
      const r = fn(rest[k * 2], rest[k * 2 + 1])
      fxs[k] = r[0]
      fys[k] = r[1]
    }
    return [fxs, fys]
  }
  const BL = [0.445, 0.216], BR = [0.567, 0.198], CL = [0.412, 0.311], CR = [0.613, 0.305]
  const browW = (x, y) => [g2d(x, y, BL[0], BL[1], 0.05, 0.03), g2d(x, y, BR[0], BR[1], 0.05, 0.03)]
  const MORPHS = {
    angry: field((x, y) => { const [l, r] = browW(x, y); return [0.005 * l - 0.005 * r, 0.017 * ((x - BL[0]) / 0.045) * l - 0.017 * ((x - BR[0]) / 0.045) * r + 0.007 * (l + r)] }),
    sad: field((x, y) => { const [l, r] = browW(x, y); return [0, -0.015 * ((x - BL[0]) / 0.045) * l + 0.015 * ((x - BR[0]) / 0.045) * r - 0.002 * (l + r)] }),
    raise: field((x, y) => { const [l, r] = browW(x, y); return [0, -0.024 * (l + r)] }),
    smile: field((x, y) => {
      const w = g2d(x, y, LM.mouth[0], LM.mouth[1], 0.075, 0.042)
      const side = (x - LM.mouth[0]) / 0.055
      const cheeks = g2d(x, y, CL[0], CL[1], 0.05, 0.04) + g2d(x, y, CR[0], CR[1], 0.05, 0.04)
      return [0.03 * side * w, -0.02 * Math.min(1, Math.abs(side)) ** 1.4 * w - 0.008 * cheeks]
    }),
    kiss: field((x, y) => { const w = g2d(x, y, LM.mouth[0], LM.mouth[1], 0.07, 0.04); return [-0.5 * (x - LM.mouth[0]) * w, 0.22 * (y - LM.mouth[1]) * w] }),
    puff: field((x, y) => {
      const a = g2d(x, y, CL[0], CL[1], 0.05, 0.05), b = g2d(x, y, CR[0], CR[1], 0.05, 0.05)
      return [0.34 * ((x - CL[0]) * a + (x - CR[0]) * b), 0.34 * ((y - CL[1]) * a + (y - CR[1]) * b)]
    }),
    scrunch: field((x, y) => { const w = g2d(x, y, LM.nose[0], LM.nose[1] - 0.01, 0.05, 0.065); return [-0.26 * (x - LM.nose[0]) * w, -0.2 * (y - LM.nose[1]) * w - 0.006 * w] }),
  }
  const mval = {}, mvel = {}, mgoal = {}
  for (const k of Object.keys(MORPHS)) { mval[k] = 0; mvel[k] = 0; mgoal[k] = 0 }

  // a handful of skin: nodes near the point follow the hand, fully at the centre
  let brush = null
  function takeHold(u, v, radius = 0.22) {
    const list = []
    for (let k = 0; k < count; k++) {
      const dx = rest[k * 2] + ux[k] - u, dy = rest[k * 2 + 1] + uy[k] - v, w = Math.exp(-(dx * dx + dy * dy) / (radius * radius))
      if (w > 0.02) list.push([k, w, ux[k], uy[k]])
    }
    brush = { u, v, list, px: 0, py: 0 }
  }
  // The sheet must never fold over itself: overlapping triangles draw as a comb of cuts.
  // Each row and column is forced back into order with a minimum gap between neighbours.
  const GAP = SPAN * 0.34, lineA = new Float32Array(M), lineB = new Float32Array(M), lineP = new Float32Array(M)
  function order(start, stride, field_, baseArr) {
    for (let i = 0; i < M; i++) { const k = start + i * stride; lineP[i] = baseArr[k] + field_[k] }
    lineA[0] = lineP[0]
    for (let i = 1; i < M; i++) lineA[i] = Math.max(lineP[i], lineA[i - 1] + GAP)
    lineB[N] = lineP[N]
    for (let i = N - 1; i >= 0; i--) lineB[i] = Math.min(lineP[i], lineB[i + 1] - GAP)
    for (let i = 0; i < M; i++) { const k = start + i * stride; field_[k] = (lineA[i] + lineB[i]) / 2 - baseArr[k] }
  }
  function untangle() {
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < M; j++) order(j * M, 1, sx, restX)
      for (let i = 0; i < M; i++) order(i, M, sy, restY)
    }
  }
  let simLeft = 0
  function step(dt) {
    const c2 = C * C, wo2 = WOBBLE * WOBBLE
    for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
      const k = j * M + i, l = k - 1, r = k + 1, t = k - M, b = k + M
      const lx = ux[l] + ux[r] + ux[t] + ux[b] - 4 * ux[k], ly = uy[l] + uy[r] + uy[t] + uy[b] - 4 * uy[k]
      const lvx = vx[l] + vx[r] + vx[t] + vx[b] - 4 * vx[k], lvy = vy[l] + vy[r] + vy[t] + vy[b] - 4 * vy[k]
      vx[k] += (c2 * lx - wo2 * ux[k] - GAMMA * vx[k] + NU * lvx) * dt
      vy[k] += (c2 * ly - wo2 * uy[k] - GAMMA * vy[k] + NU * lvy) * dt
    }
    if (brush) for (const [k, w, u0, v0] of brush.list) {
      const K = 3000 * w, D = 90 * w
      vx[k] += ((u0 + brush.px * w - ux[k]) * K - vx[k] * D) * dt
      vy[k] += ((v0 + brush.py * w - uy[k]) * K - vy[k] * D) * dt
    }
    for (let k = 0; k < count; k++) { ux[k] += vx[k] * dt; uy[k] += vy[k] * dt }
  }
  // a shove from nowhere: sneezes, jolts, a fly landing
  function poke(u, v, dx, dy, radius = 0.09) {
    for (let k = 0; k < count; k++) {
      const ax = rest[k * 2] - u, ay = rest[k * 2 + 1] - v, w = Math.exp(-(ax * ax + ay * ay) / (radius * radius))
      vx[k] += dx * w
      vy[k] += dy * w
    }
  }

  // ---- pictures: two full textures; the patch of eyes is swapped into the one being faded to ----
  const makeTex = (unit, source) => {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    return t
  }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  const full = document.createElement('canvas')
  full.width = full.height = SZ
  const fctx = full.getContext('2d')
  fctx.drawImage(base, 0, 0, SZ, SZ)
  fctx.drawImage(eyes.get('closed'), eyes.PX, eyes.PY)
  let tA = makeTex(0, full)
  let tB = makeTex(1, full)
  makeTex(2, depth)
  // a clone of the alpha, for "is the cursor on her?"
  const am = document.createElement('canvas')
  am.width = am.height = 128
  const actx = am.getContext('2d', { willReadFrequently: true })
  actx.drawImage(base, 0, 0, 128, 128)
  const alphaMap = actx.getImageData(0, 0, 128, 128).data
  const solid = (u, v) => u >= 0 && v >= 0 && u < 1 && v < 1 && alphaMap[(((v * 128) | 0) * 128 + ((u * 128) | 0)) * 4 + 3] > 40

  // ---- what face is on screen ----
  let shown = 'closed', fading = false, fadeT = 0, fadeMs = 1
  function show(name, ms, now) {
    if (name === shown) return
    if (fading && (now - fadeT) / fadeMs > 0.5) { const t = tA; tA = tB; tB = t; fading = false } // snap to whatever was mostly visible
    gl.activeTexture(gl.TEXTURE5)
    gl.bindTexture(gl.TEXTURE_2D, tB)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, eyes.PX, eyes.PY, gl.RGBA, gl.UNSIGNED_BYTE, eyes.get(name))
    shown = name
    fading = true
    fadeT = now
    fadeMs = clamp(ms, 1, 70)
  }

  // ---- moods: an eye state (or null = follow the cursor) plus the warps of the sheet ----
  const MOODS = {
    rest: { eye: null },
    shock: { eye: 'shock', m: { raise: 1 } },
    ouch: { eye: 'closed', m: { angry: 0.7, scrunch: 0.6 } },
    scared: { eye: 'shock', m: { raise: 1, sad: 0.6 } },
    angry: { eye: null, m: { angry: 1 } },
    scrunch: { eye: 'closed', m: { sad: 0.5, scrunch: 1 } },
    dizzy: { eye: 'dizzy', m: { sad: 0.4 } },
    cry: { eye: 'closed', m: { sad: 1 } },
    kiss: { eye: null, m: { kiss: 1 } },
    winkL: { eye: 'winkL', m: { smile: 0.5 } },
    winkR: { eye: 'winkR', m: { smile: 0.5 } },
    cross: { eye: 'cross', m: { scrunch: 0.4 } },
    fish: { eye: 'cross', m: { kiss: 1 } },
    puff: { eye: null, m: { puff: 1 } },
    laugh: { eye: 'closed', m: { smile: 1 } },
    grin: { eye: null, m: { smile: 1 } },
    smug: { eye: null, m: { smile: 0.6, angry: 0.25 } },
    shy: { eye: 'sleepy', m: { smile: 0.5, sad: 0.3 } },
    hearts: { eye: 'hearts', m: { smile: 0.8 } },
    stars: { eye: 'stars', m: { smile: 0.8, raise: 0.5 } },
    deadpan: { eye: null, m: { sad: 0.15 } },
    sick: { eye: 'dizzy', m: { sad: 0.9, scrunch: 0.4 } },
    wind: { eye: 'shock', m: { raise: 0.5 } },
  }
  const GAZE_RING = 16
  // [what, crossfade ms, hold ms, extras]  what = mood name | 'eye:<state>'
  const eye = (k, r) => `eye:g${k}_${r}`
  const ACTS = {
    shifty: [[eye(8, 3), 60, 520], [eye(0, 3), 60, 600], [eye(8, 3), 60, 400], ['eye:rest', 60, 260]],
    roll: [[eye(8, 3), 70, 200], [eye(7, 3), 50, 55], [eye(6, 3), 50, 55], [eye(5, 3), 50, 60], [eye(4, 3), 50, 140], [eye(3, 3), 50, 60], [eye(2, 3), 50, 55], [eye(1, 3), 50, 55], [eye(0, 3), 50, 240], ['eye:rest', 90, 200], ['deadpan', 120, 700]],
    sneeze: [['scrunch', 130, 380], ['half', 90, 120], ['scrunch', 90, 560], ['shock', 50, 300, { jolt: [0.5, 0.6, 0, 1.5, 0.34], lean: [0, 0.03], fx: 'burst' }], ['dizzy', 110, 620], ['shy', 140, 650]],
    doze: [['sleepy', 450, 700, { lean: [0.006, 0.006] }], ['closed', 320, 500, { lean: [0.012, 0.012] }], ['sleepy', 200, 340], ['closed', 400, 1100, { lean: [0.02, 0.02] }], ['closed', 260, 3400, { lean: [0.03, 0.03], fx: 'zzz', wake: 1 }], ['shock', 50, 650, { jolt: [0.5, 0.5, 0, -0.9, 0.3] }]],
    flirt: [['smug', 130, 520], ['winkR', 80, 420], ['kiss', 120, 560], ['hearts', 120, 900, { fx: 'burst' }], ['shy', 160, 620]],
    cheeky: [['winkL', 90, 340], ['grin', 120, 800], ['laugh', 110, 700]],
    cross: [['cross', 140, 800], ['fish', 130, 800], ['puff', 120, 700, { jolt: [0.5, 0.6, 0, -0.25, 0.3] }], ['laugh', 90, 800]],
    sad: [['deadpan', 140, 500], ['cry', 240, 1500, { fx: 'tears' }], ['shy', 200, 520]],
    wow: [['stars', 130, 1000], ['grin', 140, 640]],
    fly: 'fly',
    tug: 'tug',
  }
  const ROTATION = ['shifty', 'fly', 'flirt', 'roll', 'sneeze', 'tug', 'cross', 'doze', 'cheeky', 'wow', 'sad']
  // what each part of her answers to
  const ZONES = {
    hover: { eyeL: 'winkL', eyeR: 'winkR', nose: 'cross', mouth: 'kiss' },
    tap: { brow: 'angry', eyeL: 'ouch', eyeR: 'ouch', nose: 'act:sneeze', mouth: 'kiss', cheek: 'puff', chin: 'laugh', hair: 'wind', body: 'laugh' },
  }
  const zoneAt = (u, v) => {
    if (v > 0.5) return 'body'
    const a = (u - 0.512) / 0.132, b = (v - 0.274) / 0.158
    if (a * a + b * b > 1 || v < 0.13) return 'hair'
    if (v < 0.228) return 'brow'
    if (Math.abs(v - 0.252) < 0.03 && Math.abs(u - 0.45) < 0.034) return 'eyeL'
    if (Math.abs(v - 0.241) < 0.03 && Math.abs(u - 0.562) < 0.034) return 'eyeR'
    if (Math.abs(u - 0.512) < 0.045 && v < 0.325) return 'nose'
    if (v > 0.325 && v < 0.385 && Math.abs(u - 0.512) < 0.08) return 'mouth'
    return v > 0.385 ? 'chin' : 'cheek'
  }

  // ---- state ----
  let ready = true, visible = true, awake = false
  let mx = 0, my = 0, pu = 0.5, pv = 0.5, onHead = false, zone = null, zoneSince = 0
  let lastInput = -1e9, pressed = false, downAt = 0, downU = 0, downV = 0, lastX = 0, lastY = 0, speed = 0, shake = 0
  let moodFace = null, moodUntil = 0, pulls = [], lookAt = null
  let act = null, actI = 0, actT = 0, rotation = [], nextIdle = 16000
  let mood = 'rest', wantEye = null
  let nextBlink = 0, blinkStep = -1, blinkT = 0
  let leanX = 0, leanY = 0, lvX = 0, lvY = 0, wantLean = [0, 0]
  let head = { x: 0, y: 0 }, headPos = { x: 0, y: 0 }, headVel = { x: 0, y: 0 }
  let scrollUntil = 0, lastScroll = scrollY
  let handHeld = false, handGrip = false
  let handFrom = [1.4, 0.9], handTo = [1.4, 0.9], flyFrom = [1.4, 0], flyTo = [1.4, 0], moveT = 0, moveMs = 1, flyPos = [1.4, 0]
  let hatSeed = 0
  const tStart = performance.now()
  let last = tStart
  let raf = 0
  let disposed = false
  const cleanups = []

  const place = (el, u, v) => { if (!el) return; el.style.left = `${u * 100}%`; el.style.top = `${v * 100}%` }
  const ringFor = (dx, dy) => Math.round((((Math.atan2(-dy, dx) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 8))) % GAZE_RING

  function setMood(name) { mood = name }
  function startAct(name, now) {
    endAct()
    const a = ACTS[name]
    act = a === 'fly' ? flyAct() : a === 'tug' ? tugAct() : a
    actI = -1
    actT = now
    advance(now)
  }
  function endAct() {
    act = null
    wantEye = null
    mood = 'rest'
    if (fly) fly.style.opacity = 0
    if (hand) hand.style.opacity = 0
    lookAt = null
    wantLean = [0, 0]
    if (handHeld) { handHeld = false; brush = null }
  }
  function advance(now) {
    actI++
    if (!act || actI >= act.length) { endAct(); return }
    const [what, , , x] = act[actI]
    actT = now
    if (what.startsWith('eye:')) { mood = 'rest'; wantEye = what.slice(4) }
    else if (what === 'half' || what === 'closed') { mood = 'rest'; wantEye = what }
    else { wantEye = null; mood = what }
    wantLean = (x && x.lean) || [0, 0]
    if (x) {
      if (x.jolt) poke(...x.jolt)
      if (x.call) x.call(now)
      if (x.fx === 'burst') fx('heart')
      if (x.fx === 'zzz') fx('z')
      if (x.fx === 'tears') fx('tear')
    }
  }
  const moveHand = (u, v, ms) => (now) => { handFrom = handTo; handTo = [u, v]; moveT = now; moveMs = ms }
  const moveFly = (u, v, ms) => (now) => { flyFrom = flyTo; flyTo = [u, v]; moveT = now; moveMs = ms }
  function flyAct() {
    flyTo = [1.35, 0.02]
    flyFrom = [1.35, 0.02]
    if (fly) fly.style.opacity = 1
    lookAt = () => flyPos
    const hop = (u, v, ms) => ['rest', 40, ms, { call: moveFly(u, v, ms * 0.9) }]
    return [hop(0.92, 0.2, 620), hop(0.1, 0.3, 680), hop(0.9, 0.5, 640), hop(0.16, 0.45, 600), hop(SPOT.nose[0], SPOT.nose[1] - 0.02, 520),
      ['cross', 110, 950, { jolt: [0.5, 0.3, 0, 0.28, 0.05] }],
      ['kiss', 90, 340, { call: moveFly(0.5, 0.2, 280) }], ['deadpan', 110, 480, { call: moveFly(SPOT.nose[0], SPOT.nose[1] - 0.02, 320) }],
      ['cross', 90, 560, { jolt: [0.5, 0.3, 0, 0.28, 0.05] }],
      ['kiss', 90, 620, { call: moveFly(1.5, -0.35, 600) }], ['smug', 120, 600]]
  }
  function tugAct() {
    handTo = [1.3, 0.86]
    handFrom = [1.3, 0.86]
    if (hand) { hand.style.opacity = 1; hand.classList.remove('shut') }
    const g = (u, v, ms, what, grip) => [what, 90, ms, { call: (now) => { moveHand(u, v, ms * 0.8)(now); handGrip = grip } }]
    return [g(SPOT.cheekR[0], SPOT.cheekR[1], 760, 'eye:g14_2', false), g(SPOT.cheekR[0], SPOT.cheekR[1], 240, 'shock', 'on'),
      g(0.84, 0.32, 620, 'ouch', 'pull'), g(0.78, 0.36, 240, 'ouch', 'pull'), g(0.88, 0.3, 240, 'ouch', 'pull'), g(0.8, 0.34, 260, 'ouch', 'pull'),
      g(1.4, 0.22, 1000, 'dizzy', 'off'), ['angry', 120, 620]]
  }

  // ---- input ----
  const toUv = (x, y) => {
    const r = canvas.getBoundingClientRect()
    return [((x - r.left) / r.width - 0.5) * OVER + 0.5, ((y - r.top) / r.height - 0.5) * OVER + 0.5]
  }
  function wake(now) {
    lastInput = now
    if (!awake) {
      awake = true
      nextBlink = now + 1600
      wantEye = null
    }
    nextIdle = 16000 + Math.random() * 9000
  }
  const onMove = (e) => {
    const now = performance.now()
    const dx = e.clientX - lastX, dy = e.clientY - lastY
    lastX = e.clientX
    lastY = e.clientY
    mx = e.clientX
    my = e.clientY
    ;[pu, pv] = toUv(mx, my)
    speed += Math.hypot(dx, dy) * 0.004
    wake(now)
    if (act && !pressed) {
      if (act === ACTS.doze) { actI = act.length - 2; advance(now) } else endAct()
    }
    onHead = solid(pu, pv)
    const z = onHead ? zoneAt(pu, pv) : null
    if (z !== zone) { zone = z; zoneSince = now }
    wrap.style.cursor = pressed ? 'grabbing' : onHead ? 'grab' : ''
    // a cursor on the skin rubs it along
    if (onHead && !pressed) poke(pu, pv, dx * 0.00035, dy * 0.00035, 0.07)
    if (pressed && brush) {
      let px = pu - brush.u, py = pv - brush.v
      const L = Math.hypot(px, py), lim = 0.24
      if (L > 0) { const k = (lim * (1 - Math.exp(-L / lim))) / L; px *= k; py *= k }
      brush.px = px
      brush.py = py
    }
    head.x = clamp((e.clientX - (canvas.getBoundingClientRect().left + canvas.getBoundingClientRect().width / 2)) / (innerWidth * 0.4), -1, 1)
    head.y = clamp((e.clientY - (canvas.getBoundingClientRect().top + canvas.getBoundingClientRect().height * 0.3)) / (innerHeight * 0.4), -1, 1)
  }
  const onDown = (e) => {
    const now = performance.now()
    ;[pu, pv] = toUv(e.clientX, e.clientY)
    if (!solid(pu, pv)) return
    wake(now)
    endAct()
    pressed = true
    downAt = now
    downU = pu
    downV = pv
    takeHold(pu, pv)
    moodFace = null
    try { wrap.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    if (e.pointerType !== 'touch') e.preventDefault()
  }
  function release() {
    if (!pressed) return
    const now = performance.now()
    const L = brush ? Math.hypot(brush.px, brush.py) : 0
    const z = zoneAt(downU, downV)
    const held = now - downAt
    pressed = false
    brush = null
    wrap.style.cursor = onHead ? 'grab' : ''
    pulls = pulls.filter((t) => now - t < 14000)
    if (L < 0.03 && held < 380) {
      // a tap
      const r = ZONES.tap[z] || 'laugh'
      if (r.startsWith('act:')) startAct(r.slice(4), now)
      else {
        moodFace = r
        moodUntil = now + 1100
        if (r === 'kiss' || r === 'laugh') fx('heart')
        if (r === 'wind') { poke(0.2, 0.4, 0.9, 0, 0.12); poke(0.8, 0.4, -0.9, 0, 0.12) }
      }
      poke(downU, downV, 0, 0.5, 0.06)
      return
    }
    pulls.push(now)
    const n = pulls.length
    moodFace = n >= 8 ? 'cry' : n >= 5 ? 'angry' : L > 0.22 ? 'dizzy' : L > 0.1 ? 'scrunch' : 'deadpan'
    moodUntil = now + (n >= 5 ? 2600 : 700 + L * 2800)
    if (n >= 8) fx('tear')
  }
  const onScroll = () => {
    const n = performance.now()
    if (Math.abs(scrollY - lastScroll) > 2) { scrollUntil = n + 500; lastScroll = scrollY }
    if (awake) lastInput = n
  }
  const onOver = (e) => {
    if (e.target?.closest?.('.mail,.cta')) { moodFace = 'hearts'; moodUntil = performance.now() + 1e7 }
  }
  const onOut = (e) => {
    if (e.target?.closest?.('.mail,.cta') && moodFace === 'hearts') { moodFace = 'grin'; moodUntil = performance.now() + 700 }
  }
  addEventListener('pointermove', onMove, { passive: true })
  wrap.addEventListener('pointerdown', onDown)
  addEventListener('pointerup', release)
  addEventListener('pointercancel', release)
  addEventListener('scroll', onScroll, { passive: true })
  document.addEventListener('pointerover', onOver)
  document.addEventListener('pointerout', onOut)
  cleanups.push(() => {
    removeEventListener('pointermove', onMove)
    wrap.removeEventListener('pointerdown', onDown)
    removeEventListener('pointerup', release)
    removeEventListener('pointercancel', release)
    removeEventListener('scroll', onScroll)
    document.removeEventListener('pointerover', onOver)
    document.removeEventListener('pointerout', onOut)
  })

  const io = new IntersectionObserver((es) => {
    visible = es[0].isIntersecting
    if (visible && !awake) setTimeout(() => !disposed && !awake && wake(performance.now()), 700) // she wakes up when you get to her
  }, { threshold: 0.25 })
  io.observe(wrap)
  const ro = new ResizeObserver(() => {
    const r = Math.min(devicePixelRatio || 1, 2), b = canvas.getBoundingClientRect()
    canvas.width = Math.max(2, Math.round(b.width * r))
    canvas.height = Math.max(2, Math.round(b.height * r))
    gl.viewport(0, 0, canvas.width, canvas.height)
  })
  ro.observe(canvas)
  cleanups.push(() => { io.disconnect(); ro.disconnect() })

  // ---- frame ----
  function frame(now) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.04, (now - last) / 1000)
    last = now
    if (!visible) return
    const f = (r) => 1 - Math.exp(-dt * r)

    speed *= Math.exp(-dt * 6)
    shake += ((speed > 1.5 ? 1 : 0) - shake) * f(speed > 1.5 ? 1.2 : 0.9)

    // acts when the page goes quiet
    if (act) {
      if (now - actT > act[actI][2]) advance(now)
    } else if (!reduced && !pressed && now - Math.max(lastInput, tStart) > nextIdle && awake) {
      if (!rotation.length) rotation = [...ROTATION].sort(() => Math.random() - 0.5)
      startAct(rotation.shift(), now)
      lastInput = now
      nextIdle = 16000 + Math.random() * 9000
    }

    // moving props (the fly and the ghost hand)
    const mk = Math.min(1, (now - moveT) / moveMs), me = mk * mk * (3 - 2 * mk)
    const wob = 1 - (mk >= 1 ? 0.85 : 0)
    flyPos = [flyFrom[0] + (flyTo[0] - flyFrom[0]) * me + Math.sin(now * 0.02) * 0.012 * wob, flyFrom[1] + (flyTo[1] - flyFrom[1]) * me + Math.cos(now * 0.027) * 0.012 * wob]
    place(fly, flyPos[0], flyPos[1])
    const hp = [handFrom[0] + (handTo[0] - handFrom[0]) * me, handFrom[1] + (handTo[1] - handFrom[1]) * me]
    place(hand, hp[0], hp[1])
    if (handGrip === 'on' && !handHeld) { takeHold(hp[0], hp[1], 0.22); handHeld = true; hand?.classList.add('shut'); handGrip = 'pull' }
    if (handHeld && brush) { brush.px = hp[0] - brush.u; brush.py = hp[1] - brush.v }
    if (handGrip === 'off' && handHeld) { handHeld = false; brush = null; hand?.classList.remove('shut'); handGrip = false }

    // which mood
    let want = 'rest'
    const pull = brush ? Math.hypot(brush.px, brush.py) : 0
    if (act) want = null
    else if (pressed) want = pull > 0.24 ? 'scared' : pull > 0.1 ? 'ouch' : pull > 0.02 || zoneAt(downU, downV) !== 'hair' ? 'shock' : 'rest'
    else if (moodFace && now < moodUntil) want = moodFace
    else if (shake > 0.55) want = shake > 0.92 ? 'sick' : 'wind'
    else if (zone && now - zoneSince > 80 && ZONES.hover[zone]) want = ZONES.hover[zone]
    if (want) mood = want
    if (shake > 0.55 && !act && !pressed) {
      // shaking blows her hair about
      const dir = Math.sin(now * 0.03)
      poke(0.18, 0.4, dir * 0.12, 0, 0.1)
      poke(0.82, 0.4, dir * 0.12, 0, 0.1)
    }

    // which eyes: the mood may force a state, otherwise they follow the cursor and blink
    const md = MOODS[mood] || MOODS.rest
    let eyeState
    if (!awake) eyeState = 'closed'
    else if (wantEye) eyeState = wantEye
    else if (md.eye) eyeState = md.eye
    else if (blinkStep >= 0) {
      const s = ((now - blinkT) / 62) | 0
      if (s !== blinkStep) { blinkStep = s; if (s >= 3) blinkStep = -1 }
      eyeState = blinkStep === 1 ? 'closed' : blinkStep === 0 || blinkStep === 2 ? 'half' : null
    }
    if (!eyeState) {
      let target
      if (lookAt) { const p = lookAt(); target = [p[0] - LM.eyes[0], p[1] - LM.eyes[1]] }
      else if (now < scrollUntil) target = [0, 1]
      else target = [pu - LM.eyes[0], pv - LM.eyes[1]]
      const d = Math.hypot(target[0], target[1])
      eyeState = d < 0.07 ? 'rest' : `g${ringFor(target[0], target[1])}_${d < 0.2 ? 1 : d < 0.45 ? 2 : 3}`
      if (awake && !reduced && now > nextBlink && !md.eye && !wantEye) { blinkStep = 0; blinkT = now; nextBlink = now + 2200 + Math.random() * 3400; eyeState = 'half' }
    }
    const blinking = eyeState === 'half' || eyeState === 'closed'
    show(eyeState, blinking ? 20 : 55, now)
    if (fading) {
      const k = (now - fadeT) / fadeMs
      if (k >= 1) { const t = tA; tA = tB; tB = t; fading = false }
    }

    // soft warps follow the mood
    const goals = md.m || {}
    for (const k of Object.keys(MORPHS)) {
      const g = goals[k] || 0
      mvel[k] += ((g - mval[k]) * 260 - mvel[k] * 22) * dt
      mval[k] += mvel[k] * dt
    }

    // head turn (parallax) + the lean of the whole sheet
    head.x = awake ? head.x : 0
    const idleGlance = now - lastInput > 3500 && !act
    const hx = idleGlance ? Math.sin(now / 2600) * 0.55 : head.x
    const hy = idleGlance ? Math.cos(now / 3300) * 0.25 : -head.y
    headVel.x += ((hx - headPos.x) * 55 - headVel.x * 11) * dt
    headVel.y += ((hy - headPos.y) * 55 - headVel.y * 11) * dt
    headPos.x += headVel.x * dt
    headPos.y += headVel.y * dt
    const holding = pressed || handHeld
    const tx = (holding ? (brush ? brush.px * 0.16 : 0) : awake ? (pu - 0.5) * 0.012 : 0) + wantLean[0] + Math.sin(now * 0.0009) * 0.0015
    const ty = (holding ? (brush ? brush.py * 0.16 : 0) : awake ? (pv - 0.46) * 0.008 : 0) + wantLean[1] + Math.sin(now * 0.0013) * 0.0022
    lvX += ((tx - leanX) * 70 - lvX * 8) * dt
    lvY += ((ty - leanY) * 70 - lvY * 8) * dt
    leanX += lvX * dt
    leanY += lvY * dt

    // skin
    simLeft += dt
    let steps = 0
    while (simLeft >= STEP && steps < 9) { step(STEP); simLeft -= STEP; steps++ }
    if (steps === 9) simLeft = 0
    const mk2 = Object.keys(MORPHS)
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const k = j * M + i, edge = i === 0 || j === 0 || i === N || j === N
      let ex = edge ? ux[k] : (ux[k] * 4 + ux[k - 1] + ux[k + 1] + ux[k - M] + ux[k + M]) / 8
      let ey = edge ? uy[k] : (uy[k] * 4 + uy[k - 1] + uy[k + 1] + uy[k - M] + uy[k + M]) / 8
      for (let q = 0; q < mk2.length; q++) {
        const v = mval[mk2[q]]
        if (v > 0.002 || v < -0.002) { ex += MORPHS[mk2[q]][0][k] * v; ey += MORPHS[mk2[q]][1][k] * v }
      }
      sx[k] = ex
      sy[k] = ey
    }
    untangle()
    for (let k = 0, o = 0; k < count; k++) {
      dyn[o++] = sx[k]
      dyn[o++] = sy[k]
      const r = k % M, c = (k / M) | 0
      let shade = 1
      if (r > 0 && r < N && c > 0 && c < N) shade = Math.max(0.86, Math.min(1.16, 1 - ((sx[k + 1] - sx[k - 1]) + (sy[k + M] - sy[k - M])) * 1.8))
      dyn[o++] = shade
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dyn)

    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tA)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, tB)
    gl.uniform1f(U.fade, fading ? Math.min(1, (now - fadeT) / fadeMs) : 0)
    gl.uniform2f(U.lean, leanX, leanY)
    // up / down turn is weaker than left / right so the face never stretches
    gl.uniform2f(U.par, headPos.x * 0.85 + Math.sin(now / 1900) * 0.08, -(headPos.y * 0.3 + Math.sin(now / 2500 + 1) * 0.05))
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0)
  }

  if (reduced) {
    // a still, open-eyed portrait for people who prefer less motion
    awake = true
    show('rest', 1, performance.now())
    if (fading) { const t = tA; tA = tB; tB = t; fading = false }
  }
  // the sheet size must be known before the first draw
  const b0 = canvas.getBoundingClientRect()
  if (b0.width) {
    const r = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.max(2, Math.round(b0.width * r))
    canvas.height = Math.max(2, Math.round(b0.height * r))
    gl.viewport(0, 0, canvas.width, canvas.height)
  }
  raf = requestAnimationFrame(frame)

  return function dispose() {
    disposed = true
    cancelAnimationFrame(raf)
    cleanups.forEach((fn) => fn())
    void ready
    void hatSeed
    void mx
    void my
  }
}
