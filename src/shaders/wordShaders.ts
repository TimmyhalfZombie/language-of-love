// Every sentence is one instanced quad. Driven by one shared clock uT (0..30 s), it flies in
// from the dark along a curved path (facing the camera), then settles onto its stem, leaf,
// bract, petal or disc guide and merges into the flower, landing exactly at the time its
// precomputed schedule iTime says. Per-flower uTip[9] / uBud[9] keep every head locked to its
// growing stem tip.
// Passes:
//   SOLID — the sentences themselves (sharp alpha-to-coverage glyphs)
//   GLOW  — a faint additive fresh-ink shimmer while sentences emerge
//   PICK  — on-demand 1x1 GPU pick pass encoding world position and instance ID

const vertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>

  attribute vec3 iPos0, iPos1, iTan0, iTan1, iNrm0, iNrm1, iHinge;
  attribute vec4 iUV, iShape, iTime, iColor, iMeta, iFlower;

  uniform float uT, uTime, uSway, uZoom;
  uniform float uTip[9];
  uniform float uBud[9];
  uniform vec3 uStemP[36];
  uniform vec3 uHeadBase[9];
  uniform vec3 uHeadAxis[9];

  // Loading-screen hand-off: up to 32 sentences start exactly where a floating loading word
  // was on screen (same text, size and colour) and fly from there into the flower.
  uniform int uSeedCount;
  uniform int uSeedInst[32];   // instance id of each seed sentence
  uniform vec4 uSeedA[32];     // screen x, y (NDC), quad height (NDC), opacity
  uniform vec3 uSeedC[32];     // the word's colour (linear)

  // ---- click interactions (set by CameraController)
  // 1. "loves me, loves me not": each click plucks one petal. One texel per petal (40 x 9):
  //    r = uTime it was plucked (-100: on the flower), g = +1 warm / -1 cool, b = regrow start
  uniform sampler2D uPetalTex;
  // 3. translation wave: sentences flip into one language as a ring passes them
  uniform float uWaveStart;
  uniform vec3 uWaveOrigin;
  uniform vec4 uWaveUV;         // atlas rect of the wave's language
  uniform float uWaveAspect;    // its width / height
  // 4. seeds: a disc's florets drift off as pollen and build a tiny daisy on the ground
  uniform int uSproutSlot;      // -1 in the main pass; k in sprout pass k
  uniform vec4 uSproutA[12];     // start time, wither time, yaw, flower (-1: unused)
  uniform vec3 uSproutPos[12];  // clump centre on the floor (x, z); y = which ring (0 inner, 1, 2, ... further out)

  varying vec2 vUv;
  varying vec4 vRect;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying vec4 vState; // x: vVis, y: vFresh, z: vIsRay (-1: plucked, not pickable), w: 1-based instance ID

  vec3 bez(float t, vec3 B0, vec3 B1, vec3 B2, vec3 B3) {
    float s = 1.0 - t;
    return s*s*s*B0 + 3.0*s*s*t*B1 + 3.0*s*t*t*B2 + t*t*t*B3;
  }
  float hsh(float s, float k) { return fract(sin(s * 127.1 + k * 311.7) * 43758.5453); }
  vec3 rotAxis(vec3 v, vec3 k, float a) {   // Rodrigues: rotate v about unit axis k
    float c = cos(a), s = sin(a);
    return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
  }
  mat3 rotZX(float az, float ax) {
    float cz = cos(az), sz = sin(az), cx = cos(ax), sx = sin(ax);
    return mat3(cz, sz, 0., -sz, cz, 0., 0., 0., 1.) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
  }

  void main() {
    float comp = iMeta.x;
    float seed = iColor.w;

    // sprout pass: its own geometry holds only that flower's disc florets (see TypographyDaisy)
    if (uSproutSlot >= 0) {
      vec4 sk = uSproutA[uSproutSlot];
      bool keep = sk.w >= 0.0 && abs(iFlower.x - sk.w) < 0.5;
      if (!keep) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    }
    vUv = uv;
    vRect = iUV;
    vec2 p = position.xy;
    float len = iShape.x, h = iShape.y;

    // ---- single master clock uT + precomputed per-sentence schedule iTime
    float uo = iTime.w > 0.0
      ? smoothstep(iTime.z, iTime.z + iTime.w, uT) * iFlower.z
      : 1.0;

    bool isLeaf = iFlower.x < -0.5;
    int f = clamp(int(iFlower.x + 0.5), 0, 8);
    float tipT = uTip[f];
    float budScale = uBud[f];

    vec3 B0 = uStemP[f * 4];
    vec3 B1 = uStemP[f * 4 + 1];
    vec3 B2 = uStemP[f * 4 + 2];
    vec3 B3 = uStemP[f * 4 + 3];
    vec3 headCentre = bez(tipT, B0, B1, B2, B3);

    // ---- unfold: rotate about the petal/leaf hinge, preserving distance
    vec3 d0 = iPos0 - iHinge, d1 = iPos1 - iHinge;
    vec3 target = iHinge + normalize(mix(d0, d1, uo) + 1e-6) * mix(length(d0), length(d1), uo);
    vec3 T = normalize(mix(iTan0, iTan1, uo));
    vec3 N = normalize(mix(iNrm0, iNrm1, uo));
    N = normalize(N - dot(N, T) * T);

    // ---- each head sits strictly on its own stem tip; scale starts at 0 until tip finishes
    float scale = 1.0;
    vec3 hingeW = iHinge;   // the petal's hinge, carried through the same transforms
    if (comp > 1.5) {
      target = headCentre + budScale * (target - uHeadBase[f]);
      hingeW = headCentre + budScale * (iHinge - uHeadBase[f]);
      scale = budScale;
    }

    // ---- gentle breathing sway about each flower's own stem base
    vec3 pivot = isLeaf ? vec3(0.0) : B0;
    float hAmp = isLeaf ? 1.0 : (0.7 + 0.05 * B3.y);
    float sw = iMeta.z * uSway * hAmp;
    mat3 R = rotZX(
      sw * 0.028 * sin(uTime * 0.5 + iFlower.w),
      sw * 0.02 * sin(uTime * 0.37 + 1.3 + iFlower.w * 1.7)
    );
    target = pivot + R * (target - pivot);
    hingeW = pivot + R * (hingeW - pivot);
    headCentre = pivot + R * (headCentre - pivot);
    T = R * T;
    N = R * N;

    // deterministic per-sentence hashes (flight start offset, scatter direction)
    float h1 = fract(sin(seed * 91.17 + 3.1) * 43758.5453);
    float h2 = fract(sin(seed * 47.53 + 7.7) * 24634.6345);
    float h3 = fract(sin(seed * 13.91 + 1.9) * 35791.2468);

    // ---- wind: one smooth gust field rolls across the clump. Everything (stems, stem leaves,
    // heads) samples the same field at its own position, so attached parts move together.
    // Bend grows with height^2, heads nod into the wind, petals breathe, leaves flutter.
    // uSway is 0 while zoomed in, so text being read never moves.
    bool isHead = comp > 1.5 && !isLeaf;
    vec3 windDir = vec3(0.82, 0.0, 0.57);
    vec3 windSide = vec3(-0.57, 0.0, 0.82);
    vec3 wq = isHead ? headCentre : target;
    float hgt = clamp(wq.y / 6.5, 0.0, 1.3);
    float ph = uTime * 0.85 - dot(wq.xz, windDir.xz) * 0.45;
    float gust = 0.55 + 0.45 * sin(uTime * 0.23) * sin(uTime * 0.131 + 1.7);
    float wave = 0.35 + 0.65 * sin(ph) + 0.22 * sin(ph * 2.3 + 1.1);
    vec3 windOff = (windDir * wave + windSide * 0.3 * sin(ph * 0.7 + 2.0)) * (0.16 * gust * hgt * hgt * uSway);
    windOff.y = -0.5 * dot(windOff, windOff) / max(wq.y, 0.5);
    if (isHead) {
      vec3 nodAxis = vec3(windDir.z, 0.0, -windDir.x);
      float nod = -wave * gust * 0.07 * uSway;
      target = headCentre + rotAxis(target - headCentre, nodAxis, nod);
      hingeW = headCentre + rotAxis(hingeW - headCentre, nodAxis, nod);
      T = rotAxis(T, nodAxis, nod);
      N = rotAxis(N, nodAxis, nod);
      if (comp > 2.5 && comp < 3.5) {   // ray petals breathe
        target = headCentre + (target - headCentre) * (1.0 + 0.025 * uSway * sin(uTime * 0.9 + iFlower.w * 2.0));
      }
      headCentre += windOff;
    } else if (isLeaf) {
      float lr = length(target - iHinge);
      target += N * lr * 0.06 * uSway * (0.4 + 0.6 * gust) * sin(uTime * 2.3 + seed * 7.0 + target.y * 1.3);
    }
    target += windOff;
    hingeW += windOff;

    // ---- 1. loves me, loves me not: the petal you click comes off and tumbles away on the
    // wind, glowing warm ("loves me") or cool ("loves me not"); the last one plucked from a
    // daisy is always "loves me". Bare (or long-untouched) daisies grow their petals back.
    float pluckVis = 1.0, pluckGlow = 0.0, pluckTint = 0.0;
    bool plucked = false;   // off the flower (falling or growing back): clicks pass through it
    // iMeta.y = petal number + 1 (flower * 40 + petal), 0 for anything that is not a ray petal
    if (uSproutSlot < 0 && iMeta.y > 0.5) {
      int pk = int(iMeta.y - 0.5);
      vec4 ps = texelFetch(uPetalTex, ivec2(pk % 40, pk / 40), 0);
      float t = uTime - ps.r;
      plucked = ps.r > -50.0 && t >= 0.0;   // from the very instant it is clicked
      if (ps.r > -50.0 && t > 0.0) {
        float g = smoothstep(ps.b, ps.b + 1.3, uTime);
        if (g > 0.0) {
          target = hingeW + (target - hingeW) * g;              // grows back from its hinge
          pluckVis = g;
          pluckGlow = 0.35 * (1.0 - g);
        } else {
          float pr = fract(sin(float(pk) * 12.9898 + 4.1) * 43758.5453);
          vec3 radial = normalize(hingeW - headCentre + vec3(1e-4));
          float pull = smoothstep(0.0, 0.3, t);
          vec3 off = radial * (0.12 * pull + 0.35 * t) * max(budScale, 0.3)
                   + windDir * 0.55 * t + windSide * 0.18 * sin(t * 3.1 + pr * 6.28)
                   + vec3(0.0, 0.12 * t - 0.32 * t * t, 0.0);
          vec3 tAx = normalize(vec3(pr - 0.5, 0.6, fract(pr * 7.0) - 0.5));
          float tumble = t * (1.4 + pr * 1.8) * pull;
          target = hingeW + rotAxis(target - hingeW, tAx, tumble) + off;
          T = rotAxis(T, tAx, tumble);
          N = rotAxis(N, tAx, tumble);
          pluckVis = 1.0 - smoothstep(1.7, 2.7, t);              // gone after 2.7 s (FALL_DUR)
          pluckGlow = 0.75 * (1.0 - smoothstep(0.0, 1.5, t));
          pluckTint = ps.g;
        }
      }
    }

    // ---- 3. translation wave: a ring spreads from the click; each sentence it reaches flips
    // like a card into the wave's language, holds, and flips back
    float waveSy = 1.0, waveGlow = 0.0;
    bool waveSwap = false;
    float wt = uTime - uWaveStart;
    if (uSproutSlot < 0 && wt >= 0.0 && wt < 10.0) {
      float w = wt - distance(target, uWaveOrigin) / 2.6;
      float hold = 1.9;
      waveGlow = 0.85 * exp(-pow(w / 0.22, 2.0));                 // the bright crest
      if (w > 0.0 && w < hold + 0.4) {
        waveSy = w < 0.4 ? abs(cos(3.14159 * w / 0.4))
               : (w > hold ? abs(cos(3.14159 * (w - hold) / 0.4)) : 1.0);
        waveSwap = w > 0.2 && w < hold + 0.2;
        if (waveSwap) waveGlow = max(waveGlow, 0.18);
      }
    }
    if (waveSwap) {
      vRect = uWaveUV;
      float newLen = h * uWaveAspect;
      float fit = min(1.0, len * 1.35 / max(newLen, 1e-6));     // never much longer than its slot
      len = newLen * fit;
      h *= fit;
    }
    h *= waveSy;

    vec3 B = cross(N, T);

    // ---- the journey (as in the original rose): each sentence flies in from the nearby dark
    // along a curved path, facing the camera, then settles onto its guide surface and merges
    // into the flower. It LANDS exactly when the growth schedule says it is fully in place
    // (iTime.x + iTime.y), so the build order (stems -> buds -> petals -> discs) is unchanged.
    float fd = comp < 0.5 ? 1.1 : comp < 1.5 ? 1.4 : comp < 2.5 ? 1.3 : comp < 3.5 ? 1.5 : 1.3;
    float land = iTime.x + iTime.y;
    // no flight starts before the opening does (nothing is already mid-air at uT = 0)
    float fstart = max(land - fd, 0.0);
    float local = clamp((uT - fstart) / max(land - fstart, 0.3), 0.0, 1.0);
    float e = 1.0 - pow(1.0 - local, 3.0);

    int seedIdx = -1;
    for (int k = 0; k < 32; k++) {
      if (k >= uSeedCount || uSproutSlot >= 0) break;   // sprout geometry has its own instance ids
      if (uSeedInst[k] == gl_InstanceID) { seedIdx = k; break; }
    }

    // deterministic per-sentence start offset (replaces the original's random iFrom)
    float ang = h1 * 6.2831853;
    float elev = (h2 - 0.35) * 1.1;   // mostly from the sides, slightly above
    float rad = comp < 0.5 ? 0.9 + h3 * 1.1 : comp < 1.5 ? 1.1 + h3 * 1.5 : 1.2 + h3 * 1.6;
    vec3 fromOff = vec3(cos(ang) * cos(elev), sin(elev), sin(ang) * cos(elev)) * rad;

    vec3 O = target + fromOff;
    if (O.y < 0.2) O.y = 0.2 + fract(seed * 13.0);
    vec3 swirl = vec3(sin(seed * 81.0), 0.4 + cos(seed * 37.0) * 0.5, cos(seed * 53.0)) * 0.45;
    vec3 C = mix(O, target, 0.45) + swirl + cross(normalize(target - O + 1e-5), vec3(0.0, 1.0, 0.0)) * 0.55;
    vec3 pos = (1.0 - e) * (1.0 - e) * O + 2.0 * (1.0 - e) * e * C + e * e * target;

    len *= scale;
    h *= scale;
    vec3 surf = T * (p.x * len) + B * (p.y * h)
              + N * (iShape.z * scale * 4.0 * p.x * p.x + iShape.w * scale * 4.0 * p.y * p.y);
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float settle = smoothstep(0.55, 1.0, local);           // billboard -> lies onto the surface
    vec3 bill = (camRight * p.x * len + camUp * p.y * h) * mix(0.35, 1.0, e);
    vec3 wp = pos + mix(bill, surf, settle);

    float vis = smoothstep(0.02, 0.45, local);
    if (comp > 1.5 && budScale < 1e-4) vis = 0.0;
    float a = settle;
    // glow while travelling, gone once merged (the glow pass and the solid boost read this)
    float fresh = local > 0.0 ? 1.0 - settle : 0.0;
    vis *= pluckVis;
    fresh = max(fresh, max(pluckGlow, waveGlow));

    // seeds: the disc glows as its pollen lifts off
    if (uSproutSlot < 0 && comp > 1.5 && comp < 2.5 && !isLeaf) {
      for (int k = 0; k < 12; k++) {
        vec4 sk = uSproutA[k];
        if (abs(sk.w - float(f)) < 0.5) {
          float dt0 = uTime - sk.x;
          fresh = max(fresh, 0.7 * smoothstep(0.0, 0.15, dt0) * (1.0 - smoothstep(0.3, 1.6, dt0)));
        }
      }
    }

    // ---- seed sentence: begins as the loading-screen word, glued to the screen, then
    // peels away slowly (ease-in-out) and flies into its place on the flower
    float seedMix = 0.0;
    if (seedIdx >= 0) {
      vec4 sa = uSeedA[seedIdx];
      float sl = clamp(uT / max(land, 0.5), 0.0, 1.0);
      float se = sl * sl * (3.0 - 2.0 * sl);
      vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
      float D = 3.0;
      float P00 = projectionMatrix[0][0];
      float P11 = projectionMatrix[1][1];
      // the exact world point under the word's screen position, D units in front of the camera
      vec3 Os = cameraPosition + fwd * D + camRight * (sa.x * D / P00) + camUp * (sa.y * D / P11);
      vec3 Cs = mix(Os, target, 0.5) + swirl * 0.6;
      vec3 ps = (1.0 - se) * (1.0 - se) * Os + 2.0 * (1.0 - se) * se * Cs + se * se * target;
      float hB = sa.z * D / P11;                 // same on-screen height as the word
      float ratio = len / max(h, 1e-6);
      float settleS = smoothstep(0.6, 1.0, sl);
      vec3 billS = camRight * p.x * mix(hB * ratio, len, se) + camUp * p.y * mix(hB, h, se);
      wp = ps + mix(billS, surf, settleS);
      vis = 1.0;
      a = settleS;
      fresh = (1.0 - settleS) * smoothstep(0.05, 0.5, se);
      seedMix = 1.0 - smoothstep(0.0, 0.75, se); // 1 = still looks like the loading word
    }
    // ---- 4. seeds: pollen floats down from the clicked disc, drifting out on a breeze, and a
    // third of a ring of baby daisies grows around the base of the clump (three clicks close
    // the ring): ~64 babies in 16 overlapping groups, very different sizes, some still buds; in each,
    // the stem pushes out of the soil, two leaves unfurl, a bud appears on top and opens.
    // Each sprout pass has its own geometry: the flower's disc florets copied many times
    // (iMeta.y = copy index), so every little flower is solid.
    vec3 sproutCol = vec3(-1.0);
    if (uSproutSlot >= 0) {
      vec4 sk = uSproutA[uSproutSlot];          // start, wither time, arc centre angle, flower
      vec3 sp3 = uSproutPos[uSproutSlot];
      vec3 centre = vec3(sp3.x, 0.0, sp3.z);    // the clump's centre on the ground
      float ring = sp3.y;                       // each new ring grows a little further out
      float st = uTime - sk.x;
      float s2 = fract(seed + iMeta.y * 0.6180339);      // every copy gets its own randoms
      float q0 = hsh(s2, 1.0), q1 = hsh(s2, 2.0), q2 = hsh(s2, 3.0), q3 = hsh(s2, 4.0);
      float q4 = hsh(s2, 5.0), q5 = hsh(s2, 6.0), q6 = hsh(s2, 7.0);
      vec3 up = vec3(0.0, 1.0, 0.0);

      // which baby, which group, and where along this third of the ring
      float nB = 64.0, nG = 16.0;
      float kb = floor(q6 * nB);
      float grp = floor(kb * nG / nB);
      float gs = sk.x * 0.37 + grp * 2.17;
      float bs = sk.x * 0.53 + kb * 1.37;
      float ua = clamp((grp + 0.5 + (hsh(gs, 1.0) - 0.5) * 0.5) / nG, 0.0, 1.0);
      float ang = sk.z + (ua - 0.5) * 2.0944;
      float ringR = 3.05 + ring * 1.0 + 0.8 * hsh(gs, 2.0);
      vec3 gC = centre + vec3(cos(ang), 0.0, sin(ang)) * ringR;
      float ba = hsh(bs, 1.0) * 6.2831853, br = sqrt(hsh(bs, 2.0)) * (0.42 + 0.25 * hsh(gs, 3.0));   // groups overlap into one band
      vec3 base = gC + vec3(cos(ba) * br, 0.0, sin(ba) * br);
      float sz = 0.6 + 0.85 * pow(hsh(bs, 3.0), 1.3);    // small ones and big ones
      // older rings stretch a little each time pollen lands in a newer ring (about 3% per
      // click, eased in as the new babies come up), so the first ring always stands tallest
      float taller = 0.0;
      for (int j = 0; j < 12; j++) {
        vec4 sj = uSproutA[j];
        if (sj.w >= 0.0 && uSproutPos[j].y > ring + 0.5) taller += 0.03 * smoothstep(sj.x + 3.5, sj.x + 7.0, uTime);
      }
      float H = 0.9 * sz * (1.0 + taller);
      vec3 outw = normalize(vec3(base.x - centre.x, 0.0, base.z - centre.z) + vec3(1e-4, 0.0, 0.0));
      vec3 sideW = vec3(-outw.z, 0.0, outw.x);
      vec3 bendDir = normalize(outw * 0.8 + sideW * (hsh(bs, 4.0) - 0.5) * 1.4);
      float bend = 0.05 + 0.14 * hsh(bs, 5.0);
      bool budOnly = hsh(bs, 6.0) < 0.14;
      float tg = 3.4 + ua * 1.6 + 0.6 * hsh(bs, 7.0);      // groups come up one after another

      float gS = smoothstep(tg, tg + 1.5, st);               // stem height
      float gL = smoothstep(tg + 0.5, tg + 1.6, st);         // leaves unfurl
      float gB = smoothstep(tg + 0.6, tg + 1.3, st);         // bud appears
      float gO = budOnly ? 0.0 : smoothstep(tg + 1.2, tg + 2.6, st);   // bud opens

      // heads look mostly up (seen from every side), leaning a little outward
      vec3 hax = normalize(up + outw * (0.22 + 0.25 * hsh(bs, 8.0)) + sideW * (hsh(bs, 9.0) - 0.5) * 0.5);
      vec3 e1 = normalize(cross(hax, sideW));
      vec3 e2 = cross(hax, e1);
      float Hc = H * gS;
      vec3 headC = base + bendDir * (bend * Hc) + up * Hc;
      vec3 lp, lT, lN, col;
      float maxL, hh, part;                                  // part: 0 stem, 1 leaf, 2 head
      if (q0 < 0.16) {                                       // stem: three strands
        float lane = floor(q2 * 3.0) - 1.0;
        float u = q1;
        lp = base + bendDir * (bend * Hc * u * u) + up * (u * Hc) + sideW * (lane * 0.008 * sz);
        lT = normalize(bendDir * (2.0 * bend * u) + up);
        lN = outw;
        maxL = 0.045 * sz; hh = 0.01 * sz; col = vec3(0.20, 0.50, 0.30); part = 0.0;
      } else if (q0 < 0.26) {                                // two leaves unfurling from the stem
        float sd = q1 < 0.5 ? -1.0 : 1.0;
        float u = q2, v = q3 * 2.0 - 1.0;
        vec3 ldOpen = normalize(sideW * (sd * 0.85) + up * 0.6 + outw * 0.25);
        vec3 ld = normalize(mix(up + sideW * (sd * 0.05), ldOpen, gL));
        vec3 across = normalize(cross(ld, outw));
        float Ll = 0.18 * sz * gL;
        float w = 0.034 * sz * gL * pow(sin(3.14159 * min(u * 1.05, 1.0)), 0.8);
        float y0 = H * (sd > 0.0 ? 0.24 : 0.15) * gS;
        lp = base + bendDir * (bend * y0 * y0 / max(H, 0.1)) + up * y0 + ld * (0.008 + u * Ll)
           + across * (v * w) - up * (0.03 * sz * u * u * gL);
        lT = normalize(ld - up * (0.08 * u * gL));
        lN = outw;
        maxL = 0.035 * sz; hh = 0.008 * sz; col = vec3(0.24, 0.56, 0.32); part = 1.0;
      } else if (q0 < 0.44) {                                // golden centre
        float R = 0.036 * sz * gB * mix(0.6, 1.0, gO);
        float rr = sqrt(q1) * R, aa = q2 * 6.2831853;
        lp = headC + (e1 * cos(aa) + e2 * sin(aa)) * rr + hax * ((0.01 * (1.0 - q1) + 0.003) * sz * gB);
        lT = e1 * cos(aa + 1.5708) + e2 * sin(aa + 1.5708);
        lN = hax;
        maxL = 0.016 * sz; hh = 0.0065 * sz; col = mix(iColor.rgb, vec3(0.95, 0.68, 0.12), 0.5); part = 2.0;
      } else {                                               // 16 white petals, closed bud -> open
        float kp = floor(q1 * 16.0);
        float aa = kp / 16.0 * 6.2831853 + 0.16 * (fract(kp * 0.37) - 0.5);
        float u = q2, v = q3 * 2.0 - 1.0;
        float Lp = 0.12 * sz * (0.9 + 0.2 * fract(kp * 0.71)) * gB * mix(0.45, 1.0, gO);
        vec3 rdOpen = e1 * cos(aa) + e2 * sin(aa);
        vec3 rd = normalize(mix(hax + rdOpen * 0.15, rdOpen - hax * 0.08, gO));   // folded up in the bud
        vec3 side = normalize(cross(hax, rdOpen));
        float w = 0.022 * sz * mix(0.45, 1.0, gO) * pow(sin(3.14159 * (0.08 + 0.92 * u)), 0.7);
        lp = headC + rd * (0.03 * sz * gB + u * Lp) + side * (v * w);
        lT = rd;
        lN = normalize(mix(side, hax, gO));
        maxL = 0.035 * sz; hh = 0.009 * sz; col = vec3(0.93, 0.94, 0.97); part = 2.0;
      }
      lN = normalize(lN - dot(lN, lT) * lT);
      // gentle sway once open, more toward the top
      vec3 swAx = normalize(cross(up, bendDir));
      float swA = 0.06 * gO * sin(uTime * 1.2 + bs * 3.0) * clamp((lp.y - base.y) / max(H, 0.1), 0.0, 1.2);
      lp = base + rotAxis(lp - base, swAx, swA);
      lT = rotAxis(lT, swAx, swA);
      lN = rotAxis(lN, swAx, swA);

      float L = hh * len / max(h, 1e-6);
      if (L > maxL) { hh *= maxL / L; L = maxL; }

      float wither = smoothstep(0.0, 1.6, uTime - sk.y);
      float launch = q4 * 0.6;
      float tLand = 2.6 + q5 * 1.2;                          // pollen falls slowly
      if (st < tLand) {
        // phase 1: pollen floats down: the breeze carries it out early, then it settles,
        // swaying side to side; only about a third of it glows (the rest is unseen)
        float l = clamp((st - launch) / max(tLand - launch, 0.3), 0.0, 1.0);
        vec3 P0 = target;
        vec3 Pg = base + vec3((q1 - 0.5) * 0.15, -0.02, (q2 - 0.5) * 0.15);
        float hx = 1.0 - (1.0 - l) * (1.0 - l);
        vec3 pp = vec3(mix(P0.x, Pg.x, hx), mix(P0.y, Pg.y, pow(l, 1.5)), mix(P0.z, Pg.z, hx));
        vec3 fl = normalize(cross(Pg - P0 + vec3(1e-4, 0.0, 0.0), up) + vec3(0.0, 0.0, 1e-4));
        pp += fl * (sin(st * 3.2 + s2 * 40.0) * 0.18 * (1.0 - l)) + up * (sin(st * 2.1 + s2 * 9.0) * 0.03);
        float shrink = mix(0.8, 0.3, l);
        wp = pp + (camRight * p.x * len + camUp * p.y * h) * shrink;
        vis = step(q3, 0.35) * step(launch, st) * smoothstep(0.0, 0.15, st - launch)
            * (1.0 - smoothstep(0.85, 1.0, l));
        fresh = 0.9;
        a = 0.0;
        sproutCol = iColor.rgb;
      } else {
        // phase 2: the little plant grows out of the ground
        vec3 surfP = lT * (p.x * L) + cross(lN, lT) * (p.y * hh);
        wp = lp + surfP - up * (0.2 * wither);
        N = lN;
        float shown = part < 0.5 ? step(0.001, gS) : (part < 1.5 ? step(0.001, gL) : step(0.001, gB));
        vis = shown * (1.0 - wither);
        fresh = 0.3 * (1.0 - max(gO, budOnly ? gB : 0.0)) * shown;
        a = 1.0;
        sproutCol = col;
      }
    }
    vWorldPos = wp;

    float isRay = step(2.5, comp) * step(comp, 3.5);

    // ---- light: warm white key, cool moonlight rim, ambient floor 0.30, plus interior zoom fill
    vec3 V = normalize(cameraPosition - wp);
    vec3 L = normalize(vec3(0.45, 0.85, 0.55));
    float diff = abs(dot(N, L));
    float rim = pow(1.0 - abs(dot(N, V)), 3.0);
    vec3 base = sproutCol.x >= 0.0 ? sproutCol : iColor.rgb;
    vColor = base * (0.30 + 0.8 * diff) * vec3(1.0, 0.98, 0.95)
           + vec3(0.80, 0.88, 1.0) * rim * 0.14 * (0.3 + dot(base, vec3(0.33)))
           + base * 0.08 * max(0.0, dot(-N, L)) * isRay;

    // ---- disc floret twinkle once settled
    vColor *= 1.0 + 0.06 * sin(uTime * 1.3 + seed * 40.0) * step(1.5, comp) * step(comp, 2.5) * a;

    // ---- anti-blowout cap for smaller white daisy heads, then interior fill in ZOOM
    vColor = min(vColor, vec3(0.9));
    vColor += iColor.rgb * 0.10 * uZoom;
    // plucked petals: warm gold for "loves me", cool silver-blue for "loves me not"
    if (pluckTint > 0.0) vColor = mix(vColor, vec3(1.0, 0.84, 0.5), 0.6 * pluckGlow);
    else if (pluckTint < 0.0) vColor = mix(vColor, vec3(0.62, 0.72, 0.98), 0.5 * pluckGlow);

    // seed: start in the loading word's own colour/brightness, warm into the flower's colour
    if (seedIdx >= 0) {
      vec4 sa = uSeedA[seedIdx];
      vColor = mix(vColor, uSeedC[seedIdx] * sa.w, seedMix);
    }

    if (wp.y < 0.0) vis = 0.0;
    vState = vec4(vis, fresh, plucked ? -1.0 : isRay, float(gl_InstanceID + 1));

    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
    #include <logdepthbuf_vertex>
  }
`;

const fragHead = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D uMap;
  uniform vec2 uAtlasSize;
  varying vec2 vUv;
  varying vec4 vRect;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying vec4 vState;
  vec2 atlasUv() {
    float x = gl_FrontFacing ? vUv.x : 1.0 - vUv.x;   // readable from behind as well
    return vec2(mix(vRect.x, vRect.z, x), mix(vRect.y, vRect.w, vUv.y));
  }
`;

export const solidVertex = vertex;
export const solidFragment =
  fragHead +
  /* glsl */ `
  void main() {
    #include <logdepthbuf_fragment>
    float vVis = vState.x;
    float vFresh = vState.y;
    if (vVis < 0.002) discard;
    float distToCam = distance(cameraPosition, vWorldPos);
    float nearFade = smoothstep(0.004, 0.015, distToCam);
    if (nearFade < 0.01) discard;

    vec2 uv = atlasUv();
    float a = texture2D(uMap, uv).a;                       // no bias, no neighbour sampling
    vec2 dx = dFdx(uv * uAtlasSize), dy = dFdy(uv * uAtlasSize);
    float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
    a *= 1.0 + lod * 0.28;                                  // original far-distance rule: only thickens when minified
    float th = mix(1.0, 0.42, vVis);
    float cov = smoothstep(th - 0.14, th + 0.14, a) * nearFade;
    if (cov < 0.01) discard;
    vec3 col = vColor * (1.0 + 0.5 * vFresh) + vec3(1.0, 0.95, 0.85) * 0.08 * vFresh;
    gl_FragColor = vec4(col, cov);
  }
`;

export const glowVertex = vertex;
export const glowFragment =
  fragHead +
  /* glsl */ `
  void main() {
    #include <logdepthbuf_fragment>
    float vVis = vState.x;
    float vFresh = vState.y;
    if (vFresh < 0.01 || vVis < 0.01) discard;
    float nearFade = smoothstep(0.004, 0.015, distance(cameraPosition, vWorldPos));
    if (nearFade < 0.01) discard;
    // original rose-style travelling glow; vFresh is 0 once a sentence has merged,
    // so settled text is never softened by this pass
    float halo = texture2D(uMap, atlasUv(), 2.0).a;
    gl_FragColor = vec4(vColor * halo * vFresh * vVis * nearFade * 0.3, 1.0);
  }
`;

export const pickVertex = vertex;
export const pickFragment =
  fragHead +
  /* glsl */ `
  uniform float uPickMode;

  void main() {
    #include <logdepthbuf_fragment>
    float vVis = vState.x;
    float vPickId = vState.w;
    if (vVis < 0.002 || vState.z < -0.5) discard;   // plucked petals: click the one behind
    float distToCam = distance(cameraPosition, vWorldPos);
    float nearFade = smoothstep(0.004, 0.015, distToCam);
    if (nearFade < 0.02) discard;

    vec2 uv = atlasUv();
    vec2 stepUv = 1.65 / uAtlasSize;
    vec2 minUv = vRect.xy;
    vec2 maxUv = vRect.zw;
    float a = texture2D(uMap, uv).a;
    float h1 = texture2D(uMap, clamp(uv + vec2(stepUv.x, stepUv.y), minUv, maxUv)).a;
    float h2 = texture2D(uMap, clamp(uv + vec2(-stepUv.x, -stepUv.y), minUv, maxUv)).a;
    if (max(a, max(h1, h2)) < 0.06) discard;

    if (uPickMode < 0.5) {
      // FloatType target: exact world position in RGB, 1-based instance ID in A
      gl_FragColor = vec4(vWorldPos, vPickId);
    } else if (uPickMode < 1.5) {
      // RGBA8 pass A: 24-bit 1-based instance ID
      float id = floor(vPickId + 0.5);
      float r = mod(id, 256.0);
      float g = mod(floor(id / 256.0), 256.0);
      float b = mod(floor(id / 65536.0), 256.0);
      gl_FragColor = vec4(r / 255.0, g / 255.0, b / 255.0, 1.0);
    } else {
      // RGBA8 pass B: 24-bit normalized distance [0..100]
      float norm = clamp(distToCam / 100.0, 0.0, 1.0);
      float q = floor(norm * 16777215.0 + 0.5);
      float r = mod(q, 256.0);
      float g = mod(floor(q / 256.0), 256.0);
      float b = mod(floor(q / 65536.0), 256.0);
      gl_FragColor = vec4(r / 255.0, g / 255.0, b / 255.0, 1.0);
    }
  }
`;
