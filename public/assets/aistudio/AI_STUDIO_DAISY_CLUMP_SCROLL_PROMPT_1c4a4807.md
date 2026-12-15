# CHANGE REQUEST — turn the single daisy into a clump of small daisies + smooth scroll-driven animation

You already built this app ("Daisy of a Thousand Tongues": a white daisy drawn only with "I love you" sentences in 117 languages, one InstancedBufferGeometry, 2 draw calls, 30 s GSAP master timeline, mirror floor, free orbit at the end). **Modify the existing code. Do not start over and do not change anything that is not mentioned here.** Every rule from the original brief still applies: no plant meshes, browser-shaped text atlas built after fonts load, deterministic seeded layout, one master timeline, no UI except what is listed below.

Two changes:
- **A.** Instead of one big daisy, a natural **clump of 9 small daisies** (open flowers, a half-open one and closed/nodding buds) rising from one shared bed of leaves, like a garden photo of oxeye / Shasta daisies.
- **B.** A **smooth scroll effect**: the user's scroll scrubs the same animation forward and backward with buttery inertia (Lenis + GSAP ScrollTrigger).

Work file by file. Every file you output must be complete (no "// ...unchanged" placeholders). Keep each file under ~400 lines; split helpers into new files if needed. If something here is ambiguous or impossible, say so in a short note at the end instead of guessing.

---

## A. THE CLUMP

### A1. The look (reference: a garden clump of white daisies)

- 6 open daisies at different heights, each facing a slightly different direction (some toward the viewer, some sideways, one seen almost in profile), flat white rays with a gentle droop, golden domed centres.
- 1 half-open daisy (rays only ~55 % open, still angled upward like a cup).
- 2 closed buds: one upright and tall, one **nodding** on a stem that arches over so the bud hangs sideways/down.
- Slender green stems that fan out slightly from a shared base area and lean apart, none perfectly straight.
- One shared bed of broad, glossy, toothed leaves at the bottom, plus a few small leaves partway up some stems.
- Heads are small relative to the stems (head diameter ≈ ¼ of stem height), as in a real clump.

### A2. Flower table (new file `src/data/clump.ts`)

World units, floor at y = 0, camera initially looks from +Z. `base` is where the stem leaves the leaf bed, `top` is the head position, `face` is the direction the open face points (unit-normalise it), `scale` multiplies every head dimension, `delay` is the stagger (0–0.3) and `bloomMax` caps how far the flower opens (0 = stays a bud).

```ts
export const FLOWERS = [
  // id   base (x, z)      top (x, y, z)          face (x, y, z)        scale  delay  bloomMax  kind
  { id: 0, base: [ 0.00,  0.00], top: [ 0.25, 6.2,  0.15], face: [ 0.15, 0.75,  0.65], scale: 1.00, delay: 0.00, bloomMax: 1.00, kind: 'open'  },
  { id: 1, base: [ 0.55, -0.35], top: [ 1.75, 5.5, -0.30], face: [ 0.45, 0.80,  0.40], scale: 0.92, delay: 0.05, bloomMax: 1.00, kind: 'open'  },
  { id: 2, base: [-0.50,  0.25], top: [-1.85, 4.7,  0.65], face: [-0.35, 0.70,  0.60], scale: 0.86, delay: 0.10, bloomMax: 1.00, kind: 'open'  },
  { id: 3, base: [ 0.30, -0.80], top: [ 0.85, 7.1, -1.90], face: [ 0.05, 0.85,  0.50], scale: 0.80, delay: 0.15, bloomMax: 1.00, kind: 'open'  },
  { id: 4, base: [-0.30, -0.70], top: [-1.15, 6.6, -1.75], face: [-0.20, 0.80,  0.55], scale: 0.78, delay: 0.19, bloomMax: 1.00, kind: 'open'  },
  { id: 5, base: [ 0.85,  0.30], top: [ 2.95, 4.1,  0.95], face: [ 0.95, 0.30,  0.10], scale: 0.72, delay: 0.23, bloomMax: 1.00, kind: 'open'  },  // seen in profile
  { id: 6, base: [-0.75, -0.20], top: [-2.90, 5.6, -0.40], face: [-0.30, 0.90,  0.30], scale: 0.70, delay: 0.26, bloomMax: 0.55, kind: 'half'  },
  { id: 7, base: [ 1.00, -0.55], top: [ 3.60, 7.3, -1.20], face: [ 0.00, 1.00,  0.00], scale: 0.62, delay: 0.08, bloomMax: 0.00, kind: 'bud'   },
  { id: 8, base: [-0.95,  0.45], top: [-3.30, 5.0,  0.90], face: [-0.55,-0.75,  0.35], scale: 0.62, delay: 0.12, bloomMax: 0.00, kind: 'nod'   },  // nodding bud
]
```

Clamp nothing silently: if any head would intersect another head (centres closer than `1.9 × max(scale)`), nudge that `top` outward along XZ by the minimum amount and log it.

### A3. Stems — one cubic Bézier per flower

For flower `f`: `P0 = (base.x, 0, base.z)`, `P3 = top`.
- Upright/open/half/bud: `P1 = P0 + (0, 0.38·h, 0) + 0.25·lean`, `P2 = P3 − 0.30·h·faceAxis + 0.15·lean`, where `h = top.y`, `lean = (top.x − base.x, 0, top.z − base.z)`, and `faceAxis = normalize(lerp(face, (0,1,0), 0.45))`.
- Nodding bud (`kind: 'nod'`): the stem rises then arches over: `P1 = P0 + (0, 0.55·h, 0)`, `P2 = (top.x − 0.15·lean.x, top.y + 0.9, top.z − 0.15·lean.z)`, so the last segment points downward and the bud hangs from the arc.
- Stem radius: `stemR(t) = (0.038 + 0.014·(1−t)^1.4 + 0.03·(1 − smooth(t,0,0.05))²) · (0.85 + 0.15·scale)` — thinner than the single daisy.
- Stem sentences: two helical layers `{ n: 5, r: 1, tw: 1.3 }` and `{ n: 4, r: 0.7, tw: -1.0 }`, `maxH 0.08`.

### A4. Heads — reuse the existing daisy head builder, parameterised

Refactor the existing head code into `buildDaisyHead(ctx, flower, headMatrix, opts)` where the head matrix places the head at `P3` with its local +Y aligned to `normalize(face)` (for buds: the stem tangent at t = 1). Multiply every head length (`r0`, `L`, `W`, disc `R`, dome height, bract sizes) by `0.55 · flower.scale`.

Per-head detail budget (sentence counts must drop so the whole clump stays fast):

| part | single daisy (old) | each clump head (new) |
|---|---|---|
| ray whorls | 34 + 21 | 21 + 13 |
| lines across each ray | 3–7 | 2–4 |
| disc spiral families | 34 + 21 arms | 21 + 13 arms |
| bracts | 13 + 21 | 8 + 13 |

- `kind: 'bud'` / `'nod'`: build bracts + rays only, rays in bud pose (they will never open because `bloomMax = 0`), plus a tiny disc (it stays hidden inside). The white tips should just peek out of the green bracts.
- `kind: 'half'`: normal head, `bloomMax 0.55`.

### A5. Shared leaf bed

Replace the per-plant rosette with one shared bed:
- 11 broad, ovate, sharply toothed leaves radiating from the clump centre (azimuths `i · GOLDEN`, bases spread within radius 1.0 around the origin), `L 1.5–2.3`, `W 0.55–0.75`, `teeth 9`, tooth depth 0.16, elevation `[80, 34]`, droop `[4, 30]`, lowest point ≥ y 0.03. Dark glossy green: use `PAL.leaf` multiplied by 0.85, with the midrib at tone 0.95.
- 5 small lanceolate stem leaves on flowers 0, 1, 3, 6 and 7 at t ≈ 0.35–0.55, `L 0.55–0.8`, `W 0.12–0.16`.
- Leaves belong to the clump, not to a flower (see A6: `flowerIndex = -1`).

### A6. GPU data: per-instance flower index + per-flower uniforms

Add ONE new per-instance attribute `iFlower` (vec4) in `pack()`: `(flowerIndex, delay, bloomMax, swayPhase)`. Leaves use `flowerIndex = -1, delay = 0, bloomMax = 1`. Pass sizes: `iFlower` is 4 components.

New uniforms (arrays, sized 9; keep the old scalar uniforms as the MASTER clocks):
```glsl
uniform vec3 uStemP[36];      // 4 Bézier points per flower: uStemP[f*4 + 0..3]
uniform vec3 uHeadBase[9];    // = P3 of each flower (the position the head was laid out at)
```
Fill them from `FLOWERS` once (`new THREE.Vector3` array uniforms).

Vertex shader changes (keep everything else as it is):
1. Per-flower clocks: `float d = iFlower.y; float stag(float x) { return clamp((x - d) / (1.0 - d), 0.0, 1.0); }`. Use `gGrow = stag(uGrow)`, `gAsm = stag(uAssemble)`, `gBud = mix(0.16, 1.0, stag((uBudScale - 0.16) / 0.84))`, `gBloom = stag(uBloom) * iFlower.z`. Use these everywhere the old shader used `uGrow / uAssemble / uBudScale / uBloom`, for stem, head and disc sentences. Leaves (`iFlower.x < 0`) use the master values unchanged.
2. `bez(t)` reads the flower's own four points: `int f = int(iFlower.x + 0.5); vec3 B0 = uStemP[f*4]; ...`. (Use a loop-free indexed read; WebGL2 allows dynamic indexing of uniform arrays in the vertex shader.)
3. Head ride: `target = bez(gGrow) + gBud * (target - uHeadBase[f]); scale = gBud;`.
4. Sway: rotate about the flower's OWN stem base, not the world origin, and give each flower its own phase so they don't sway in lockstep: `vec3 pivot = uStemP[f*4]; target = pivot + R * (target - pivot);` with `sin(uTime * 0.5 + iFlower.w)` and `sin(uTime * 0.37 + 1.3 + iFlower.w * 1.7)`. Taller flowers sway a little more: amplitude × `(0.7 + 0.05 · uStemP[f*4+3].y)`.
5. The time a flying sentence needs to arrive scales with its flower: keep the old flight code; just use `gAsm`.

Total sentence target at density 1: **26–30 k** (phones: density 0.6 → ~16–18 k). Log `[clump] N sentences · 117 languages · 9 flowers`.

### A7. Look adjustments

- Keep the white anti-blowout cap, but lower it slightly for the smaller heads: `min(vColor, vec3(0.9))`.
- Fog density 0.024 (the clump is wider). Background stays `#04050a`.
- Add a very soft green ground haze: a large additive plane or radial sprite at y ≈ 0.6 behind the clump, colour `#0d2416`, opacity 0.35, no depth write (this suggests the dark garden in the reference photo without adding any plant geometry).
- Optional, only if it stays above 50 fps: `@react-three/postprocessing` `DepthOfField` with focus on the clump centre during the final reveal (focusDistance from the camera to (0, 4.5, 0), bokehScale 2.5), to echo the photo's shallow depth of field.

### A8. Camera (same structure, wider framing)

Follow target = lerp of fixed `(0, ty, 0)` and the **centroid of the heads of flowers 0–2** riding their stems. Keyframes:
```
@0  radius 6.5,  az 20,  el 10, follow 1                (start close on the first bud: flower 0)
@0  → radius 10,  az 52,  el 12                     (10 s) the clump rises
@10 → radius 12,  az 96,  el 22                     (6 s)  sweep across as the heads open one by one
@16 → radius 13,  az 148, el 34, follow 0.5, ty 5.4 (6 s)  look down into the open faces
@22 → radius 24,  az 200, el 7,  follow 0, ty 2.2   (4 s)  pull back: whole clump + reflection
@26 → radius 22,  az 228, el 5,  ty 1.6             (4 s)
```
`minDistance 4`, `maxDistance 36`.

---

## B. SMOOTH SCROLL EFFECT

The scroll position scrubs the SAME 30 s master timeline (bud → growth → bloom → reveal). Scrolling down plays it, scrolling up rewinds it, all with smooth inertia. `uTime` keeps running on its own, so sway, twinkle and dust stay alive even when the user stops scrolling.

### B1. Packages

Add `lenis` (latest 1.x) and use GSAP's `ScrollTrigger` plugin (`gsap/ScrollTrigger`, `gsap.registerPlugin(ScrollTrigger)`).

### B2. Page structure

```html
<div id="stage">   <!-- position: fixed; inset: 0; z-index: 0 — the R3F <Canvas> lives here -->
<main id="track">  <!-- position: relative; z-index: 1; height: 700vh; pointer-events: none (except its children if any) -->
```
- `html, body { overflow: auto; }` now (was hidden). Hide the scrollbar visually (`scrollbar-width: none; ::-webkit-scrollbar { display: none }`) but keep scrolling functional.
- **Important:** the canvas must NOT block page scrolling. While the animation is scripted, set the canvas wrapper `pointer-events: none` and remove `touch-action: none` from it. Only switch to `pointer-events: auto` + `touch-action: none` in free-orbit mode (B5).

### B3. Lenis setup (`src/utils/smoothScroll.ts`)

```ts
const lenis = new Lenis({ duration: 1.4, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), smoothWheel: true, wheelMultiplier: 0.9, touchMultiplier: 1.4 })
lenis.on('scroll', ScrollTrigger.update)
gsap.ticker.add((time) => lenis.raf(time * 1000))
gsap.ticker.lagSmoothing(0)
```
Destroy it on unmount. Export the instance for B6.

### B4. Scrubbing the timeline

- Create the master timeline **paused** (`gsap.timeline({ paused: true })`) and remove its `onComplete`.
- `ScrollTrigger.create({ trigger: '#track', start: 'top top', end: 'bottom bottom', scrub: 1.2, animation: tl })` — `scrub: 1.2` adds a 1.2 s catch-up, so the flower keeps easing for a moment after the wheel stops. That is the "smooth" feel.
- The GSAP tweens must be fully reversible: no `onStart` side effects, no `.set()` calls that are not on the timeline, and initial uniform values set with `tl.set(..., 0)` or `fromTo`, so scrolling back to the top returns exactly to the empty dark scene.
- Map the 30 s to 7 viewport heights. Add `snap` only at the very end: if progress > 0.97 when the user stops, glide to 1.
- Scroll velocity bonus: pass `lenis.velocity` (clamped to ±40, smoothed with a 0.1 lerp per frame) into a new uniform `uScrollVel`. Use it in two subtle places:
  1. ParticleSystem: dust rises `+ abs(uScrollVel) * 0.02` faster and stretches slightly (`gl_PointSize *= 1.0 + abs(uScrollVel) * 0.01`).
  2. Word shader, flying sentences only (`vFly > 0`): extra glow `* (1.0 + abs(uScrollVel) * 0.015)`.
  Keep both effects small; at rest they must be exactly zero.

### B5. Free orbit at the end

- When scroll progress ≥ 0.995: enable OrbitControls (rotate + slow auto-rotate), set the canvas wrapper to `pointer-events: auto; touch-action: none`. **Disable OrbitControls zoom** (the wheel belongs to the page scroll). Pinch-zoom on touch is allowed.
- When progress drops below 0.99 again (the user scrolls up): disable OrbitControls, restore `pointer-events: none`, and blend the camera from wherever the user left it back to the scripted pose over 0.8 s (lerp position and target with `1 − exp(−6·dt)` per frame) so there is no jump.
- While in free orbit, a wheel-up still scrolls the page and rewinds the scene. To make sure the wheel does not dead-end in free mode, keep listening to Lenis, not to the canvas.

### B6. Minimal UI allowed

- A tiny scroll cue: centred at the bottom, a 1 px × 28 px line with a slowly travelling dot, `rgba(240,244,255,0.5)`, fades in 1.2 s after the fonts are ready, fades out after the first 2 % of scroll and never returns. No text.
- The closing quote (if already built) now appears from scroll progress 0.9 → 1.0, opacity mapped directly to progress, and fades out when scrolling back.
- Key **R**: `lenis.scrollTo(0, { duration: 2.4 })` (rewinds the whole sequence smoothly).
- URL `?autoplay`: skip scroll control and play the timeline over 30 s like before (handy for screen recording). In this mode, animate `lenis.scrollTo(bottom, { duration: 30, easing: t => t })` so the same path is used.
- Respect `prefers-reduced-motion`: Lenis off (native scroll), `scrub: true` without lag, no velocity effects.

### B7. Mobile

- Lenis `syncTouch: false` (native touch momentum feels best on phones). The canvas stays `pointer-events: none` during the scripted part so swipes scroll the page.
- Density 0.6 on small screens (unchanged); DepthOfField off on mobile.
- Use `100svh` for the stage height so mobile browser bars don't cause a resize jump.

---

## C. Acceptance checklist

- [ ] 9 flowers: 6 open at different heights and angles, 1 half-open, 1 upright bud, 1 nodding bud; one shared toothed leaf bed. Still 2 draw calls, no plant meshes.
- [ ] The flowers grow and open in a staggered wave, not all at once; each sways on its own rhythm around its own stem base.
- [ ] Console: `[clump] ~28000 sentences · 117 languages · 9 flowers`; 60 fps on a laptop.
- [ ] Scrolling down plays the animation smoothly; stopping the wheel lets it glide ~1 s; scrolling up rewinds to the empty dark scene exactly.
- [ ] No jump when entering or leaving free orbit; the wheel never gets stuck on the canvas.
- [ ] Touch: swiping scrolls the page during the sequence, and orbits only at the end.
- [ ] R rewinds smoothly; `?autoplay` plays the 30 s film; reduced-motion is respected.
- [ ] All scripts still render correctly (Hindi, Tamil, Thai, Khmer, Myanmar, Arabic, Urdu).
- [ ] No TypeScript or console errors; every changed file is complete.

## D. How to respond

1. A ≤ 10-line plan listing which files you will change or add.
2. The complete changed/new files.
3. A short note of anything you could not do exactly as specified.
