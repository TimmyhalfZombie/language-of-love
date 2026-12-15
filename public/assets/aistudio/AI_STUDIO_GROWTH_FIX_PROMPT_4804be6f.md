# FIX REQUEST — the growth looks wrong: heads ("crowns") appear before their stems exist, and sentences are scattered across the sky. Rebuild the opening as a smooth, faster, strictly ordered organic growth.

**What is wrong now (seen in a screenshot about 6 s into the opening):**
1. The spiky green heads (bracts/buds) are already floating at the top while the stems below them are only partly built. Some heads are not even attached to a stem tip. It looks generic and broken.
2. Hundreds of small sentences are scattered across the whole sky, flying in from far away. It looks like noise, not like a plant growing.
3. Stems, leaves and heads take too long to build (stems finish at ~14 s).

**Root cause to fix:** each part of a flower uses its own timing (master uniforms staggered separately, stem visibility from one value, head position from another), so they drift out of sync. Replace this with **one clock and one precomputed schedule per sentence**, generated in JS from the same functions that place the stem tip, so the order is guaranteed by construction.

**Modify the existing code; do not start over.** Do not change the flowers' shapes or colours, the 4 s hold, click-to-continue, the scroll tour or the fly-through zoom. The opening must still total 30 s so the rest of the flow is untouched. Every file you output must be complete (no "// ...unchanged"). If something conflicts with the current code, say so in a short note at the end.

---

## 1. One clock

- The master GSAP timeline tweens ONE uniform `uT` from 0 → 30 (seconds, `ease: 'none'`), plus the camera tweens (§6). Remove the old staggered `uGrow / uAssemble / uBudScale / uBloom / uLeaf / uLeafOpen` uniforms and the per-flower `stag()` remapping in the shader.
- `uSway` is still tweened (0 → 1 from 18 s to 21 s), and `uDust` 0 → 1 from 0 to 2 s.
- Every frame (`useFrame`), compute per-flower values on the CPU from `uT` with the SAME JS functions used to build the schedule (§2), and upload them as uniform arrays:
  - `uTip[9]` (float): stem growth 0..1 for each flower
  - `uBud[9]` (float): head scale for each flower
  The shader uses `bez_f(uTip[f])` for the head position and `uBud[f]` for its scale. Because the schedule (§3) and these uniforms come from the same functions, a head can never be anywhere except on its own stem tip.

## 2. Per-flower growth functions (shared JS module `src/animations/growthSchedule.ts`)

Each flower `f` has a start offset `S[f]` in seconds (it is a clump, so they don't all start at once):
```ts
export const S = [0.0, 0.25, 0.45, 0.7, 0.9, 1.1, 1.3, 0.35, 0.6] // index = flower id
const easeInOutCubic = (x) => x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x + 2, 3) / 2
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t*t*(3 - 2*t) }

export const STEM_START = 0.6, STEM_DUR = 4.2               // the stem grows in 4.2 s
export const tip = (f, T) => easeInOutCubic(Math.min(1, Math.max(0, (T - S[f] - STEM_START) / STEM_DUR)))
export const tipDone = (f) => S[f] + STEM_START + STEM_DUR    // ≈ 4.8 – 6.1 s
export const bud = (f, T) => {                                // head scale
  const d = tipDone(f)
  return 0.20 * sm(d - 0.5, d + 0.3, T) + 0.18 * sm(d + 0.3, d + 1.8, T) + 0.62 * sm(d + 2.4, d + 6.5, T)
}
// time at which the tip reaches stem parameter t (numerical inverse of tip(); 64-step bisection)
export const timeTipReaches = (f, t) => { /* bisection on T in [S[f], tipDone(f)] */ }
```
The head scale starts at **0** (the head does not exist until its stem is finished), pops gently to a small bud as the tip arrives, then swells while opening.

## 3. Per-sentence schedule (computed once in JS while laying out, packed into a new instance attribute)

Replace `iFrom.w` (delay) and `iMeta.y` (open delay) with one new attribute **`iTime` (vec4) = (appearStart, appearDur, openStart, openDur)** in seconds. Rules per component (`d = tipDone(f)`, `u` = position along the part 0..1, `rnd()` = the seeded PRNG):

| component | appearStart | appearDur | openStart / openDur | how it appears (§4) |
|---|---|---|---|---|
| **Stem** sentence at stem param `t` | `timeTipReaches(f, t) − 0.05` | 0.45 | — (no unfold) | **written in place** right behind the growing tip |
| **Leaf bed** leaf `k` (11 leaves), sentence at midrib position `u` | `0.3 + k·0.12 + u·1.6 + rnd()·0.1` | 0.5 | open `0.5 + k·0.12`, dur 1.8 | grows out from the leaf base toward the tip while the leaf unrolls |
| **Stem leaf** at stem param `tL` | `timeTipReaches(f, tL) + 0.15 + u·0.6` | 0.45 | open `timeTipReaches(f, tL) + 0.3`, dur 1.3 | unrolls from the stem |
| **Bracts** | `d − 0.35 + rnd()·0.25` | 0.45 | open `d + 2.6 + rnd()·0.3`, dur 1.8 | **emerge from the stem tip** outward |
| **Rays** (sentence at `u` along the ray) | `d + 0.2 + u·1.1 + rnd()·0.15` | 0.5 | open `d + 3.0 + rayOpenDelay·4.0`, dur 2.6 (`rayOpenDelay` = the existing 0..1 spiral-sweep delay) | **emerge from the bud centre**, base first, folded up inside the bracts |
| **Disc** (sentence at radius `r`, disc radius `R`) | `d + 5.0 + (1 − r/R)·3.0 + rnd()·0.1` (rim first → centre) | 0.5 | — | rise up out of the disc surface |

`bloomMax` still applies: half-open flowers multiply the unfold by 0.55; buds (`bloomMax 0`) never open (their rays still appear inside the bracts, tips just peeking).

Resulting pace (≈ 2× faster building than now): leaf bed done ≈ 4 s, stems done ≈ 5–6 s, buds formed ≈ 6–7 s, petals unfurl ≈ 8–16 s, discs fill ≈ 10–17 s, settle and sway 18–22 s, camera reveal 22–30 s (unchanged).

## 4. How sentences appear: local emergence, no long flights

Remove the old flight from the dark entirely: no `iFrom` offsets of 1.4–4.2 units, no Bézier swirl paths, no camera-facing billboard phase. Sentences must look like the plant is **writing itself**.

In the vertex shader:
```glsl
float a = smoothstep(iTime.x, iTime.x + iTime.y, uT);           // 0 → 1 appear
float uo = smoothstep(iTime.z, iTime.z + iTime.w, uT) * bloomMax; // unfold (0 if openDur == 0 → use 1.0 for stem/disc)
```
- Position = the final surface position (with unfold, bend, head ride and sway as now), plus a short **emergence offset** that eases to zero with `e = 1 − (1 − a)³`:
  - stem: `−T_stem · 0.06` (slides up out of the sentence below, along the stem direction)
  - leaves: toward the leaf base by `0.08 · scale`
  - bracts / rays: from the head centre: `mix(headCentre_f, target, e)` (they grow outward from the bud)
  - disc: `−headAxis · 0.03` (rises out of the dome)
- Size: quad length and height × `mix(0.25, 1.0, e)`, so each sentence grows into place, never pops.
- Opacity/coverage: `vVis = smoothstep(0.0, 0.6, a)` (keep the existing SDF edge fade tied to `vVis`).
- **Fresh-ink glow:** for the first 0.6 s after appearing, add brightness `vFresh = 1 − smoothstep(0.0, 0.6, uT − iTime.x − iTime.y)`, multiplied by `a > 0`: `col *= 1.0 + 0.5 * vFresh` plus a faint warm tint `vec3(1.0, 0.95, 0.85) * 0.08 * vFresh`. The glow pass now renders this fresh-ink halo (instead of the flight trail), so the growing tip of each stem has a soft travelling shimmer.
- Before `appearStart`: `vVis = 0`, discard. Nothing is visible in the sky. The only things in the air are the dust motes.

## 5. Hard invariants (assert these in dev mode and log a warning if broken)

1. Every head sentence (bract, ray, disc) has `appearStart ≥ tipDone(f) − 0.4`. No head before its stem.
2. Every stem sentence at `t` appears no earlier than the tip reaches `t`.
3. A stem leaf never appears before the tip passes it.
4. For each flower, the head position each frame is `bez_f(uTip[f])`. Never a fixed position.
5. All motion uses smooth curves (`smoothstep`, cubic ease). Plot or log `tip(f, T)` for flower 0 at 0.1 s steps in dev to check there are no jumps.

## 6. Camera for the faster growth

The camera follows the growth sooner (target = centroid of the tips of flowers 0–2 = `bez_f(uTip[f])`):
```
@0   radius 6.5, az 20, el 10, follow 1              (start low near the leaf bed)
@0   → radius 9.5,  az 50,  el 12            (6 s)   stems rising
@6   → radius 12,   az 98,  el 22            (8 s)   buds form, petals start unfurling
@14  → radius 13,   az 150, el 34, follow 0.5, ty 5.4   (8 s)   look into the opening faces and filling discs
@22  → radius 24,   az 200, el 7, follow 0, ty 2.2      (4 s)   reveal with reflection (unchanged)
@26  → radius 22,   az 228, el 5, ty 1.6                 (4 s)   (unchanged end pose = tour start pose)
```

## 7. Acceptance checklist

- [ ] At no point is a head (bud, bracts, petals or disc) visible before its stem has fully grown, and every head sits exactly on its own stem tip.
- [ ] No sentences scattered across the sky; the only things in the air are dust motes.
- [ ] Leaves unroll from their bases; stems are written upward with a soft shimmer at the tip; buds emerge from the tips; petals grow out of the buds and unfurl in a spiral sweep; discs fill rim → centre.
- [ ] Leaves and stems finish by ≈ 6 s, buds by ≈ 7 s, full bloom by ≈ 17 s; the opening still ends at 30 s.
- [ ] Motion is smooth everywhere (no pops, jumps or stutters), at 60 fps.
- [ ] Scrubbing `?seek=3`, `?seek=6`, `?seek=12` with `&pause` shows a consistent, attached plant at each moment.
- [ ] The hold, click-to-continue, scroll tour and fly-through zoom still work as before.
- [ ] No TypeScript or console errors; every changed file is complete.

## 8. How to respond

1. A ≤ 8-line plan listing the files you will change or add.
2. The complete changed files.
3. A short note of anything you could not do exactly as specified.
