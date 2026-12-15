# CHANGE REQUEST — (1) bring back the ORIGINAL wheel zoom into the text, with a limit where the "I love you" sentences are clearly readable; (2) make the leaves slightly bigger. Nothing else may change.

The sharpness is now perfect and I love the animation. Do not touch either of them.

**Problem 1, zoom:** the mouse wheel currently moves the camera on a path around the flowers (the scroll tour), and the fly-through zoom is hidden behind Ctrl + wheel. That is not what I want. I want the **original zoom**: the plain mouse wheel zooms the camera toward the point under the cursor, smoothly, like OrbitControls, down to a **closest-distance limit**. At that limit the camera is right up against the flower, and the screen is filled with clearly readable "I love you" sentences in many different languages and scripts around the point I zoomed to. No fly-through, no going inside stems, no camera path.

**Problem 2, leaves:** the leaves are still the same size. Make them slightly bigger (≈ 20 %).

Do not guess. Follow the steps in order. If any step would require something Step 0 forbids, **stop, don't change it, and explain why** in your final note.

---

## Step 0 — Protection rules

**Must stay byte-for-byte unchanged** (do not output these files):
- the growth schedule and timeline (all timings, `uT`, `uSway` tween, `uDust`, `S[]`, `tip()`, `bud()`, every `appearStart/openStart`)
- the opening camera keyframes (0–30 s) and the end pose
- the 4 s hold and click-to-continue flow, the quote and the hint
- everything from the sharpness fix: the atlas (resolution, filters, aspect values), the word fragment shaders, post-processing (Bloom, Vignette, no DOF), `dpr`
- flower geometry and placement (clump table, stems, bracts, rays, discs, `layLine`, `pushWord`, `Picker`, seed, palettes), particles, mirror floor, fog, lights, background

**Allowed to change:** the zoom and camera-tour code, the scroll/Lenis code, the input handlers after click-to-continue, a small hint/tour UI (Step 3), and the leaf post-scale (Step 4).

Determinism check: log `count` and a checksum (sum of all pose-1 instance positions, 4 decimals) of the flower data before and after. The count and the checksum of all non-leaf sentences must be identical. Report both.

---

## Step 1 — Audit (report before changing anything)

Table with **file + line**:
1. Every handler that reacts to `wheel`, `pointer*`, `touch*`, `gesture*`, `keydown` after click-to-continue
2. The scroll tour: `#track`, Lenis, ScrollTrigger, `tourTl`, the scroll cue
3. The fly-through zoom: push-through, look-around, `ZOOM` mode state, Ctrl + wheel detection, near/far switching, `uZoom`
4. `OrbitControls` usage (props)
5. The GPU pick function (`pick(x, y)`) and what it returns
6. The leaf parameters and where leaf sentences are created
7. Whether the leaf-scaling step from the previous request exists (it apparently didn't take effect; find out why and report it)

---

## Step 2 — The original zoom (after click-to-continue)

### 2.1 Remove
- The scroll-driven camera tour: `#track`, ScrollTrigger tour, Lenis, the scroll cue, page scrolling (`html, body { overflow: hidden; height: 100% }` again).
- The fly-through zoom: push-through, look-around (right-drag/Shift-drag), the `ZOOM` mode switching, Ctrl + wheel detection, the dynamic near/far switching code.
- Keep `logarithmicDepthBuffer` and its shader chunks (harmless, and they prevent flicker up close).

### 2.2 Controls: drei `OrbitControls`, like the original version
After click-to-continue, one `OrbitControls` owns the camera:
```tsx
<OrbitControls
  ref={controls}
  enableDamping dampingFactor={0.06}
  enableZoom zoomSpeed={0.9}
  enablePan={false}
  rotateSpeed={0.6}
  minDistance={MIN_DIST} maxDistance={30}
  maxPolarAngle={Math.PI / 2 - 0.04}   // never below the mirror
  autoRotate={!zoomedIn} autoRotateSpeed={0.35}
/>
```
- Its starting target and position = the exact end pose of the opening (no jump when it takes over).
- Up vector is always world +Y; the camera never rolls.
- Before click-to-continue, controls stay disabled (unchanged flow).

### 2.3 Zoom toward the text under the cursor
Plain OrbitControls zooms toward its target, not toward what you point at. Add this, so you can zoom into ANY spot of ANY flower:
- Listen to `wheel` on the canvas (capture phase, before OrbitControls). On each wheel-in event (`deltaY < 0`), call `pick(x, y)`.
- If it hits a sentence: move `controls.target` toward `hit.point` by the same fraction the zoom step moves the camera (`f = 1 − 1 / zoomScale`; for one wheel notch, `zoomScale = 0.95 ^ -zoomSpeed`), and move `camera.position` by the same offset. Then let OrbitControls apply its normal dolly. Result: the point under the cursor stays under the cursor while you zoom in (true zoom-to-cursor), and the target ends up ON the flower surface.
- Smooth: ease the target move with the damping (lerp 0.25 per frame toward the desired target), so there are no jumps.
- If nothing is hit (empty background), zoom normally toward the current target.
- Wheel-out (`deltaY > 0`): normal OrbitControls dolly out; ease the target back toward the clump centre `(0, 4.2, 0)` as the distance grows past 8 (lerp by `smoothstep(8, 20, distance)`), so zooming out recentres the clump.

### 2.4 The limit: readable "I love you" sentences all around
- `MIN_DIST` is the closest the camera may get to the target (the surface point). Set it so that at the limit a typical petal sentence is about **40 px tall** on screen:
  `MIN_DIST = clamp( hTypical * viewportHeightPx / (2 * tan(fov/2) * 40), 0.25, 1.2 )`, where `hTypical` = the median world height of all RAY sentences (compute it once from the flower data). Recompute on resize. Log the value.
- At the limit the view (about `2·MIN_DIST·tan(19°)` world units tall) shows a whole patch of petal surface: many neighbouring sentences in different languages and scripts, all readable. That is the intended "I love you all around" moment.
- `camera.near = 0.01` (fixed) so nothing clips at the limit; `far = 250`.
- The camera must never pass through the surface: if the picked surface point is closer than `MIN_DIST`, the dolly simply stops (OrbitControls `minDistance` does this, since the target is on the surface).

### 2.5 The flower holds still when you are close
- When `distance(camera, target) < 3`: tween `uSway` → 0 over 0.4 s and stop `autoRotate` (`zoomedIn = true`). Back to `uSway` 1 and autoRotate on when the distance is > 4. This writes only the `uSway` value; the timeline file is not touched.
- Dust motes within 1.2 units of the camera fade out (keep the existing behaviour).

### 2.6 Language caption (keep the existing pill)
Show the existing "Language · phrase" caption for the sentence at the screen centre when distance < 3, updated at most every 250 ms. Hide it otherwise.

### 2.7 Touch
- Pinch = zoom with the same zoom-to-point logic (point = pinch midpoint).
- One finger = orbit.
- Same `MIN_DIST` limit.

---

## Step 3 — Minimal UI after click-to-continue

- Replace the scroll cue with a one-time hint, bottom centre, same style as the "click to continue" hint: **"scroll to zoom · drag to rotate"** (touch: **"pinch to zoom · drag to rotate"**). It fades in 0.6 s after click-to-continue and fades out after the first wheel/pinch/drag, or after 5 s.
- Esc or double-click on the background: smoothly (1.2 s) return to the opening's end pose, target `(0, 4.2, 0)`.
- R: unchanged (replays from the opening).

---

## Step 4 — Leaves slightly bigger (≈ 20 %), without disturbing anything else

First report why the previous leaf change did not take effect (Step 1, item 7). Then implement it like this.

**Do NOT change the leaf L/W parameters and re-lay the sentences.** That would draw a different number of phrases from the shared `Picker` and reshuffle the languages on every flower. Instead, **scale the finished leaf sentences in place**, right after the leaves are laid out and before `pack()`:

```ts
const LEAF_BED_SCALE = 1.2    // the shared bed of broad leaves at the base
const STEM_LEAF_SCALE = 1.15  // the small leaves on the stems
// for every sentence w with comp === COMP.LEAF, with leaf = its leaf and s = that leaf's scale:
for (const pose of w.pose) {                                 // pose 0 (rolled) and pose 1 (open)
  pose.P.sub(leaf.base).multiplyScalar(s).add(leaf.base)     // scale about the leaf's attachment point
  pose.len *= s; pose.cx *= s; pose.cy *= s
}
w.h *= s
w.hinge.sub(leaf.base).multiplyScalar(s).add(leaf.base)
// T and N (directions) unchanged
```
- `leaf.base` = the exact attachment point (the stem point for stem leaves, the leaf's own base for the bed). Store it on each leaf when it is created.
- **Floor check:** after scaling, the lowest point of every leaf in BOTH poses stays ≥ 0.03 above the mirror. If not, reduce that leaf's scale to the largest value that keeps it ≥ 0.03, and log it.
- Make sure this runs on the data that actually gets packed and rendered (this is probably why it didn't work before). Verify by logging the bounding-box size of the leaf bed before and after (it should grow ≈ 20 %).
- The leaf schedule is untouched (it uses the position along the leaf, `u`, which doesn't change), so the leaves grow with exactly the same timing, only bigger.

---

## Step 5 — Verify and report

- [ ] After click-to-continue, the plain mouse wheel zooms toward exactly where the cursor points, smoothly, on any flower part (petal, disc, bud, leaf, stem).
- [ ] Zooming stops at the limit; there the screen shows many clearly readable "I love you" sentences in different languages and scripts around the point. The camera never passes through the flower.
- [ ] The flower holds still when zoomed in; the caption shows the centred sentence's language.
- [ ] Drag rotates; zooming out recentres the clump; Esc / double-click on the background returns to the overview.
- [ ] No camera path or page scrolling remains; nothing moves on the wheel except the zoom.
- [ ] The leaves are visibly ~20 % bigger (stem leaves ~15 %), attached at the same points, never below the mirror. Bounding-box log shown.
- [ ] Determinism: count identical; non-leaf checksum identical.
- [ ] The opening animation, hold, click-to-continue and sharpness are exactly as before.
- [ ] No TypeScript or console errors.

## How to respond

1. The Step 1 audit table, the "before" determinism numbers, and why the leaf change didn't apply.
2. ONLY the changed files, each complete (no "// ...unchanged"). List them by name first; explain any file outside the allowed list before touching it.
3. The "after" numbers, the `MIN_DIST` value, the leaf bounding-box sizes, and anything you could not do exactly as specified.
