# BUILD BRIEF — "Daisy of a Thousand Tongues": a cinematic 3D typographic white daisy

You are building a complete, production-quality web app in Google AI Studio (Build mode). Read this whole brief before writing any code. It is long on purpose: every number in it is intentional. Where it gives code, port that code faithfully (to TypeScript if the project is TypeScript); do not simplify, "optimise away", or replace the technique with a different one. If something in this brief is ambiguous or impossible in this environment, say so in a short note at the end of your response instead of silently guessing or substituting.

---

## 0. One-paragraph summary

A white daisy drawn entirely with sentences that mean "I love you" in 117 languages, each in its native script. About 20,000 short sentences drift in out of a dark night, gather into a tiny closed green-and-white bud on a short stem, the stem grows and lifts the bud, the basal leaves and stem leaves form, then the long white ray petals unfurl in a slow spiral sweep until they lie flat around a golden domed centre whose tiny florets fill in from the rim to the middle in Fibonacci spirals. The finished daisy sways gently above a glossy black mirror floor, the camera pulls back to reveal it with its reflection, then the user can orbit and zoom. Whole sequence ≈ 30 s. **There is no flower mesh anywhere.** Every ray petal, bract, leaf, the stem and the disc are instanced text quads. The parametric surfaces only tell sentences where to stand and are never rendered. Remove the text and nothing remains.

---

## 1. Hard rules (non-negotiable)

1. **No meshes for the plant.** No petal geometry, no cylinders for the stem, no sphere for the centre, no GLTF, no images. The plant is ONE `THREE.InstancedBufferGeometry` of text quads, drawn in two passes (solid + glow) = 2 draw calls.
2. **Text must be shaped by the browser**, not by troika / SDF fonts. Each phrase is drawn once with Canvas 2D `fillText` into one texture atlas (the browser applies full OpenType shaping, so Devanagari conjuncts, Bengali, Tamil, Thai, Khmer, Myanmar, joined Arabic and Nastaliq Urdu render correctly). Then each sentence is a real 3D quad bent onto its guide surface in the vertex shader.
3. **No on-screen UI** during the sequence: no titles, captions, buttons, counters, logos. The sentences are the only text. (Exception: a tiny, fading loading indicator while fonts load — see §11 — and the optional closing quote in §12.)
4. **Single master GSAP timeline** drives every animated uniform AND the camera so they stay in sync.
5. **Deterministic layout**: a seeded PRNG (`rng32`, given below) — the same seed always produces the same daisy.
6. Must run at 60 fps on a modern laptop GPU and remain usable on phones (density 0.6 on small screens).
7. Keep all 117 languages from §14 exactly as written (copy the strings byte-for-byte; do not "fix" or re-translate them).

---

## 2. Tech stack

Use a mutually compatible set. Preferred (proven with this exact technique):

| package | version |
|---|---|
| react, react-dom | 18.3.x |
| three | 0.169.x |
| @react-three/fiber | 8.17–8.18 |
| @react-three/drei | 9.12x |
| @react-three/postprocessing | 2.19.x |
| postprocessing | 6.3x |
| gsap | 3.12+ |

If the Build environment forces React 19, then use the React-19 set instead and keep it consistent: `@react-three/fiber` 9.x, `@react-three/drei` 10.x, `@react-three/postprocessing` 3.x, `three` ≥ 0.170. Never mix fiber 8 with React 19 or fiber 9 with React 18.

TypeScript is fine. Use `/* glsl */` template strings for shaders. No other 3D libraries.

---

## 3. File structure (generate in this order, one file at a time, each complete)

Your output budget per turn is limited, so keep every file focused and under ~400 lines. Never truncate a file with "// ... rest unchanged" or "// TODO"; every file you emit must be complete and runnable.

```
index.html                      <title>The language of love — Daisy</title>, Google Fonts <link>s (see §4)
src/main.tsx                    createRoot(...).render(<App/>)
src/styles.css                  html, body, #root { margin:0; height:100%; background:#04050a; overflow:hidden }  canvas { display:block; touch-action:none }
src/App.tsx                     fonts → atlas → daisy guides → <Canvas><Experience/></Canvas>; R key replays
src/data/languageData.ts        the 117 phrases from §14
src/utils/fonts.ts              wait for every script's font to load; return a CSS font stack per script key
src/utils/textAtlas.ts          shaped multilingual atlas (code in §6)
src/utils/typographyPlacement.ts  generic "draw with sentences" machinery (code in §7)
src/utils/daisyCoordinates.ts   invisible guides: stem, rosette + stem leaves, bracts, ray petals, Fibonacci disc (§8)
src/shaders/wordShaders.ts      flight, assembly, unfolding, bending, growth, sway, lighting (code in §9)
src/animations/growthTimeline.ts  the 30 s GSAP timeline (§10)
src/components/Experience.tsx   scene, lights, fog, post-processing, timeline hookup
src/components/TypographyDaisy.tsx  one instanced geometry, 2 materials, 2 draw calls
src/components/ReflectiveFloor.tsx  real planar reflection + contact shadows
src/components/ParticleSystem.tsx   fine floating light motes (pollen-like)
src/components/CameraController.tsx scripted cinematography, then OrbitControls
src/components/ClosingQuote.tsx     optional fade-in quote (§12)
```

---

## 4. Fonts (`fonts.ts` + `index.html`)

Load these Google Fonts families at weight **600** (or the nearest available weight: 500 → 700 → 400) via `<link>` tags with `display=block`. One script key per family:

| key | Google Fonts family |
|---|---|
| latin (also Cyrillic, Vietnamese etc.) | Cormorant Garamond |
| greek | Noto Serif |
| devanagari | Noto Serif Devanagari |
| bengali | Noto Serif Bengali |
| jp | Noto Serif JP |
| kr | Noto Serif KR |
| sc | Noto Serif SC |
| tc | Noto Serif TC |
| arabic | Noto Naskh Arabic |
| thai | Noto Serif Thai |
| hebrew | Noto Serif Hebrew |
| tamil | Noto Serif Tamil |
| telugu | Noto Serif Telugu |
| gujarati | Noto Serif Gujarati |
| kannada | Noto Serif Kannada |
| malayalam | Noto Serif Malayalam |
| gurmukhi | Noto Serif Gurmukhi |
| oriya | Noto Serif Oriya |
| urdu | Noto Nastaliq Urdu |
| sinhala | Noto Serif Sinhala |
| khmer | Noto Serif Khmer |
| armenian | Noto Serif Armenian |
| georgian | Noto Serif Georgian |
| ethiopic | Noto Serif Ethiopic |
| lao | Noto Serif Lao |
| myanmar | Noto Serif Myanmar |

For CJK families you MAY add `&text=` with exactly the characters used by those phrases to keep the download tiny. Do NOT use `&text=` for Indic, Southeast-Asian, Arabic or Urdu scripts (it can strip the shaping features).

`loadFonts()` must: for every phrase, `await document.fonts.load(\`600 84px "${family}"\`, phrase.text)` (all in parallel with `Promise.all`), then `await document.fonts.ready`, and return `stacks[key] = '"<family>", "Nirmala UI","Noto Sans","Segoe UI","Yu Gothic","Malgun Gothic","Microsoft YaHei","Leelawadee UI", serif'`. A failed font must only `console.warn`, never block. Only after this resolves may the atlas be built (building it earlier bakes fallback glyphs into the texture permanently).

---

## 5. App.tsx

```tsx
// pseudocode — port faithfully
const [data, setData] = useState(null); const [playId, setPlayId] = useState(0)
useEffect(() => {
  loadFonts().then(stacks => {
    const atlas = buildAtlas(languages, stacks)
    const small = Math.min(innerWidth, innerHeight) < 700
    const daisy = buildDaisy(atlas.entries, { density: small ? 0.6 : 1 })
    console.info(`[daisy] ${daisy.count} sentences · ${daisy.languages} languages`)
    setData({ atlas, daisy })
  })
  const onKey = e => (e.key === 'r' || e.key === 'R') && setPlayId(n => n + 1)
  addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey)
}, [])
return <Canvas dpr={[1, 2]} gl={{ antialias: false, powerPreference: 'high-performance' }}
               camera={{ fov: 38, near: 0.05, far: 250, position: [3, 2, 4] }}>
  {data && <Experience key={playId} atlas={data.atlas} daisy={data.daisy} playId={playId} />}
</Canvas>
```

---

## 6. Text atlas — port this exactly (`textAtlas.ts`)

```js
// Renders every "I love you" phrase once into a single texture atlas.
// The browser's own text shaper does the work, so Devanagari conjuncts, Bengali,
// Tamil, Thai, Khmer, Nastaliq Urdu and joined Arabic all render correctly.
import * as THREE from 'three'

const FONT_PX = 84
const CELL = 128 // atlas row height (px); every word instance has this aspect basis
const PAD = 16
const ATLAS_W = 4096

// per-script optical size tweaks so all languages read at a similar visual size
const SIZE = { latin: 1.18, greek: 1.06, urdu: 0.78, jp: 0.95, kr: 0.95, sc: 0.95, tc: 0.95, arabic: 1.1, hebrew: 1.05 }

export function buildAtlas(phrases, stacks) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const measured = phrases.map((p) => {
    let px = FONT_PX * (SIZE[p.font] || 1)
    let m
    for (let i = 0; i < 6; i++) {
      ctx.font = `600 ${px}px ${stacks[p.font] || 'serif'}`
      ctx.direction = p.rtl ? 'rtl' : 'ltr'
      m = ctx.measureText(p.text)
      const ink = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
      if (ink <= CELL - PAD * 1.5) break
      px *= (CELL - PAD * 1.5) / ink
    }
    const inkW = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight)
    return { ...p, px, m, w: inkW + PAD * 2 }
  })

  // shelf packing
  let x = 0, y = 0
  for (const e of measured) {
    if (x + e.w > ATLAS_W) { x = 0; y += CELL }
    e.x = x; e.y = y; x += e.w
  }
  const H = THREE.MathUtils.ceilPowerOfTwo(y + CELL)
  canvas.width = ATLAS_W
  canvas.height = H
  ctx.clearRect(0, 0, ATLAS_W, H)
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'

  const entries = measured.map((e, i) => {
    ctx.font = `600 ${e.px}px ${stacks[e.font] || 'serif'}`
    ctx.direction = e.rtl ? 'rtl' : 'ltr'
    ctx.textAlign = 'left'
    const m = ctx.measureText(e.text)
    // centre the ink box inside the cell
    const left = e.x + PAD + (e.rtl ? m.actualBoundingBoxLeft : m.actualBoundingBoxLeft)
    const base = e.y + CELL / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
    ctx.fillText(e.text, e.rtl ? e.x + PAD + m.actualBoundingBoxLeft : left, base)
    return {
      id: i,
      lang: e.lang,
      text: e.text,
      aspect: e.w / CELL,
      // uv rect (u0, vBottom, u1, vTop) — texture uses flipY
      uv: [e.x / ATLAS_W, 1 - (e.y + CELL) / H, (e.x + e.w) / ATLAS_W, 1 - e.y / H],
    }
  })

  const texture = new THREE.CanvasTexture(canvas)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = 8
  texture.needsUpdate = true
  return { texture, entries, canvas }
}
```

---

## 7. Placement machinery — port this exactly (`typographyPlacement.ts`)

Concept: a guide surface `S(a, b, pose) -> THREE.Vector3` (pose 0 = closed bud, pose 1 = open bloom). `layLine` walks along one parametric line on that surface and lays sentences end to end, sizing each sentence's height from the distance to the neighbouring line (`next`) or from `hScale`. `pushWord` stores each sentence's centre, tangent (reading direction), normal, and bend (`cx` along the text, `cy` across it) for BOTH poses, so the shader can morph bud → bloom. `Picker` deals languages from a shuffled bag so every language appears evenly everywhere. `pack` flattens everything into GPU instance attributes.

Change only: `COMP = { STEM: 0, LEAF: 1, DISC: 2, RAY: 3, BRACT: 4 }`.

```js
// Generic machinery for "drawing with sentences":
// a surface S(a, b, pose) -> world point is only a positioning guide (never rendered);
// sentences are laid end to end along lines on it, each with its own 3D frame and bend.
import * as THREE from 'three'

export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const COMP = { STEM: 0, LEAF: 1, CENTRE: 2, PETAL: 3, SEPAL: 4 }

export function rng32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Shuffled rotation through every language, so all cultures appear evenly everywhere. */
export class Picker {
  constructor(entries, rnd) {
    this.entries = entries
    this.rnd = rnd
    this.bag = []
  }
  refill() {
    const b = this.entries.slice()
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1))
      ;[b[i], b[j]] = [b[j], b[i]]
    }
    this.bag.push(...b)
  }
  next(maxAspect = Infinity) {
    if (this.bag.length < 24) this.refill()
    for (let i = 0; i < 24; i++) {
      if (this.bag[i].aspect <= maxAspect) return this.bag.splice(i, 1)[0]
    }
    return null
  }
}

export const lerpColor = (stops, t) => {
  t = THREE.MathUtils.clamp(t, 0, 1)
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i]
      return new THREE.Color(c0).lerp(new THREE.Color(c1), (t - t0) / (t1 - t0))
    }
  }
  return new THREE.Color(stops[stops.length - 1][1])
}

const E = 1e-3

/**
 * Lay sentences along one line of a surface.
 *  line(t) -> [a, b] in surface parameters; next(t) -> the neighbouring line (sets sentence height)
 *  or hScale(t) -> explicit height in world units.
 */
export function layLine(ctx, { S, line, next, t0, t1, fill = 1.3, minH = 0.012, maxH = 1, gap = 0.2, hScale = () => 1, decorate }) {
  const { picker, rnd } = ctx
  const at = (t, pose = 1) => S(...line(t), pose)
  const speed = (t) => at(t).distanceTo(at(t + E)) / E
  const heightAt = (t) => {
    if (!next) return hScale(t)
    const P = at(t), T = at(t + E).sub(at(t - E)).normalize()
    const d = S(...next(t), 1).sub(P)
    d.addScaledVector(T, -d.dot(T))
    return Math.min(maxH, d.length() * fill * hScale(t))
  }
  let t = t0 + rnd() * 0.05 * (t1 - t0)
  let guard = 0
  while (t < t1 && guard++ < 500) {
    const sp = speed(t)
    if (sp < 1e-5) break
    const h = heightAt(t) * (0.84 + rnd() * 0.3)
    if (h < minH) { t += (minH * 2.5) / sp; continue }
    const ph = picker.next(((t1 - t) * sp) / h)
    if (!ph) break
    const len = ph.aspect * h
    let dt = len / sp
    dt = len / speed(t + dt / 2)
    if (t + dt > t1) break
    pushWord(ctx, { S, line, ta: t, tb: t + dt, h, ph, decorate })
    t += dt + (gap * h) / sp
  }
}

export function pushWord(ctx, { S, line, ta, tb, h, ph, decorate }) {
  const tc = (ta + tb) / 2
  const [ac, bc] = line(tc)
  const poses = [0, 1].map((pose) => {
    const Pa = S(...line(ta), pose), Pb = S(...line(tb), pose)
    const P = S(ac, bc, pose)
    const Su = S(ac + E, bc, pose).sub(S(ac - E, bc, pose)).multiplyScalar(1 / (2 * E))
    const Sv = S(ac, bc + E, pose).sub(S(ac, bc - E, pose)).multiplyScalar(1 / (2 * E))
    const T = Pb.clone().sub(Pa).normalize()
    if (!isFinite(T.x) || T.lengthSq() < 0.5) T.set(1, 0, 0)
    const N = Su.clone().cross(Sv)
    if (N.lengthSq() < 1e-14) N.set(0, 0, 1)
    N.normalize().addScaledVector(T, -N.dot(T)).normalize()
    // bend along the reading direction and across the glyph height so text hugs the surface
    const cx = N.dot(Pa.clone().add(Pb).multiplyScalar(0.5).sub(P))
    const qa = Sv.dot(T), qb = -Su.dot(T)
    const Wq = Su.clone().multiplyScalar(qa).addScaledVector(Sv, qb)
    let cy = 0
    if (Wq.length() > 1e-9) {
      const s = h / 2 / Wq.length()
      const Pl = S(ac + qa * s, bc + qb * s, pose)
      const Pr = S(ac - qa * s, bc - qb * s, pose)
      cy = N.dot(Pl.add(Pr).multiplyScalar(0.5).sub(P))
    }
    return { P, T, N, cx, cy, len: Pa.distanceTo(Pb) }
  })
  const w = { pose: poses, h, ph, tc, ab: [ac, bc] }
  decorate(w)
  ctx.out.push(w)
}

/** Flatten sentence records into GPU instance attributes. */
export function pack(words, rnd) {
  const n = words.length
  const A = (k) => new Float32Array(n * k)
  const at = {
    iPos0: A(3), iPos1: A(3), iTan0: A(3), iTan1: A(3), iNrm0: A(3), iNrm1: A(3), iHinge: A(3),
    iUV: A(4), iShape: A(4), iFrom: A(4), iColor: A(4), iMeta: A(4),
  }
  words.forEach((w, i) => {
    const [p0, p1] = w.pose
    p0.P.toArray(at.iPos0, i * 3); p1.P.toArray(at.iPos1, i * 3)
    p0.T.toArray(at.iTan0, i * 3); p1.T.toArray(at.iTan1, i * 3)
    p0.N.toArray(at.iNrm0, i * 3); p1.N.toArray(at.iNrm1, i * 3)
    w.hinge.toArray(at.iHinge, i * 3)
    at.iUV.set(w.ph.uv, i * 4)
    at.iShape.set([p1.len, w.h, p1.cx, p1.cy], i * 4)
    // where the sentence starts its journey, relative to where it will land:
    // it drifts in from the nearby dark, mostly from the sides and slightly above
    const a = rnd() * Math.PI * 2, el = (rnd() - 0.35) * 1.1, rad = 1.4 + rnd() * 2.8
    at.iFrom.set([Math.cos(a) * Math.cos(el) * rad, Math.sin(el) * rad, Math.sin(a) * Math.cos(el) * rad, w.delay], i * 4)
    at.iColor.set([w.color.r, w.color.g, w.color.b, rnd()], i * 4)
    at.iMeta.set([w.comp, w.open ?? 0, w.sway ?? 0, w.aux ?? 0], i * 4)
  })
  return at
}
```

---

## 8. THE DAISY — invisible guides (`daisyCoordinates.ts`)

This replaces the original rose. Same structure and helpers as the reference rose implementation below, but new botany, shapes, numbers and palette. Export `STEM` and `buildDaisy(entries, { seed = 7, density = 1 })` returning `{ attributes, count, languages, headBase }`.

### 8.0 Reference: the original rose guide file (for structure, helpers and the shared `petalGuide` / `drawPetal` machinery — reuse them)

```js
// Invisible positioning guides for the peony-rose. Nothing here is ever rendered:
// every surface below only tells sentences where to stand.
import * as THREE from 'three'
import { v3, COMP, rng32, Picker, lerpColor, layLine, pushWord, pack } from './typographyPlacement'

const DEG = Math.PI / 180
const GOLDEN = 137.50776 * DEG
const clamp = THREE.MathUtils.clamp
const smooth = THREE.MathUtils.smoothstep

const PAL = {
  petal: [[0, '#3f0619'], [0.2, '#7c0f38'], [0.42, '#bf1f5c'], [0.64, '#e4517f'], [0.84, '#f594b1'], [1, '#fcd6df']],
  innerPetal: [[0, '#4a0626'], [0.4, '#9a1050'], [0.75, '#d43c78'], [1, '#f287ac']],
  edge: [[0, '#f6a9bf'], [0.55, '#fbc9d3'], [1, '#f1cf9f']],
  centre: [[0, '#fbedc8'], [0.5, '#ecc58a'], [1, '#c9607f']],
  stem: [[0, '#0d3524'], [0.5, '#1d6a45'], [1, '#4f9d6e']],
  leaf: [[0, '#13492f'], [0.45, '#2f8f5c'], [1, '#a8d8b0']],
  sepal: [[0, '#164a31'], [1, '#86c196']],
}

/** Stem guide: a gently S-curved cubic from the mirror floor up to the receptacle. */
export const STEM = {
  P0: v3(0, 0, 0),
  P1: v3(0.75, 2.2, -0.4),
  P2: v3(-0.6, 4.25, 0.4),
  P3: v3(0.05, 6.0, 0.12),
}

export function buildFlower(entries, { seed = 11, density = 1 } = {}) {
  const rnd = rng32(seed)
  const ctx = { rnd, picker: new Picker(entries, rnd), out: [] }
  const sp = (x) => x / Math.sqrt(density) // line spacing scales with density

  const stemCurve = new THREE.CubicBezierCurve3(STEM.P0, STEM.P1, STEM.P2, STEM.P3)
  const headBase = STEM.P3.clone()
  const axis = STEM.P3.clone().sub(STEM.P2).normalize().lerp(v3(0, 1, 0), 0.55).normalize()
  const headQ = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), axis)
  const headM = new THREE.Matrix4().compose(headBase, headQ, v3(1, 1, 1))
  const toWorld = (p) => p.applyMatrix4(headM)
  const sway = (P) => clamp(P.y / headBase.y, 0, 1.3)

  /* ------------------------------------------------ stem ---- */
  // parallel-transported frames along the *parametric* t, matching bez(t) in the shader
  const SEG = 300
  const frames = { normals: [], binormals: [] }
  {
    let Nn = v3(1, 0, 0)
    for (let i = 0; i <= SEG; i++) {
      const T = stemCurve.getTangent(i / SEG).normalize()
      Nn = Nn.clone().addScaledVector(T, -Nn.dot(T)).normalize()
      frames.normals.push(Nn)
      frames.binormals.push(T.clone().cross(Nn).normalize())
    }
  }
  const stemR = (t) => 0.075 + 0.045 * Math.pow(1 - t, 1.4) + 0.06 * Math.pow(1 - smooth(t, 0, 0.05), 2)
  const stemS = (rScale) => (t, ang) => {
    const tt = clamp(t, 0, 1)
    const C = stemCurve.getPoint(tt)
    const i = Math.round(tt * SEG)
    const r = stemR(tt) * rScale
    return C.addScaledVector(frames.normals[i], Math.cos(ang) * r).addScaledVector(frames.binormals[i], Math.sin(ang) * r)
  }
  for (const L of [{ n: 9, r: 1, tw: 1.7, c: 1 }, { n: 7, r: 0.7, tw: -1.25, c: 0.6 }]) {
    const S = stemS(L.r)
    for (let s = 0; s < L.n; s++) {
      const a0 = (s / L.n) * Math.PI * 2 + rnd() * 0.25
      layLine(ctx, {
        S, line: (t) => [t, a0 + L.tw * Math.PI * 2 * t],
        next: (t) => [t, a0 + (Math.PI * 2) / L.n + L.tw * Math.PI * 2 * t],
        t0: 0.004, t1: 0.995, fill: 1.25, maxH: 0.14,
        decorate: (w) => {
          const c = lerpColor(PAL.stem, w.tc + (rnd() - 0.5) * 0.18).multiplyScalar(L.c * (1 - 0.45 * smooth(w.tc, 0.85, 1)))
          Object.assign(w, { comp: COMP.STEM, color: c, delay: w.tc, hinge: w.pose[1].P.clone(), sway: sway(w.pose[1].P) })
        },
      })
    }
  }

  /* ------------------------------------------------ leaves ---- */
  const leaves = [
    { t: 0.24, az: 205, L: 2.3, W: 0.66, elev: [80, 26], droop: [4, 46], fold: [1.2, 0.34], twist: 0.35 },
    { t: 0.43, az: 28, L: 2.0, W: 0.58, elev: [82, 30], droop: [4, 42], fold: [1.2, 0.3], twist: -0.4 },
    { t: 0.62, az: 118, L: 1.45, W: 0.44, elev: [84, 36], droop: [4, 36], fold: [1.2, 0.34], twist: 0.3 },
  ]
  leaves.forEach((lf, li) => {
    const base = stemCurve.getPoint(lf.t)
    const D = v3(Math.cos(lf.az * DEG), 0, Math.sin(lf.az * DEG))
    base.addScaledVector(D, stemR(lf.t) * 0.8)
    const up = v3(0, 1, 0), Lt = D.clone().cross(up).normalize()
    const N = 72
    const mid = [0, 1].map((pose) => {
      const arr = []
      let x = 0, y = 0
      for (let i = 0; i <= N; i++) {
        const e = (lf.elev[pose] - lf.droop[pose] * Math.pow(i / N, 1.4)) * DEG
        arr.push([x, y, e])
        x += (Math.cos(e) * lf.L) / N
        y += (Math.sin(e) * lf.L) / N
      }
      return arr
    })
    const shape = (u) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.62))), 0.85)
    const S = (u, v, pose) => {
      const f = clamp(u, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), k = f - i
      const A = mid[pose][i], B = mid[pose][i + 1]
      const x = A[0] + (B[0] - A[0]) * k, y = A[1] + (B[1] - A[1]) * k, e = A[2] + (B[2] - A[2]) * k
      const nUp = D.clone().multiplyScalar(-Math.sin(e)).addScaledVector(up, Math.cos(e))
      const tw = lf.twist * u
      const lat = Lt.clone().multiplyScalar(Math.cos(tw)).addScaledVector(nUp, Math.sin(tw))
      const nn = Lt.clone().multiplyScalar(-Math.sin(tw)).addScaledVector(nUp, Math.cos(tw))
      const w = lf.W * shape(u) * (pose === 0 ? 0.4 : 1)
      return base.clone().addScaledVector(D, x).addScaledVector(up, y).addScaledVector(lat, v * w)
        .addScaledVector(nn, lf.fold[pose] * Math.abs(v) * w * 0.8 + 0.04 * lf.W * Math.sin(u * 11 + v * 3) * v * v)
    }
    const hinge = S(0, 0, 1)
    const deco = (kind) => (w) => {
      const [u, v] = w.ab
      const tone = kind === 'rib' ? 0.92 : kind === 'edge' ? 0.85 : 0.38 + 0.5 * Math.abs(v)
      const c = lerpColor(PAL.leaf, tone + (rnd() - 0.5) * 0.1)
      if (kind === 'rib') c.multiplyScalar(1.1)
      Object.assign(w, {
        comp: COMP.LEAF, color: c, hinge, sway: sway(hinge),
        delay: clamp(li * 0.14 + u * 0.5 + Math.abs(v) * 0.16 + rnd() * 0.08, 0, 1), open: li * 0.2,
      })
    }
    layLine(ctx, { S, line: (t) => [t, 0], t0: 0.02, t1: 0.97, hScale: (t) => 0.035 + 0.045 * Math.sin(Math.PI * Math.min(1, t * 1.2)), decorate: deco('rib') })
    const veins = Math.round(30 * Math.sqrt(density)), kk = 0.38, du = 0.98 / veins
    for (const side of [-1, 1]) {
      for (let j = 0; j < veins; j++) {
        const u0 = j * du + 0.02
        layLine(ctx, {
          S, line: (t) => [u0 + kk * t, side * t], next: (t) => [u0 + du + kk * t, side * t],
          t0: 0.07, t1: Math.min(0.93, (0.995 - u0) / kk), fill: 1.6, minH: 0.014, maxH: 0.12, decorate: deco('vein'),
        })
      }
      // the leaf's contour, drawn by one continuous chain of sentences
      layLine(ctx, { S, line: (t) => [t, side * 0.985], t0: 0.03, t1: 0.985, hScale: () => 0.045, gap: 0.12, decorate: deco('edge') })
    }
  })

  /* ------------------------------------------------ head: shared petal guide ---- */
  // Rose petal outline: narrow claw at the base, broad rounded top.
  const petalShape = (u) => {
    const x = 2 * Math.pow(clamp(u, 0, 1), 1.3) - 1
    return Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x), 2.4)))
  }
  const sepalShape = (u) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.55))), 1.1)

  function petalGuide(P) {
    const N = 64
    const er = v3(Math.cos(P.theta), 0, Math.sin(P.theta))
    const cl = [0, 1].map((pose) => {
      const phi = P.phi[pose] * DEG, bend = P.bend[pose] * DEG
      const arr = []
      let rho = 0, y = 0
      for (let k = 0; k <= N; k++) {
        const a = phi + bend * Math.pow(k / N, 1.5)
        arr.push([rho, y, a])
        rho += (Math.sin(a) * P.L) / N
        y += (Math.cos(a) * P.L) / N
      }
      return arr
    })
    const up = v3(0, 1, 0)
    return (u, v, pose) => {
      const f = clamp(u, 0, 1) * N, k = Math.min(N - 1, Math.floor(f)), q = f - k
      const A = cl[pose][k], B = cl[pose][k + 1]
      const rho = P.r0 + A[0] + (B[0] - A[0]) * q, y = A[1] + (B[1] - A[1]) * q, a = A[2] + (B[2] - A[2]) * q
      const w = P.W * P.shape(u)
      const s = v * w
      // wrap the petal around the flower's axis (tight for inner petals = the rose spiral)
      const Rw = Math.max(rho, 0.1) / Math.max(P.wrap[pose], 0.05)
      const al = clamp(s / Rw, -2.6, 2.6)
      const c = er.clone().multiplyScalar(rho - Rw)
      const ea = v3(Math.cos(P.theta + al), 0, Math.sin(P.theta + al))
      const nin = ea.clone().multiplyScalar(-Math.cos(a)).addScaledVector(up, Math.sin(a))
      const cup = P.cup[pose] * w * v * v * (0.4 + 0.6 * u)
      const roll = P.roll[pose] * w * (smooth(u, 0.45, 1) * Math.pow(Math.abs(v), 2.5) + 0.45 * smooth(u, 0.8, 1))
      const ruffle = 0.05 * P.W * Math.sin(u * 11 + v * 4 + P.seed) * v * v * u
      return toWorld(c.addScaledVector(ea, Rw).addScaledVector(up, y + P.lift).addScaledVector(nin, cup - roll + ruffle))
    }
  }

  const TINTS = [new THREE.Color('#9e0f3e'), new THREE.Color('#c2187a'), new THREE.Color('#f7c8d2'), new THREE.Color('#f2d9bf')]
  function drawPetal(P, comp, palette, k, dBase, openDelay) {
    const S = petalGuide(P)
    // each petal gets its own nuance: raspberry, magenta, blush or ivory-champagne
    const tint = TINTS[Math.floor(rnd() * TINTS.length)], tintAmt = comp === COMP.PETAL ? 0.12 + rnd() * 0.22 : 0
    const hinge = S(0, 0, 1)
    const K = Math.round(clamp((2 * P.W) / sp(0.078), 5, 34))
    const sheets = k > 0.35 || comp === COMP.SEPAL ? [0, 1] : [0]
    for (const sheet of sheets) {
      const off = -0.024 * P.W
      const Ss = sheet
        ? (u, v, pose) => {
            const p = S(u, v, pose)
            const n = S(u + 1e-3, v, pose).sub(S(u - 1e-3, v, pose)).cross(S(u, v + 1e-3, pose).sub(S(u, v - 1e-3, pose))).normalize()
            return p.addScaledVector(n, off)
          }
        : S
      for (let j = 0; j < K; j++) {
        const v0 = -1 + ((j + 0.5 + sheet * 0.5) * 2) / K
        if (v0 >= 0.999) continue
        layLine(ctx, {
          S: Ss, line: (t) => [t, v0], next: (t) => [t, v0 + 2 / K], t0: 0.03, t1: 0.985,
          fill: 1.42, minH: 0.012, maxH: 0.13,
          decorate: (w) => {
            const u = w.tc
            const tone = 0.06 + u * 0.78 + Math.abs(v0) * 0.08 + (rnd() - 0.5) * 0.12
            const c = lerpColor(palette, tone)
            c.lerp(tint, tintAmt).multiplyScalar((0.55 + 0.45 * smooth(u, 0, 0.55)) * (sheet ? 0.55 : 1))
            Object.assign(w, { comp, color: c, hinge, delay: clamp(dBase + u * 0.06 + rnd() * 0.04, 0, 1), open: openDelay, sway: 1, aux: k })
          },
        })
      }
    }
    // the petal's silhouette, traced by a chain of sentences
    for (const side of [-1, 1]) {
      layLine(ctx, {
        S, line: (t) => [t, side * 0.975], t0: 0.04, t1: 0.995, hScale: () => (comp === COMP.SEPAL ? 0.04 : 0.032 + 0.03 * k), gap: 0.1,
        decorate: (w) => {
          const c = comp === COMP.SEPAL ? lerpColor(PAL.sepal, 0.9) : lerpColor(PAL.edge, rnd() * 0.7 + 0.3 * w.tc).lerp(tint, tintAmt).multiplyScalar(0.62 + 0.18 * k)
          Object.assign(w, { comp, color: c, hinge, delay: clamp(dBase + 0.03 + w.tc * 0.05, 0, 1), open: openDelay, sway: 1, aux: k })
        },
      })
    }
  }

  /* ------------------------------------------------ sepals ---- */
  for (let i = 0; i < 5; i++) {
    drawPetal({
      theta: (i / 5) * Math.PI * 2 + 0.3, r0: 0.34, L: 1.05 + rnd() * 0.2, W: 0.3, lift: -0.12, seed: rnd() * 6, shape: sepalShape,
      phi: [12, 118 + rnd() * 10], bend: [-14, 26], wrap: [0.9, 0.2], cup: [0.6, 0.3], roll: [0, 0],
    }, COMP.SEPAL, PAL.sepal, 0.5, 0.16 + rnd() * 0.06, rnd() * 0.04)
  }

  /* ------------------------------------------------ petals: phyllotaxis, inner -> outer ---- */
  const NP = 72
  for (let i = 0; i < NP; i++) {
    const k = i / (NP - 1)
    const j = () => (rnd() - 0.5)
    drawPetal({
      theta: i * GOLDEN + j() * 0.15,
      r0: 0.26 + 0.34 * k,
      L: (0.5 + 1.9 * Math.pow(k, 0.75)) * (0.92 + rnd() * 0.16),
      W: (0.34 + 0.98 * Math.pow(k, 0.62)) * (0.9 + rnd() * 0.2),
      lift: 0.16 * (1 - k) - 0.04,
      seed: rnd() * 6,
      shape: petalShape,
      phi: [3 + 16 * k, 5 + 100 * Math.pow(k, 1.3) + j() * 10],
      bend: [-(8 + 58 * Math.pow(k, 1.2)), -14 + 52 * k + j() * 8],
      wrap: [1.0, Math.max(0.12, 0.95 - 0.8 * k)],
      cup: [1.0, 0.95 - 0.5 * k],
      roll: [0, 0.4 * k],
    }, COMP.PETAL, k < 0.3 ? PAL.innerPetal : PAL.petal, k,
    (1 - k) * 0.66, clamp((1 - k) * 0.72 + rnd() * 0.05, 0, 1))
  }

  /* ------------------------------------------------ spiral centre ---- */
  const domes = [
    { R: 0.27, hgt: 0.16, lift: 0.08, arms: 5, turns: 3.6, dir: 1 },
    { R: 0.17, hgt: 0.12, lift: 0.17, arms: 4, turns: 2.6, dir: -1 },
  ]
  domes.forEach((d, di) => {
    const dome = (r) => d.hgt * Math.pow(Math.max(0, 1 - (r / d.R) ** 2), 0.7)
    const S = (r, ang) => toWorld(v3(r * Math.cos(ang), d.lift + dome(r), r * Math.sin(ang)))
    for (let a = 0; a < d.arms; a++) {
      const a0 = (a / d.arms) * Math.PI * 2 + di
      layLine(ctx, {
        S,
        line: (t) => [d.R * t, a0 + d.dir * d.turns * Math.PI * 2 * t],
        next: (t) => [d.R * t, a0 + (d.dir * Math.PI * 2) / d.arms + d.dir * d.turns * Math.PI * 2 * t],
        t0: 0.06, t1: 0.99, fill: 1.4, minH: 0.006, maxH: 0.05,
        hScale: (t) => 0.55 + 0.45 * t, // sentences shrink toward the heart of the spiral
        decorate: (w) => {
          const t = w.ab[0] / d.R
          const c = lerpColor(PAL.centre, t * 0.9 + (rnd() - 0.5) * 0.12).multiplyScalar(0.8 + 0.2 * t)
          Object.assign(w, { comp: COMP.CENTRE, color: c, hinge: w.pose[1].P.clone(), delay: clamp(0.92 - t * 0.14 - di * 0.02 + rnd() * 0.02, 0, 1), sway: 1 })
        },
      })
    }
  })

  const attributes = pack(ctx.out, rnd)
  const langs = new Set(ctx.out.map((w) => w.ph.lang))
  return { attributes, count: ctx.out.length, languages: langs.size, headBase }
}
```

### 8.1 Botany targets (what it must look like)

A classic white daisy (Leucanthemum / oxeye daisy):
- **Head** faces up and slightly toward the viewer, diameter ≈ 4.6 world units when open (ray tip to ray tip). The disc is ≈ 1.25 units across.
- **Ray petals**: ~55 long, narrow, strap-shaped white petals in two slightly offset whorls. Each ~8–10× longer than wide, nearly parallel-sided, rounded tip with a faint notch. When open they radiate flat (horizontal) with a slight downward droop toward the tips and a shallow lengthwise channel; a few are subtly twisted. In bud they stand straight up, curving inward so the tips converge into a closed cone.
- **Disc**: a low golden-yellow dome packed with tiny florets arranged in Fibonacci spirals (34 and 21 visible spiral arms in opposite directions). The very centre is a small raised greener-yellow "button" of unopened florets.
- **Involucre bracts**: two rings of small narrow green bracts under the head; in bud they clasp the bud like a cup; in bloom they fold back under the rays.
- **Stem**: long, slender, slightly S-curved, much thinner than a rose stem.
- **Leaves**: a basal rosette of 7 spatulate (spoon-shaped, long-stalked), round-toothed leaves arching out near the floor, plus 2 small narrow, toothed, clasping leaves partway up the stem.

### 8.2 Constants and palette

```js
const DEG = Math.PI / 180, GOLDEN = 137.50776 * DEG
const PAL = {
  ray:     [[0, '#b9c6ae'], [0.10, '#dfe4d8'], [0.30, '#f3f2ec'], [0.60, '#fbfaf6'], [0.90, '#ffffff'], [1, '#fff8ec']],
  rayEdge: [[0, '#ffffff'], [0.6, '#f8f5ec'], [1, '#efe6d2']],
  disc:    [[0, '#7d9a22'], [0.18, '#b8b21c'], [0.40, '#e9b40c'], [0.70, '#f6c21b'], [0.92, '#f0a50f'], [1, '#d9870b']], // t = 0 centre → 1 rim
  stem:    [[0, '#0f3a22'], [0.5, '#24744a'], [1, '#5aa874']],
  leaf:    [[0, '#123f27'], [0.45, '#2d8a55'], [1, '#a6d9a9']],
  bract:   [[0, '#173f26'], [1, '#7fb47e']],
}
// per-ray nuance, applied lightly (tintAmt 0.04–0.14) so the flower stays WHITE:
const TINTS = ['#eef3ff' /* pearl-blue */, '#fff4dc' /* ivory */, '#fdeef2' /* faint blush */, '#e9ecef' /* silver */]
```

White text will blow out under bloom post-processing, so the ray colours above deliberately top out at `#ffffff` only near the tips; the shader caps final brightness (see §9 change list).

### 8.3 Stem

```js
export const STEM = { P0: v3(0, 0, 0), P1: v3(0.32, 2.4, -0.18), P2: v3(-0.28, 4.6, 0.22), P3: v3(0.04, 6.4, 0.06) }
const stemR = t => 0.05 + 0.022 * Math.pow(1 - t, 1.4) + 0.045 * Math.pow(1 - smooth(t, 0, 0.05), 2)
```
- Same parallel-transported frames (SEG = 300) as the reference.
- Two helical layers of sentences: `{ n: 7, r: 1, tw: 1.4, c: 1 }` and `{ n: 5, r: 0.7, tw: -1.1, c: 0.6 }`, `maxH: 0.11`, `fill: 1.25`, delay = `w.tc` (sentences arrive just behind the growing tip).
- Just under the head (t > 0.9) thicken slightly into a small receptacle: `stemR` × (1 + 0.6·smooth(t, 0.9, 1)).

### 8.4 Head frame

`headBase = STEM.P3`, head axis = normalize(lerp(normalize(P3 − P2), (0,1,0), 0.5)), then tilt the axis an extra 12° toward +Z (toward the camera's final reveal side) so the face is visible. `toWorld(p)` = apply the head matrix (same as reference).

### 8.5 Ray petals (`COMP.RAY`) — reuse `petalGuide` + `drawPetal` from the reference

Shape function (strap with rounded, faintly notched tip):
```js
const rayShape = (u) => {
  u = clamp(u, 0, 1)
  const claw = Math.pow(smooth(u, 0, 0.14), 0.6) * (0.72 + 0.28 * smooth(u, 0, 0.4))
  const tip = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (u - 0.8) / 0.2), 2.2)))
  return claw * tip
}
// notch: inside petalGuide for RAY, pull the tip back slightly at the centre line:
//   y -= 0.035 * P.L * smooth(u, 0.93, 1) * (1 - Math.abs(v))   (apply along the petal's own length direction)
```

Two whorls (outer first). `N_OUT = 34`, `N_IN = 21`:
```js
for (const [whorl, n] of [[0, 34], [1, 21]]) for (let i = 0; i < n; i++) {
  const j = () => rnd() - 0.5
  const theta = (i / n) * Math.PI * 2 + whorl * (Math.PI / n) + j() * 0.05
  drawPetal({
    theta,
    r0: whorl ? 0.56 : 0.62,
    L: (whorl ? 1.78 : 1.95) * (0.92 + rnd() * 0.16),
    W: (whorl ? 0.15 : 0.17) * (0.9 + rnd() * 0.2),
    lift: whorl ? 0.05 : 0.0,
    seed: rnd() * 6,
    shape: rayShape,
    phi:  [3 + rnd() * 3,            86 + whorl * -8 + j() * 10],   // bud: upright | bloom: ~horizontal
    bend: [-(20 + rnd() * 8),        10 + rnd() * 10],              // bud: tips curl inward | bloom: gentle droop
    wrap: [1.0,                      0.04],                          // bud: curls around the axis | bloom: nearly flat across width
    cup:  [0.5,                      0.22],                          // lengthwise channel
    roll: [0,                        0.08 + rnd() * 0.06],           // tiny tip curl
  }, COMP.RAY, PAL.ray, /*k*/ 0.6,
     /*assembly delay*/ 0.30 + whorl * 0.06 + (i / n) * 0.10,
     /*open delay*/     0.06 + whorl * 0.16 + 0.48 * ((i / n + whorl * 0.5 / n) % 1) + rnd() * 0.04)   // spiral-sweep unfurl
}
```
Inside `drawPetal` for rays:
- Lines across the petal: `K = round(clamp(2W / sp(0.07), 3, 7))`; two sheets (front + back, back colour × 0.6) so it reads from underneath.
- `tone = 0.04 + u * 0.82 + |v0| * 0.06 + (rnd() − 0.5) * 0.08` into `PAL.ray`; brightness `× (0.62 + 0.38·smooth(u, 0, 0.5))` so the claw is greener/shadowed and the blade is white.
- Outline chain on both sides with `PAL.rayEdge`, `hScale: () => 0.03`, `gap: 0.1`, multiply `0.85`.
- Rays sway: `sway: 1`.

### 8.6 Involucre bracts (`COMP.BRACT`)

Two rings, 13 outer + 21 inner, `shape = u => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(u,0,1), 0.5))), 1.2)` (lanceolate):
```js
r0: 0.5 (outer) / 0.46 (inner), L: 0.42 / 0.34 (+rnd*0.06), W: 0.085 / 0.07, lift: -0.08 / -0.03,
phi: [6, 112 + rnd()*12], bend: [-8, 28], wrap: [0.9, 0.3], cup: [0.6, 0.3], roll: [0, 0]
assembly delay: 0.12 + rnd()*0.05 (they form first, around the bud); open delay: rnd()*0.05 (fold back early)
```
One line down the middle plus the outline chain (`hScale 0.03`), `PAL.bract`.

### 8.7 Disc — Fibonacci florets (`COMP.DISC`)

A dome in head-local space: `R = 0.6`, `dome(r) = 0.17 * Math.pow(max(0, 1 − (r/R)²), 0.75)`, lift `0.03`. Surface `S(r, ang) = toWorld(v3(r cos ang, lift + dome(r), r sin ang))`.

Lay sentences along the **parastichies** of a Vogel spiral (n points with `r_i = R√(i/n)`, `angle_i = i·GOLDEN`). Points with the same index mod F lie on one visible spiral arm. Make each arm a continuous line:
```js
// arm j of family F (F = 34 or 21); m runs along the arm
const Ntot = 900
const arm = (F, j, dir) => (t) => {
  const i = j + t * (Ntot - j)           // continuous index along the arm
  return [R * Math.sqrt(i / Ntot), j * GOLDEN + ((i - j) / F) * (F * GOLDEN) * dir]   // [r, ang]
}
```
- Family A: 34 arms (dir +1), sentence `maxH 0.042`, `minH 0.005`, `hScale: t => 0.45 + 0.55 * t` (shrinking toward the centre), `fill: 1.35`, `next` = the neighbouring arm.
- Family B: 21 arms in the opposite direction at a 0.008 higher offset along the dome normal, sentences at 70% of family A's height, colour × 0.85, so both spiral families are visible as a crossed lattice.
- Central button: `r < 0.16`, an extra dome bump `+0.05·(1 − r/0.16)²`, a 5-arm tight Archimedean spiral (`turns 2.4`), colours from the green end of `PAL.disc`.
- Colour: `lerpColor(PAL.disc, r / R + (rnd() − 0.5) * 0.08)` × `(0.82 + 0.18·r/R)`.
- **Assembly order: rim → centre** (real daisy florets open from the outside in): `delay = clamp(0.80 − (r/R) * 0.16 + rnd() * 0.02, 0, 1)` (later in the assembly than the rays). Hinge = own position; `sway: 1`.

### 8.8 Leaves (`COMP.LEAF`) — reuse the reference leaf surface (midrib profile + twist + fold)

Add a round-toothed (crenate) margin by modulating width: `w *= 1 + 0.13 * Math.sin(u * Math.PI * 2 * teeth) * smooth(u, 0.35, 1)`.

Spatulate shape: `shape(u) = 0.25 * smooth(u, 0, 0.1) + 0.75 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 1.6))), 0.8)` (long stalk, wide rounded end).

- **Basal rosette** (7 leaves): base at `stemCurve.getPoint(0.012)`, azimuths `i * GOLDEN`, `L: 1.6 + rnd()*0.7`, `W: 0.42`, `teeth: 6`, `elev: [80, 42]`, `droop: [4, 36]` (they arch out low; ensure the lowest point stays above y = 0.03), `fold: [1.2, 0.25]`, `twist: ±0.3`.
- **Stem leaves** (2): at t = 0.36 (az 30°) and t = 0.57 (az 210°), lanceolate `shape = sin(π u^0.7)^0.9`, `L: 0.95 / 0.7`, `W: 0.16 / 0.12`, `teeth: 5`, `elev: [84, 40]`, `droop: [4, 30]`.
- Midrib, angled veins (`veins = round(22·√density)`), and the leaf contour chain exactly like the reference.
- Leaf `delay` and `open` as in the reference; rosette leaves form slightly before stem leaves.

Target counts at density 1: stem ≈ 1.2k, leaves ≈ 4k, bracts ≈ 0.8k, rays ≈ 9k, disc ≈ 4k → **≈ 19–21k sentences**. Log the actual number.

---

## 9. Shaders — port exactly, then apply the change list (`wordShaders.ts`)

```js
// Every sentence is one instanced quad. The vertex shader flies it along a curved path,
// lands it on its petal/leaf/stem guide, unfolds it about its hinge, bends it onto the
// surface, carries the head up the growing stem and lights it. Two passes share it:
//   SOLID — the sentences themselves (alpha-to-coverage glyphs)
//   GLOW  — a faint additive trail on sentences while they travel

const vertex = /* glsl */ `
  attribute vec3 iPos0, iPos1, iTan0, iTan1, iNrm0, iNrm1, iHinge;
  attribute vec4 iUV, iShape, iFrom, iColor, iMeta;

  uniform float uTime, uGrow, uAssemble, uBudScale, uBloom, uLeaf, uLeafOpen, uSway;
  uniform vec3 uB0, uB1, uB2, uB3, uHeadBase;

  varying vec2 vUv;
  varying vec4 vRect;
  varying vec3 vColor;
  varying float vVis, vFly;

  vec3 bez(float t) {
    float s = 1.0 - t;
    return s*s*s*uB0 + 3.0*s*s*t*uB1 + 3.0*s*t*t*uB2 + t*t*t*uB3;
  }
  mat3 rotZX(float az, float ax) {
    float cz = cos(az), sz = sin(az), cx = cos(ax), sx = sin(ax);
    return mat3(cz, sz, 0., -sz, cz, 0., 0., 0., 1.) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
  }

  void main() {
    float comp = iMeta.x;
    float seed = iColor.w;
    vUv = uv;
    vRect = iUV;
    vec2 p = position.xy;
    float len = iShape.x, h = iShape.y;

    // ---- where in its life is this sentence?
    float local, uo;
    if (comp < 0.5) {                    // stem: sentences arrive just behind the growing tip
      local = clamp((uGrow * 1.07 - iFrom.w) / 0.07, 0.0, 1.0);
      uo = 1.0;
    } else if (comp < 1.5) {             // leaves
      local = clamp((uLeaf - iFrom.w * 0.72) / 0.28, 0.0, 1.0);
      uo = smoothstep(0.0, 1.0, clamp((uLeafOpen - iMeta.y * 0.6) / 0.4, 0.0, 1.0));
    } else {                             // centre, petals, sepals
      local = clamp((uAssemble - iFrom.w * 0.94) / 0.06, 0.0, 1.0);
      uo = comp < 2.5 ? 1.0 : smoothstep(0.0, 1.0, clamp((uBloom - iMeta.y) / 0.26, 0.0, 1.0));
    }

    // ---- unfold: rotate about the petal/leaf hinge, preserving distance
    vec3 d0 = iPos0 - iHinge, d1 = iPos1 - iHinge;
    vec3 target = iHinge + normalize(mix(d0, d1, uo) + 1e-6) * mix(length(d0), length(d1), uo);
    vec3 T = normalize(mix(iTan0, iTan1, uo));
    vec3 N = normalize(mix(iNrm0, iNrm1, uo));
    N = normalize(N - dot(N, T) * T);

    // ---- the head rides the tip of the growing stem; the bud itself grows
    float scale = 1.0;
    if (comp > 1.5) {
      target = bez(uGrow) + uBudScale * (target - uHeadBase);
      scale = uBudScale;
    }

    // ---- gentle breathing sway about the base of the stem
    float sw = iMeta.z * uSway;
    mat3 R = rotZX(sw * 0.028 * sin(uTime * 0.5), sw * 0.02 * sin(uTime * 0.37 + 1.3));
    target = R * target; T = R * T; N = R * N;
    vec3 B = cross(N, T);

    len *= scale; h *= scale;
    vec3 surf = T * (p.x * len) + B * (p.y * h)
              + N * (iShape.z * scale * 4.0 * p.x * p.x + iShape.w * scale * 4.0 * p.y * p.y);

    // ---- the journey: a curved path from the surrounding dark into place
    float e = 1.0 - pow(1.0 - local, 3.0);
    vec3 O = target + iFrom.xyz;
    if (O.y < 0.2) O.y = 0.2 + fract(seed * 13.0);
    vec3 swirl = vec3(sin(seed * 81.0), 0.4 + cos(seed * 37.0) * 0.5, cos(seed * 53.0)) * 0.9;
    vec3 C = mix(O, target, 0.45) + swirl + cross(normalize(target - O + 1e-5), vec3(0.0, 1.0, 0.0)) * 1.1;
    vec3 pos = (1.0 - e) * (1.0 - e) * O + 2.0 * (1.0 - e) * e * C + e * e * target;

    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float settle = smoothstep(0.55, 1.0, local);
    vec3 bill = (camRight * p.x * len + camUp * p.y * h) * mix(0.35, 1.0, e);
    vec3 wp = pos + mix(bill, surf, settle);

    vVis = smoothstep(0.02, 0.45, local);
    vFly = 1.0 - settle;

    // ---- light: soft pink key, champagne rim, low ambient
    vec3 V = normalize(cameraPosition - wp);
    vec3 L = normalize(vec3(0.45, 0.85, 0.55));
    float diff = abs(dot(N, L));
    float rim = pow(1.0 - abs(dot(N, V)), 3.0);
    vec3 base = iColor.rgb;
    vColor = base * (0.28 + 0.8 * diff) * vec3(1.0, 0.95, 0.97)
           + vec3(1.0, 0.86, 0.62) * rim * 0.12 * (0.3 + dot(base, vec3(0.33)));
    if (wp.y < 0.0) vVis = 0.0;

    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`

const fragHead = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uAtlasSize;
  varying vec2 vUv;
  varying vec4 vRect;
  varying vec3 vColor;
  varying float vVis, vFly;
  vec2 atlasUv() {
    float x = gl_FrontFacing ? vUv.x : 1.0 - vUv.x;   // readable from behind as well
    return vec2(mix(vRect.x, vRect.z, x), mix(vRect.y, vRect.w, vUv.y));
  }
`

export const solidVertex = vertex
export const solidFragment = fragHead + /* glsl */ `
  void main() {
    if (vVis < 0.002) discard;
    vec2 uv = atlasUv();
    float a = texture2D(uMap, uv).a;
    // keep thin strokes from vanishing in small mip levels
    vec2 dx = dFdx(uv * uAtlasSize), dy = dFdy(uv * uAtlasSize);
    float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
    a *= 1.0 + lod * 0.28;
    float th = mix(1.0, 0.42, vVis);
    float cov = smoothstep(th - 0.14, th + 0.14, a);
    if (cov < 0.01) discard;
    vec3 col = vColor * (1.0 + 0.45 * vFly) + vec3(1.0, 0.9, 0.75) * 0.1 * vFly;
    gl_FragColor = vec4(col, cov);
  }
`

export const glowVertex = vertex
export const glowFragment = fragHead + /* glsl */ `
  void main() {
    if (vFly < 0.01 || vVis < 0.01) discard;
    float halo = texture2D(uMap, atlasUv(), 2.5).a;
    gl_FragColor = vec4(vColor * halo * vFly * vVis * 0.35, 1.0);
  }
`
```

Change list for the daisy:
1. Component branches: `comp < 0.5` stem, `< 1.5` leaves, `else` head (disc, rays, bracts). Disc (`comp` ≈ 2) never unfolds (`uo = 1`); rays (3) and bracts (4) unfold with `clamp((uBloom − iMeta.y) / 0.26, 0, 1)` smoothstepped.
2. Lighting: key light colour warm white `vec3(1.0, 0.98, 0.95)`, rim light cool moonlight `vec3(0.80, 0.88, 1.0) * rim * 0.14`. Ambient floor 0.30.
3. **Anti-blowout for white**: after lighting, `vColor = min(vColor, vec3(0.93));` and in the solid fragment multiply the flight boost by 0.6 for rays (white text must still read as letters, not glowing blobs).
4. Very subtle translucency on rays: add `iColor.rgb * 0.08 * max(0.0, dot(-N, L))` so back-lit petals glow faintly.
5. Disc florets get a tiny per-sentence twinkle once settled: `vColor *= 1.0 + 0.06 * sin(uTime * 1.3 + seed * 40.0) * step(1.5, comp) * step(comp, 2.5);`

---

## 10. Master timeline (`growthTimeline.ts`)

`DURATION = 30`. Uniforms reset at creation: `uGrow 0.06, uAssemble 0, uBudScale 0.16, uBloom 0, uLeaf 0, uLeafOpen 0, uSway 0, uDust 0`. Camera state object `cam = { radius: 4.0, az: 28, el: 12, follow: 1, ty: 1.2 }`.

| time (s) | what happens | tweens |
|---|---|---|
| 0–5 | sentences drift in; a tiny closed bud (green bracts cupping white ray tips) on a short stem | `uDust → 1` (4 s, sine.out, @0); `uAssemble → 1` (22 s, none, @0.4); `uBudScale → 1` (10 s, power1.inOut, @0.4) |
| 1–14.5 | stem grows and lifts the bud | `uGrow → 1` (13.5 s, sine.inOut, @1.0) |
| 4–13 | rosette and stem leaves form, then open | `uLeaf → 1` (8.5 s @4.0); `uLeafOpen → 1` (7.5 s @8.5) |
| 10–21 | bracts fold back; ray petals unfurl in a spiral sweep, outer whorl first | `uBloom → 1` (11 s, sine.inOut, @10) |
| 15–22 | disc florets fill rim → centre (comes from the assembly delays) | — |
| 21–25 | full bloom settles, gentle sway begins | `uSway → 1` (4 s @21) |
| 25–30 | reveal with reflection → free orbit | camera below |

Camera keyframes (spherical around a target; `follow` lerps the target between a fixed point `(0, ty, 0)` and the bud tip on the growing stem):
```
@0  → radius 7.0, az 64,  el 14                         (10 s)  follow the rising bud
@10 → radius 8.6, az 108, el 32                         (6 s)   rise to see the face open
@16 → radius 9.6, az 160, el 48, follow 0.6, ty 5.8     (6 s)   look down onto the radial symmetry
@22 → radius 22,  az 204, el 8,  follow 0, ty 1.6       (4 s)   pull back to reveal the mirror reflection
@26 → radius 20,  az 232, el 6,  ty 0.8                 (4 s)
onComplete → free orbit
```

---

## 11. Scene components

**Experience.tsx**
- `<color attach="background" args={['#04050a']} />`, `<fogExp2 attach="fog" args={['#04050a', 0.028]} />` (cool midnight instead of the rose's wine colour).
- Lights (only for the floor; the sentences light themselves in-shader): ambient `#eef2ff` 1.0, point `[3, 8, 5]` intensity 40 distance 30 `#fff4e6`, spot `[-6, 10, -4]` angle 0.5 penumbra 1 intensity 55 `#cfdcff`.
- Uniform object created once per daisy: `uTime, uGrow, uAssemble, uBudScale, uBloom, uLeaf, uLeafOpen, uSway, uDust, uB0..uB3 (STEM points), uHeadBase`.
- `useLayoutEffect` builds the timeline; dev helpers `?seek=18&pause` freeze a moment and `&view=radius,az,el,ty` force the camera. Kill the timeline on unmount.
- `useFrame((_, dt) => uniforms.uTime.value += Math.min(dt, 0.05))`.
- `<EffectComposer multisampling={4}>` with `<Bloom mipmapBlur luminanceThreshold={0.95} luminanceSmoothing={0.15} intensity={0.22} radius={0.55} />` and `<Vignette eskil={false} offset={0.3} darkness={0.62} />`. (Higher threshold than the rose because the petals are white.)
- Loading: until data is ready, show a centred 6 px pulsing white dot over the canvas (CSS only) that fades out in 600 ms. Nothing else.

**TypographyDaisy.tsx** — port this exactly (rename only):
```jsx
import { useMemo } from 'react'
import * as THREE from 'three'
import { solidVertex, solidFragment, glowVertex, glowFragment } from '../shaders/wordShaders'

/**
 * The whole flower — stem, leaves, sepals, every petal and the spiral centre — is one
 * InstancedBufferGeometry of sentence quads, drawn in two passes. No flower mesh exists.
 */
export default function TypographyFlower({ atlas, flower, uniforms }) {
  const geometry = useMemo(() => {
    const base = new THREE.PlaneGeometry(1, 1, 8, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.index = base.index
    g.setAttribute('position', base.getAttribute('position'))
    g.setAttribute('uv', base.getAttribute('uv'))
    const four = new Set(['iUV', 'iShape', 'iFrom', 'iColor', 'iMeta'])
    for (const [k, arr] of Object.entries(flower.attributes)) {
      g.setAttribute(k, new THREE.InstancedBufferAttribute(arr, four.has(k) ? 4 : 3))
    }
    g.instanceCount = flower.count
    return g
  }, [flower])

  const [solid, glow] = useMemo(() => {
    const u = { ...uniforms, uMap: { value: atlas.texture }, uAtlasSize: { value: new THREE.Vector2(atlas.canvas.width, atlas.canvas.height) } }
    return [
      new THREE.ShaderMaterial({ uniforms: u, vertexShader: solidVertex, fragmentShader: solidFragment, side: THREE.DoubleSide, alphaToCoverage: true }),
      new THREE.ShaderMaterial({
        uniforms: u, vertexShader: glowVertex, fragmentShader: glowFragment, side: THREE.DoubleSide,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    ]
  }, [uniforms, atlas])

  return (
    <group>
      <mesh geometry={geometry} material={solid} frustumCulled={false} renderOrder={1} />
      <mesh geometry={geometry} material={glow} frustumCulled={false} renderOrder={2} />
    </group>
  )
}
```

**ReflectiveFloor.tsx** — port exactly, with `color="#101318"` and `mixStrength={58}`:
```jsx
import { useMemo } from 'react'
import * as THREE from 'three'
import { MeshReflectorMaterial } from '@react-three/drei'

// soft noise used to ripple the reflection very slightly, like polished lacquer
function useNoiseTexture() {
  return useMemo(() => {
    const s = 128, c = document.createElement('canvas')
    c.width = c.height = s
    const g = c.getContext('2d'), img = g.createImageData(s, s)
    for (let i = 0; i < s * s; i++) {
      const v = 110 + Math.random() * 40
      img.data.set([v, v, v, 255], i * 4)
    }
    g.putImageData(img, 0, 0)
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(6, 6)
    return t
  }, [])
}

function useShadowTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    grd.addColorStop(0, 'rgba(0,0,0,0.85)')
    grd.addColorStop(0.35, 'rgba(0,0,0,0.45)')
    grd.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 256, 256)
    return new THREE.CanvasTexture(c)
  }, [])
}

/** Glossy black planar mirror (real re-rendered reflection) with soft contact shadows. */
export default function ReflectiveFloor() {
  const noise = useNoiseTexture()
  const shadow = useShadowTexture()
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={0}>
        <planeGeometry args={[400, 400]} />
        <MeshReflectorMaterial
          resolution={1024}
          blur={[160, 40]}
          mixBlur={0.25}
          mixStrength={62}
          mixContrast={1.05}
          mirror={0.97}
          depthScale={0.35}
          minDepthThreshold={0.35}
          maxDepthThreshold={1.6}
          distortion={0.06}
          distortionMap={noise}
          color="#1a1418"
          metalness={0}
          roughness={0.75}
        />
      </mesh>
      {/* contact shadows: tight at the stem's foot, broad and faint under the bloom */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, 0]} renderOrder={0}>
        <planeGeometry args={[1.6, 1.6]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0.05, 0.003, 0.1]} renderOrder={0}>
        <planeGeometry args={[7, 7]} />
        <meshBasicMaterial map={shadow} transparent opacity={0.45} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}
```

**ParticleSystem.tsx** — port exactly; change the colour mix to pale gold pollen and cool white: `mix(vec3(1.0, 0.92, 0.62), vec3(0.88, 0.93, 1.0), vS)`, count 800:
```jsx
import { useMemo } from 'react'
import * as THREE from 'three'

/** Fine, slow, warm dust in the air — light motes only, never words. */
export default function ParticleSystem({ uniforms, count = 700 }) {
  const [geometry, material] = useMemo(() => {
    const pos = new Float32Array(count * 3), seed = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, r = 2 + Math.pow(Math.random(), 0.7) * 16
      pos.set([Math.cos(a) * r, Math.random() * 13, Math.sin(a) * r], i * 3)
      seed[i] = Math.random()
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1))
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, uDust: uniforms.uDust, uPx: { value: Math.min(window.devicePixelRatio, 2) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float seed; uniform float uTime, uDust, uPx; varying float vA; varying float vS;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * (0.05 + seed * 0.08), 13.0);
          p.x += sin(uTime * 0.21 + seed * 40.0) * 0.35;
          p.z += cos(uTime * 0.17 + seed * 23.0) * 0.35;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = (1.2 + seed * 2.4) * uPx * (9.0 / -mv.z);
          vA = uDust * (0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.7 + seed) + seed * 60.0), 2.0)) * smoothstep(0.0, 1.0, p.y);
          vS = seed;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vA; varying float vS;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA * 0.5;
          vec3 c = mix(vec3(1.0, 0.72, 0.82), vec3(1.0, 0.86, 0.62), vS);
          gl_FragColor = vec4(c * a, 1.0);
        }`,
    })
    return [g, m]
  }, [count, uniforms])
  return <points geometry={geometry} material={material} frustumCulled={false} />
}
```

**CameraController.tsx** — port exactly; the follow point is the bud tip `bez(uGrow) + up·(0.25 + 0.4·uBudScale)`:
```jsx
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { STEM } from '../utils/petalCoordinates'

const DEG = Math.PI / 180

/**
 * Scripted cinematography while the flower grows (values tweened by the master timeline),
 * then hands over to mouse/touch orbit + zoom with a slow auto-orbit.
 */
export default function CameraController({ cam, uniforms, free }) {
  const { camera, size } = useThree()
  const controls = useRef()
  const target = useRef(new THREE.Vector3(0, 1, 0))
  const curve = useMemo(() => new THREE.CubicBezierCurve3(STEM.P0, STEM.P1, STEM.P2, STEM.P3), [])
  const tmp = useMemo(() => new THREE.Vector3(), [])

  const view = useMemo(() => new URLSearchParams(window.location.search).get('view')?.split(',').map(Number), [])

  useFrame(() => {
    if (free) return
    if (view) Object.assign(cam, { radius: view[0], az: view[1], el: view[2], ty: view[3], follow: 0 })
    // follow the bud as the stem lifts it; keep the whole sculpture in frame on any aspect
    curve.getPoint(uniforms.uGrow.value, tmp)
    tmp.y += 0.3 + 0.5 * uniforms.uBudScale.value
    const fixed = new THREE.Vector3(0, cam.ty, 0)
    target.current.copy(fixed).lerp(tmp, cam.follow)
    const aspect = size.width / size.height
    const r = cam.radius / Math.min(1, aspect * 0.95)
    const az = cam.az * DEG, el = cam.el * DEG
    camera.position.set(
      target.current.x + r * Math.cos(el) * Math.sin(az),
      Math.max(0.25, target.current.y + r * Math.sin(el)),
      target.current.z + r * Math.cos(el) * Math.cos(az)
    )
    camera.lookAt(target.current)
  })

  useEffect(() => {
    if (free && controls.current) {
      controls.current.target.copy(target.current)
      controls.current.update()
    }
  }, [free])

  return (
    <OrbitControls
      ref={controls}
      enabled={free}
      enableDamping
      dampingFactor={0.06}
      autoRotate={free}
      autoRotateSpeed={0.35}
      minDistance={2.5}
      maxDistance={30}
      maxPolarAngle={Math.PI / 2 - 0.04}
      enablePan={false}
    />
  )
}
```

---

## 12. Optional closing quote (`ClosingQuote.tsx`)

At t = 27 s fade in (2.4 s, sine.inOut) a single centred line BELOW the mirror horizon, as an HTML overlay (not 3D), Cormorant Garamond italic 600, 18–22 px, colour `rgba(240,244,255,0.85)`, letter-spacing 0.02em:
"Love has no language, yet every language knows how to express it."
Fade it out when the user starts orbiting. If you add it, it must not appear before 27 s.

---

## 13. Acceptance checklist (verify each before you finish)

- [ ] Console shows `[daisy] ~20000 sentences · 117 languages`.
- [ ] Zero mesh geometry for the plant: one InstancedBufferGeometry, 2 materials, `frustumCulled={false}`.
- [ ] Hindi, Bengali, Tamil, Thai, Khmer, Myanmar, Arabic and Urdu read correctly (conjuncts joined, RTL correct) — i.e. the atlas was built AFTER fonts loaded.
- [ ] At 0–5 s you see a tiny closed bud: green bracts cupping white ray tips. Nothing looks like a rose.
- [ ] At ~20 s the rays lie nearly flat, radiating, with a gentle droop; the opening sweeps around the head.
- [ ] Disc is golden with a greener centre and visible crossed Fibonacci spirals; it fills from the rim inward.
- [ ] White petals read as white text, not glowing blobs (bloom threshold + colour cap).
- [ ] The reflection on the black mirror is visible in the final reveal; free orbit is clamped above the floor (`maxPolarAngle = π/2 − 0.04`), no pan, zoom 2.5–30, slow auto-rotate 0.35.
- [ ] R replays from the start. Phones get density 0.6 automatically.
- [ ] No TypeScript errors, no console errors, every file complete.

---

## 14. The 117 phrases (`languageData.ts`) — copy exactly

Each entry: `{ lang, text, font, rtl? }`. `font` is the script key from §4.

```json
[{"lang":"English","text":"I Love You","font":"latin"},
{"lang":"Hindi","text":"मैं तुमसे प्यार करता हूँ","font":"devanagari"},
{"lang":"Bengali","text":"আমি তোমাকে ভালোবাসি","font":"bengali"},
{"lang":"French","text":"Je t'aime","font":"latin"},
{"lang":"Spanish","text":"Te amo","font":"latin"},
{"lang":"Portuguese","text":"Eu te amo","font":"latin"},
{"lang":"Italian","text":"Ti amo","font":"latin"},
{"lang":"German","text":"Ich liebe dich","font":"latin"},
{"lang":"Japanese","text":"愛してる","font":"jp"},
{"lang":"Korean","text":"사랑해","font":"kr"},
{"lang":"Chinese (Simplified)","text":"我爱你","font":"sc"},
{"lang":"Arabic","text":"أحبك","font":"arabic","rtl":true},
{"lang":"Russian","text":"Я тебя люблю","font":"latin"},
{"lang":"Turkish","text":"Seni seviyorum","font":"latin"},
{"lang":"Thai","text":"ฉันรักคุณ","font":"thai"},
{"lang":"Greek","text":"Σ' αγαπώ","font":"greek"},
{"lang":"Dutch","text":"Ik hou van jou","font":"latin"},
{"lang":"Indonesian","text":"Aku cinta kamu","font":"latin"},
{"lang":"Chinese (Traditional)","text":"我愛你","font":"tc"},
{"lang":"Marathi","text":"मी तुझ्यावर प्रेम करतो","font":"devanagari"},
{"lang":"Nepali","text":"म तिमीलाई माया गर्छु","font":"devanagari"},
{"lang":"Tamil","text":"நான் உன்னை காதலிக்கிறேன்","font":"tamil"},
{"lang":"Telugu","text":"నేను నిన్ను ప్రేమిస్తున్నాను","font":"telugu"},
{"lang":"Gujarati","text":"હું તને પ્રેમ કરું છું","font":"gujarati"},
{"lang":"Kannada","text":"ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ","font":"kannada"},
{"lang":"Malayalam","text":"ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു","font":"malayalam"},
{"lang":"Punjabi","text":"ਮੈਂ ਤੈਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ","font":"gurmukhi"},
{"lang":"Odia","text":"ମୁଁ ତୁମକୁ ଭଲ ପାଏ","font":"oriya"},
{"lang":"Urdu","text":"میں تم سے محبت کرتا ہوں","font":"urdu","rtl":true},
{"lang":"Persian","text":"دوستت دارم","font":"arabic","rtl":true},
{"lang":"Hebrew","text":"אני אוהב אותך","font":"hebrew","rtl":true},
{"lang":"Sinhala","text":"මම ඔයාට ආදරෙයි","font":"sinhala"},
{"lang":"Khmer","text":"ខ្ញុំស្រលាញ់អ្នក","font":"khmer"},
{"lang":"Armenian","text":"Ես քեզ սիրում եմ","font":"armenian"},
{"lang":"Georgian","text":"მიყვარხარ","font":"georgian"},
{"lang":"Amharic","text":"እወድሃለሁ","font":"ethiopic"},
{"lang":"Ukrainian","text":"Я тебе кохаю","font":"latin"},
{"lang":"Kazakh","text":"Мен сені сүйемін","font":"latin"},
{"lang":"Mongolian","text":"Би чамд хайртай","font":"latin"},
{"lang":"Vietnamese","text":"Anh yêu em","font":"latin"},
{"lang":"Filipino","text":"Mahal kita","font":"latin"},
{"lang":"Malay","text":"Saya cintakan awak","font":"latin"},
{"lang":"Swahili","text":"Nakupenda","font":"latin"},
{"lang":"Zulu","text":"Ngiyakuthanda","font":"latin"},
{"lang":"Polish","text":"Kocham cię","font":"latin"},
{"lang":"Czech","text":"Miluji tě","font":"latin"},
{"lang":"Hungarian","text":"Szeretlek","font":"latin"},
{"lang":"Romanian","text":"Te iubesc","font":"latin"},
{"lang":"Swedish","text":"Jag älskar dig","font":"latin"},
{"lang":"Norwegian","text":"Jeg elsker deg","font":"latin"},
{"lang":"Danish","text":"Jeg elsker dig","font":"latin"},
{"lang":"Finnish","text":"Minä rakastan sinua","font":"latin"},
{"lang":"Icelandic","text":"Ég elska þig","font":"latin"},
{"lang":"Irish","text":"Tá grá agam duit","font":"latin"},
{"lang":"Welsh","text":"Rwy'n dy garu di","font":"latin"},
{"lang":"Catalan","text":"T'estimo","font":"latin"},
{"lang":"Hawaiian","text":"Aloha au iā ʻoe","font":"latin"},
{"lang":"Māori","text":"Kei te aroha au ki a koe","font":"latin"},
{"lang":"Esperanto","text":"Mi amas vin","font":"latin"},
{"lang":"Sanskrit","text":"अहं त्वयि स्निह्यामि","font":"devanagari"},
{"lang":"Assamese","text":"মই তোমাক ভাল পাওঁ","font":"bengali"},
{"lang":"Korean (formal)","text":"사랑합니다","font":"kr"},
{"lang":"Lao","text":"ຂ້ອຍຮັກເຈົ້າ","font":"lao"},
{"lang":"Burmese","text":"ချစ်တယ်","font":"myanmar"},
{"lang":"Pashto","text":"زه تا سره مینه لرم","font":"arabic","rtl":true},
{"lang":"Yiddish","text":"איך האָב דיך ליב","font":"hebrew","rtl":true},
{"lang":"Afrikaans","text":"Ek het jou lief","font":"latin"},
{"lang":"Albanian","text":"Të dua","font":"latin"},
{"lang":"Basque","text":"Maite zaitut","font":"latin"},
{"lang":"Belarusian","text":"Я цябе кахаю","font":"latin"},
{"lang":"Bulgarian","text":"Обичам те","font":"latin"},
{"lang":"Croatian","text":"Volim te","font":"latin"},
{"lang":"Serbian","text":"Волим те","font":"latin"},
{"lang":"Macedonian","text":"Те сакам","font":"latin"},
{"lang":"Slovak","text":"Ľúbim ťa","font":"latin"},
{"lang":"Slovenian","text":"Ljubim te","font":"latin"},
{"lang":"Estonian","text":"Ma armastan sind","font":"latin"},
{"lang":"Latvian","text":"Es tevi mīlu","font":"latin"},
{"lang":"Lithuanian","text":"Aš tave myliu","font":"latin"},
{"lang":"Galician","text":"Quérote","font":"latin"},
{"lang":"Luxembourgish","text":"Ech hunn dech gär","font":"latin"},
{"lang":"Maltese","text":"Inħobbok","font":"latin"},
{"lang":"Scottish Gaelic","text":"Tha gaol agam ort","font":"latin"},
{"lang":"Faroese","text":"Eg elski teg","font":"latin"},
{"lang":"Breton","text":"Da garout a ran","font":"latin"},
{"lang":"Occitan","text":"T'aimi","font":"latin"},
{"lang":"Corsican","text":"Ti tengu caru","font":"latin"},
{"lang":"West Frisian","text":"Ik hâld fan dy","font":"latin"},
{"lang":"Yoruba","text":"Mo nifẹ rẹ","font":"latin"},
{"lang":"Igbo","text":"A hụrụ m gị n'anya","font":"latin"},
{"lang":"Hausa","text":"Ina son ka","font":"latin"},
{"lang":"Somali","text":"Waan ku jeclahay","font":"latin"},
{"lang":"Xhosa","text":"Ndiyakuthanda","font":"latin"},
{"lang":"Malagasy","text":"Tiako ianao","font":"latin"},
{"lang":"Kinyarwanda","text":"Ndagukunda","font":"latin"},
{"lang":"Tswana","text":"Ke a go rata","font":"latin"},
{"lang":"Shona","text":"Ndinokuda","font":"latin"},
{"lang":"Chichewa","text":"Ndimakukonda","font":"latin"},
{"lang":"Lingala","text":"Nalingi yo","font":"latin"},
{"lang":"Wolof","text":"Dama la nob","font":"latin"},
{"lang":"Oromo","text":"Sin jaalladha","font":"latin"},
{"lang":"Azerbaijani","text":"Səni sevirəm","font":"latin"},
{"lang":"Uzbek","text":"Men seni sevaman","font":"latin"},
{"lang":"Turkmen","text":"Men seni söýýärin","font":"latin"},
{"lang":"Kyrgyz","text":"Мен сени сүйөм","font":"latin"},
{"lang":"Tatar","text":"Мин сине яратам","font":"latin"},
{"lang":"Tajik","text":"Ман туро дӯст медорам","font":"latin"},
{"lang":"Kurdish (Kurmanji)","text":"Ez ji te hez dikim","font":"latin"},
{"lang":"Javanese","text":"Aku tresna marang kowe","font":"latin"},
{"lang":"Sundanese","text":"Abdi bogoh ka anjeun","font":"latin"},
{"lang":"Cebuano","text":"Gihigugma tika","font":"latin"},
{"lang":"Samoan","text":"Ou te alofa ia te oe","font":"latin"},
{"lang":"Tongan","text":"ʻOku ou ʻofa atu","font":"latin"},
{"lang":"Fijian","text":"Au domoni iko","font":"latin"},
{"lang":"Haitian Creole","text":"Mwen renmen ou","font":"latin"},
{"lang":"Quechua","text":"Munakuyki","font":"latin"},
{"lang":"Guarani","text":"Rohayhu","font":"latin"}]
```

---

## 15. How to respond

1. First, a short plan (≤ 10 lines) listing the files you will create.
2. Then generate the files in the order of §3, each complete.
3. End with a short list of anything you could not do exactly as specified and what you did instead.
