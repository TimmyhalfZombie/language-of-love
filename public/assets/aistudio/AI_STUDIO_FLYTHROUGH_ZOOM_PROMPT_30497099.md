# CHANGE REQUEST — replace the "inspect" zoom with a free fly-through zoom (go right inside the flowers and stems, and the "I love you" text stays readable)

The current zoom flies to a sentence, frames it face-on, rolls the camera and stops at a minimum distance from the surface. That is NOT what I want. I want the **original orbit-style zoom feel**: you zoom toward wherever you point, the camera keeps going **straight through the petals, into the golden discs and inside the stems**, with no wall that stops it, and the sentences around you stay sharp and readable the whole way in.

**Modify the existing code; do not start over.** Do not change the opening, the 4 s hold, click-to-continue, the scroll tour, the flowers or their colours. Every file you output must be complete (no "// ...unchanged"). If something conflicts with the current code, say so in a short note at the end.

---

## 1. Remove these parts of the current inspect feature

- `flyTo()` framing (the camera positioned along the sentence normal at a computed distance) and the double-click/double-tap fly-to.
- Locking or rolling `camera.up` to the sentence's reading direction, and the auto-straighten after panning. **The camera's up vector is always world +Y**, like the original OrbitControls.
- Surface-hugging pan (re-picking the screen centre to slide along the surface).
- The minimum distance to the surface (0.06) that stops the camera.
- The occluder dithering that hid petals between the camera and the focus point (I WANT to pass through them).
- The focus emphasis (brightening near the focus / dimming far sentences).

Keep: the GPU pick pass (used below to aim the zoom), the SDF text atlas (crisp glyphs), the dark contrast halo, sway freezing, dust fading near the camera, and the language caption.

## 2. Inputs (unchanged mapping, new behaviour)

| input | TOUR (after click-to-continue) | ZOOM mode |
|---|---|---|
| wheel / two-finger scroll | scrolls the page (camera tour) | fly forward / back (§3) |
| Ctrl/⌘ + wheel, trackpad pinch (`preventDefault` so the browser doesn't zoom the page) | enter ZOOM and fly toward the point under the cursor | fly forward / back |
| touch pinch | enter ZOOM, fly toward the pinch midpoint | fly forward / back |
| drag (left mouse / one finger) | rotate offset (as now) | orbit around the current target, up = world Y (§4) |
| right-drag or Shift + drag | — | look around in place (§4) |
| Esc, or flying all the way back out | — | glide back to the exact tour pose you left from (1.2 s), then `lenis.start()` |

Entering ZOOM: `lenis.stop()`, freeze sway (`uSway` → 0 in 0.35 s), and remember the tour pose. Leaving ZOOM: restore all of them.

## 3. The fly-through zoom (core of this change)

Behave like `OrbitControls` dolly with `zoomToCursor`, but the target never acts as a wall.

**State:** `camera.position`, `target` (the orbit pivot), `zoomVel` (damped velocity).

**Each wheel/pinch event:**
1. Aim: `hit = pick(cursorX, cursorY)`. The direction is `dir = normalize(hit ? hit.point − camPos : ray through the cursor)`.
2. **Speed scales with what is ahead**: `ahead = hit ? distance(camPos, hit.point) : distance(camPos, target)`. Step = `clamp(ahead · 0.18 · notches, 0.0015, 3.0)`, where `notches = −deltaY / 100` (trackpads give fractions, mice ±1). This makes the motion fast in open space and slow and precise near text, so the user can never "overshoot" a sentence without seeing it.
3. Add to `zoomVel` along `dir`. Every frame: `camPos += zoomVel · dt·60`, `zoomVel *= exp(−9·dt)` (smooth glide, same feel as the Lenis scroll).
4. Zoom-to-cursor: move `target` by the same displacement projected onto the plane perpendicular to the view direction, so the point under the cursor stays under the cursor.
5. **Push-through (no wall):** if moving forward would bring the camera within `0.12` of `target`, push `target` forward along the view direction by the same amount instead of stopping. The camera keeps travelling into the flower, through petals, into a disc and inside a stem.
6. Flying backwards is the exact reverse (target pulls back too). When `distance(camPos, tourPose) < 0.3` while flying back out, or the camera is farther from the clump centre than the tour pose was, leave ZOOM (§2).

**Bounds:** keep the camera above the mirror (`camPos.y ≥ 0.03`) and inside a 40-unit radius of the clump centre. Nothing else limits it.

## 4. Rotation while zoomed

- **Orbit (left drag / one finger):** rotate around `target` with up = world +Y, polar angle clamped to `[0.05, π − 0.05]` (inside the flower you may look up from below). Damping 0.08, like OrbitControls `enableDamping`.
- **Look around in place (right-drag / Shift-drag / two-finger rotate on touch):** rotate the view direction around the camera's own position (yaw around world Y, pitch clamped ±85°) and move `target` to `camPos + newDir · distance(camPos, target)`. This is what lets you stand inside a stem and look up and down along the walls of text.
- You may use drei `OrbitControls` for the orbit part (with `zoomToCursor`, `enableZoom: false` since zoom is custom, `enablePan: false`), as long as it stays consistent with the custom target logic, or write it yourself. Never let two controllers fight over the camera.

## 5. Rendering inside the flower: the text must stay readable at any closeness

1. **Near/far planes:** each frame in ZOOM, `camera.near = clamp(ahead · 0.03, 0.0004, 0.05)` and `camera.far = 120`; call `updateProjectionMatrix()` only when near changes by > 10 %. Restore near 0.05 / far 250 outside ZOOM.
2. **Logarithmic depth** (otherwise petals' front/back sheets z-fight at tiny near values): create the renderer with `logarithmicDepthBuffer: true` and add the three.js chunks to EVERY custom `ShaderMaterial` (word solid, glow, pick, particles):
   - vertex: `#include <common>` + `#include <logdepthbuf_pars_vertex>` at the top, `#include <logdepthbuf_vertex>` right after `gl_Position = ...`
   - fragment: `#include <logdepthbuf_pars_fragment>` at the top, `#include <logdepthbuf_fragment>` at the start of `main()`
   - Check that `MeshReflectorMaterial` and the post-processing still work with it.
3. **Readable from behind and from inside:** keep the existing behaviour where back-facing text is mirrored so it reads correctly; inside a stem you see the stem's sentences from the inside and they must read left-to-right. Make sure the solid pass stays `side: DoubleSide` and that lighting uses `abs(dot(N, L))`, so the inside isn't black. Add a small interior fill: `vColor += iColor.rgb * 0.10 * uZoom`, so text seen from inside stems and discs is never too dark to read.
4. **Crisp glyphs:** keep the SDF shading. In ZOOM (`uZoom` tweened 0→1 in 0.4 s) use the true glyph edge (no far-thickening) and the dark contrast halo (`alpha 0.55 · uZoom`).
5. **Huge glyphs right at the lens:** fade out only fragments closer than `0.015` units to the camera (`smoothstep(0.004, 0.015, distToCam)`), so a sentence doesn't become a blurry wall filling the screen. Everything farther stays fully visible, including petals right in front of you.
6. **Glow and fog:** in ZOOM, bloom intensity → 0.08 and threshold → 0.98; DepthOfField off; fog density × 0.3 so the inside of the clump isn't hazy. Restore on exit.
7. **Dust:** keep fading motes within 1.2 units of the camera.
8. **Caption:** keep the small "Language · phrase" pill for the sentence at the screen centre (from the pick pass), updated at most every 250 ms, and only while in ZOOM.

## 6. Performance

The pick runs at most once per frame, only while zooming or moving. Logarithmic depth costs a little fragment work; keep 60 fps on a laptop. If `EXT_frag_depth` is unavailable (very rare on WebGL2), fall back to the normal depth buffer with near ≥ 0.002 and note it.

## 7. Acceptance checklist

- [ ] After click-to-continue, Ctrl/⌘ + wheel or pinch zooms toward exactly where I point, smoothly, with gliding inertia.
- [ ] Keep zooming and the camera passes straight THROUGH petals, into a golden disc and INSIDE a stem. Nothing stops it.
- [ ] Inside a stem I can look around (right-drag / Shift-drag) and see walls of readable "I love you" sentences in many scripts, sharp and not mirrored.
- [ ] Zooming slows down near text and speeds up in open space; I never skip past a sentence.
- [ ] No flickering or z-fighting between petal layers at extreme close range; no clipping.
- [ ] The flowers don't sway while zoomed; the camera up stays world-up (no rolling).
- [ ] Zooming all the way out, or Esc, returns smoothly to the exact tour spot, and the wheel scrolls the tour again.
- [ ] Opening, 4 s hold, click-to-continue and the tour are unchanged.
- [ ] No TypeScript or console errors; every changed file is complete.

## 8. How to respond

1. A ≤ 8-line plan listing the files you will change or remove.
2. The complete changed files.
3. A short note of anything you could not do exactly as specified.
