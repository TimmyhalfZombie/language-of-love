# FIX REQUEST — the opening animation must autoplay; scrolling is only unlocked after it finishes and then drives a smooth camera tour

Right now the scroll position scrubs the opening animation (bud → growth → bloom). That is wrong: scrolling interferes with the opening, and on load nothing happens until the user scrolls. **Change the behaviour as follows. Modify the existing code; do not start over; do not change anything not mentioned here** (flower clump, shaders, atlas, mirror, particles and the zoom/inspect feature stay as they are, apart from the input changes in §4).

Every file you output must be complete (no "// ...unchanged"). If something here conflicts with the current code, say so in a short note at the end instead of guessing.

---

## 1. Opening: plays by itself, scroll is locked

- On load, as soon as fonts, atlas and flower data are ready, the 30 s master timeline **plays automatically**, exactly as in the original version (real time, not scroll-driven): bud → stem growth → leaves → staggered blooming → settle → camera reveal.
- Remove the ScrollTrigger that scrubbed the master timeline. The master timeline is a normal playing timeline again (`gsap.timeline({ onComplete })`), not paused and not linked to scroll.
- **Scroll is fully locked during the opening:**
  - `history.scrollRestoration = 'manual'` and `window.scrollTo(0, 0)` on load (a reload must never start halfway down the page).
  - `lenis.stop()` from the start, and `document.documentElement.style.overflow = 'hidden'` while the opening plays.
  - Ignore wheel, touch-move and keyboard scrolling keys (Space, PageDown, arrows, Home/End) during the opening: `preventDefault` on `wheel` and `touchmove` with `{ passive: false }` listeners on `window`. Remove those listeners when the opening ends.
  - The canvas stays `pointer-events: none` during the opening (no orbit, no zoom, no picking).
  - No scroll cue is visible during the opening.
- The closing quote (if built) fades in at t = 27 s of the opening, as originally specified.

## 2. When the opening finishes: unlock

In the master timeline's `onComplete`:
1. Remove the scroll-blocking listeners and restore `overflow`.
2. `lenis.start()`.
3. Enable the camera tour (§3) and drag-orbit.
4. Fade in the scroll cue (1 px × 28 px line with a travelling dot, bottom centre, `rgba(240,244,255,0.5)`) over 0.8 s. Fade it out after the first 3 % of tour progress; it never returns.
5. The camera must be in exactly the pose the opening ended in. That pose is the tour's progress 0 (no jump).

## 3. Scrolling after the opening = a smooth camera tour (the flowers never change)

The flowers stay fully bloomed, assembled and in place. Scrolling never touches the flower uniforms (`uGrow`, `uAssemble`, `uBudScale`, `uBloom`, `uLeaf`, `uLeafOpen` stay at their final values; `uSway` stays at 1 so the gentle sway continues in the tour). **Only the camera moves.**

- Page structure: `#stage` (fixed, full screen, holds the canvas) + `#track` with `height: 500vh` (replaces the old 700vh opening track).
- Build a separate **paused** GSAP timeline `tourTl` that tweens the same `cam` object the CameraController already reads (`radius, az, el, ty, follow`), and link it to scroll: `ScrollTrigger.create({ trigger: '#track', start: 'top top', end: 'bottom bottom', scrub: 1.2, animation: tourTl })`. Create the ScrollTrigger only in `onComplete`, then call `ScrollTrigger.refresh()`.
- Lenis settings stay as they are (duration 1.4, exponential ease-out, smoothWheel). That is the smooth feel.
- Tour keyframes. `az` is in continuous degrees (do NOT wrap to 0–360, so the camera keeps circling the same way). Each segment uses `ease: 'sine.inOut'` with equal durations:

| tour progress | radius | az | el | ty | follow | what the viewer sees |
|---|---|---|---|---|---|---|
| 0.00 | 22 | 228 | 5 | 1.6 | 0 | the opening's final pose: whole clump + reflection |
| 0.20 | 13 | 270 | 18 | 4.8 | 0 | swing in toward the open faces |
| 0.40 | 9 | 320 | 42 | 5.6 | 0 | look down into the golden discs |
| 0.60 | 11 | 380 | 3 | 2.0 | 0 | drop low, skimming the mirror: flowers and reflection together |
| 0.80 | 7 | 430 | 12 | 3.2 | 0 | close pass by the nodding bud and the leaf bed |
| 1.00 | 16 | 480 | 24 | 4.2 | 0 | wide hero view to finish |

- Scrolling back up plays the tour backwards to the progress-0 pose. It **never** rewinds the opening animation.
- Keep the scroll-velocity extras (dust rises slightly faster and stretches; zero at rest). Remove the flying-sentence velocity glow, because sentences no longer fly after the opening.
- Closing quote: visible at tour progress 0, fades out by progress 0.04, and fades back in when the user returns to the top.

### 3.1 Dragging during the tour
- Drag rotates the view as an **offset** on top of the tour: `azOffset` and `elOffset` (elevation clamped so the camera stays above the mirror, `el + elOffset ≥ 2`). No auto-rotate.
- When the user scrolls again, ease the offsets back to 0 over 0.8 s (`1 − exp(−5·dt)`) so the camera rejoins the tour path smoothly, with no jump.
- Implement this in CameraController: final az = `cam.az + azOffset`, final el = `cam.el + elOffset`. Use your own pointer handling rather than drei OrbitControls for this, so it can't fight the tour; keep OrbitControls only if the zoom/inspect feature needs it, and disabled otherwise.

## 4. Inputs once the opening is done (so the tour and the zoom feature don't conflict)

If the zoom/inspect feature is already built, change only its triggers like this:

| input | TOUR (default after the opening) | INSPECT (zoomed in) |
|---|---|---|
| wheel / two-finger trackpad scroll | scrolls the page → camera tour | zoom toward the point under the cursor |
| Ctrl/⌘ + wheel, trackpad pinch (browsers send it as ctrl+wheel; `preventDefault` it so the page doesn't browser-zoom) | enter INSPECT, zooming toward the point under the cursor | zoom |
| touch pinch | enter INSPECT around the pinch midpoint | zoom |
| double-click / double-tap on a flower | fly to that sentence (INSPECT) | fly to the new sentence |
| drag | rotate offset (§3.1) | pan across the surface |
| Esc / double-click on background / zoom fully out | — | glide back to the exact tour pose you left from (1.2 s), then `lenis.start()` |

- Entering INSPECT: `lenis.stop()` and remember the current tour progress and pose. Leaving INSPECT: glide back to that pose, then `lenis.start()`. The scroll position must not change while inspecting.
- If the zoom feature isn't built yet, ignore this section's INSPECT column.

## 5. Replay (R key) and dev helpers

- **R**: exit INSPECT if active, kill the tour ScrollTrigger, lock scroll again (§1), jump to the top instantly (`lenis.scrollTo(0, { immediate: true })`), reset the camera offsets, and restart the opening from 0 (re-create the master timeline as the existing `playId` remount already does). Unlock again on completion.
- Keep `?seek=18&pause` for the opening. Add `?skip`: jump straight to the end of the opening and unlock the tour immediately (for development).
- Remove `?autoplay` (the opening always autoplays now).
- `prefers-reduced-motion`: the opening still plays; the tour uses native scrolling (Lenis off) with `scrub: true` (no lag); no velocity effects.

## 6. Acceptance checklist

- [ ] Opening the site starts the bud → bloom animation by itself, with no scrolling needed.
- [ ] During the 30 s opening, wheel, trackpad, touch swipes and keyboard keys cannot scroll the page or move the camera, and the page stays at the very top (also after a reload).
- [ ] The moment the opening finishes, the scroll cue appears and scrolling works, with no camera jump.
- [ ] Scrolling down smoothly moves the camera around the clump (faces → top view → low pass over the mirror → close pass → wide hero). Scrolling up reverses it. The flowers never un-bloom or rewind.
- [ ] Dragging rotates the view, and the next scroll eases the camera back onto the path.
- [ ] Ctrl/⌘ + wheel, pinch or double-click zooms into the text; Esc returns to the exact tour spot; the scroll position is unchanged.
- [ ] R replays the opening with scrolling locked again. `?skip` works.
- [ ] No TypeScript or console errors; every changed file is complete.

## 7. How to respond

1. A ≤ 8-line plan listing the files you will change.
2. The complete changed files.
3. A short note of anything you could not do exactly as specified.
