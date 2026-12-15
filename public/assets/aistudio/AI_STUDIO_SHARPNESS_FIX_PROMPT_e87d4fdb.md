# FIX REQUEST — the flowers look blurry. Make every sentence sharp again (like the original version), keep zooming into the letters, change NOTHING else

The petals and discs look soft, fuzzy and smeared, at normal distance and when zoomed. I want the text as crisp as the original version, and I still want to be able to zoom right into the letters.

**Do not change:** the growth animation and its timing, the flowers' shapes, colours and layout, the camera path, the scroll tour, the zoom controls, or any UI. **Only fix sharpness.** Do not guess: follow the steps below in order.

---

## Step 1 — Audit first (report before changing anything)

Search the whole codebase and list, as a table with **file + line + current value**, every one of these that exists:

1. `DepthOfField` (or any bokeh/DOF/tilt-shift effect), in any mode
2. `Bloom` settings (`intensity`, `luminanceThreshold`, `luminanceSmoothing`, `radius`, `mipmapBlur`)
3. Any other post effect (`SMAA`, `FXAA`, `Noise`, `ChromaticAberration`, `Vignette`, custom passes) and the `EffectComposer` props (`multisampling`, `resolutionScale`, `frameBufferType`)
4. `Canvas` `dpr`, and any `AdaptiveDpr`, `PerformanceMonitor`, `setDpr`, `setPixelRatio` or `regress` usage (these lower the resolution and make everything blurry)
5. The text atlas constants: `FONT_PX`, `CELL`, `PAD`, `ATLAS_W`, atlas height, `generateMipmaps`, `minFilter`, `magFilter`, `anisotropy`
6. In the word fragment shader(s): any `texture2D(..., bias)` / `textureLod` with a bias or LOD > 0 in the SOLID pass; the "far-LOD thickening" code; the "dark contrast halo" (sampling neighbouring texels); any blur/dilation; the alpha threshold and smoothstep width
7. The GLOW pass: when it draws, its mip bias, its intensity, and whether it is still drawing after a sentence has settled (fresh-ink / flight trail)
8. Fog density and any haze/ground-glow plane in front of the flowers
9. `alphaToCoverage`, `transparent`, `depthWrite` on the solid material

Then apply Step 2 and show, in the same table, the new value for each row.

## Step 2 — Fixes (apply exactly)

**A. Remove the blur sources**
- **Delete `DepthOfField` completely** (all modes, all imports). It is the main cause of the soft look.
- **Delete the "dark contrast halo"** from the solid shader (sampling neighbouring atlas texels smears every glyph).
- **Delete the far-LOD thickening** that was added later and restore the original one-line rule exactly (see C).
- Remove any `AdaptiveDpr` / `PerformanceMonitor` / dpr regression. The `Canvas` must use `dpr={[1, 2]}` and keep it.
- `EffectComposer`: `multisampling={4}`, no `resolutionScale` below 1, no SMAA/FXAA/noise/chromatic aberration. Keep only `Bloom` and `Vignette`.
- `Bloom`: `mipmapBlur`, `luminanceThreshold 0.95`, `luminanceSmoothing 0.15`, `intensity 0.22`, `radius 0.55`, the same in every mode (remove the zoom-mode bloom tweening). Petal colours are capped at 0.9, so the text itself must NOT bloom; only the brightest highlights may.
- GLOW pass: draw ONLY while a sentence is appearing (`vFresh > 0.01`), discard otherwise; mip bias 1.0 (not 2.5), intensity × 0.2. When the animation has finished, the glow pass must output nothing at all.
- Haze: remove any haze plane or ground-glow sprite that is rendered in front of the flowers (keep the dark background and fog). Fog density 0.024, ×0.3 in zoom mode as now.

**B. Higher-resolution atlas (this is what keeps letters sharp when zoomed in)**
- `FONT_PX 168`, `CELL 256`, `PAD 32` (2× the original), `ATLAS_W = Math.min(8192, renderer.capabilities.maxTextureSize)`.
- If the shelf-packed height would exceed `maxTextureSize`, retry at 1.5× (`FONT_PX 126, CELL 192, PAD 24`), then 1× (`84, 128, 16`). Log which scale was used.
- Texture: `generateMipmaps = true`, `minFilter = LinearMipmapLinearFilter`, `magFilter = LinearFilter`, `anisotropy = renderer.capabilities.getMaxAnisotropy()`, `colorSpace` unchanged.
- Sentence sizes in world units must NOT change (aspect = width / CELL stays the same ratio), so the layout and the animation are identical.

**C. Solid fragment shader: restore the original sharp version** (keep the newer per-sentence colour and the appear/fresh logic, but the glyph coverage code must be exactly this):
```glsl
vec2 uv = atlasUv();
float a = texture2D(uMap, uv).a;                       // no bias, no neighbour sampling
vec2 dx = dFdx(uv * uAtlasSize), dy = dFdy(uv * uAtlasSize);
float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
a *= 1.0 + lod * 0.28;                                  // original far-distance rule: only thickens when minified
float th = mix(1.0, 0.42, vVis);
float cov = smoothstep(th - 0.14, th + 0.14, a);
if (cov < 0.01) discard;
gl_FragColor = vec4(col, cov);
```
Keep `alphaToCoverage: true` and `side: DoubleSide` on the solid material, and `transparent: false`.

**D. Zoom stays the same.** The fly-through zoom, its controls, near/far planes and logarithmic depth stay exactly as they are. When zoomed in, the letters are magnified from the 2× atlas with `LinearFilter`, which gives sharp edges.

## Step 3 — Verify and report

- [ ] Final reveal pose: petal and disc sentences have crisp edges; no soft focus anywhere in the frame, foreground or background flowers.
- [ ] Zooming right into a petal: individual letters are clearly readable with clean edges (Latin, Devanagari, Thai, Arabic, Japanese).
- [ ] No shimmering or sparkling of distant text while the camera moves.
- [ ] Console: the atlas size and scale used, and `renderer.getPixelRatio()` (should be `min(devicePixelRatio, 2)`).
- [ ] The animation, camera path, scroll tour and zoom behave exactly as before.
- [ ] No TypeScript or console errors; every changed file is complete (no "// ...unchanged").

## How to respond

1. The Step 1 audit table (file, line, old value).
2. The complete changed files.
3. The table again with the new values, plus anything you could not do exactly as specified.
