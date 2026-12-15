// Invisible positioning guides for the 9-daisy clump and shared leaf bed.
// Nothing here is ever rendered: every surface only tells sentences where to stand.
import * as THREE from 'three';
import {
  v3,
  COMP,
  rng32,
  Picker,
  lerpColor,
  layLine,
  pack,
  type GuideSurface,
  type PackedAttributes,
  type PlacementContext,
  type WordRecord,
} from './typographyPlacement';
import type { AtlasEntry } from './textAtlas';
import { FLOWERS, getFlowerStem, type FlowerStemPoints } from '../data/clump';
import { buildDaisyHead } from './daisyHead';
import { timeTipReaches, tip, tipDone } from '../animations/growthSchedule';

const DEG = Math.PI / 180;
const GOLDEN = 137.50776 * DEG;
const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;

const PAL: Record<string, Array<[number, string]>> = {
  stem: [
    [0, '#0f3a22'],
    [0.5, '#24744a'],
    [1, '#5aa874'],
  ],
  leaf: [
    [0, '#123f27'],
    [0.45, '#2d8a55'],
    [1, '#a6d9a9'],
  ],
};

export interface PhraseInfo {
  lang: string;
  text: string;
}

export interface ClumpData {
  attributes: PackedAttributes;
  phraseLookup: PhraseInfo[];
  count: number;
  languages: number;
  flowerCount: number;
  hTypical: number;
  stems: FlowerStemPoints[];
  headBases: THREE.Vector3[];
  headAxes: THREE.Vector3[];
}

export function buildDaisy(
  entries: AtlasEntry[],
  { seed = 7, density = 1 }: { seed?: number; density?: number } = {}
): ClumpData {
  const rnd = rng32(seed);
  const ctx: PlacementContext = { rnd, picker: new Picker(entries, rnd), out: [] };

  const stems: FlowerStemPoints[] = [];
  const headBases: THREE.Vector3[] = [];
  const headAxes: THREE.Vector3[] = [];
  const stemCurves: THREE.CubicBezierCurve3[] = [];
  const stemRadii: Array<(t: number) => number> = [];

  /* ------------------------------------------------ 9 stems + 9 heads ---- */
  FLOWERS.forEach((flower, fi) => {
    const pts = getFlowerStem(flower);
    stems.push(pts);
    headBases.push(pts.P3.clone());

    const stemCurve = new THREE.CubicBezierCurve3(pts.P0, pts.P1, pts.P2, pts.P3);
    stemCurves.push(stemCurve);

    const swayPhase = flower.id * 1.37 + rnd() * 0.4;
    const stemH = Math.max(pts.P3.y, 1);

    // Parallel-transported frames along parametric t
    const SEG = 200;
    const frames: { normals: THREE.Vector3[]; binormals: THREE.Vector3[] } = {
      normals: [],
      binormals: [],
    };
    {
      let Nn = v3(1, 0, 0);
      for (let i = 0; i <= SEG; i++) {
        const T = stemCurve.getTangent(i / SEG).normalize();
        Nn = Nn.clone().addScaledVector(T, -Nn.dot(T)).normalize();
        frames.normals.push(Nn);
        frames.binormals.push(T.clone().cross(Nn).normalize());
      }
    }

    const stemR = (t: number) =>
      (0.038 + 0.014 * Math.pow(1 - t, 1.4) + 0.03 * Math.pow(1 - smooth(t, 0, 0.05), 2)) *
      (0.85 + 0.15 * flower.scale) *
      (1 + 0.35 * smooth(t, 0.92, 1));
    stemRadii.push(stemR);

    const stemS = (rScale: number): GuideSurface => (t, ang) => {
      const tt = clamp(t, 0, 1);
      const C = stemCurve.getPoint(tt);
      const i = Math.round(tt * SEG);
      const r = stemR(tt) * rScale;
      return C.addScaledVector(frames.normals[i], Math.cos(ang) * r).addScaledVector(
        frames.binormals[i],
        Math.sin(ang) * r
      );
    };

    for (const L of [
      { n: Math.max(4, Math.round(5 * Math.sqrt(density))), r: 1, tw: 1.3, c: 1 },
      { n: Math.max(3, Math.round(4 * Math.sqrt(density))), r: 0.7, tw: -1.0, c: 0.6 },
    ]) {
      const S = stemS(L.r);
      for (let s = 0; s < L.n; s++) {
        const a0 = (s / L.n) * Math.PI * 2 + rnd() * 0.25;
        layLine(ctx, {
          S,
          line: (t) => [t, a0 + L.tw * Math.PI * 2 * t],
          next: (t) => [t, a0 + (Math.PI * 2) / L.n + L.tw * Math.PI * 2 * t],
          t0: 0.004,
          t1: 0.995,
          fill: 1.25,
          minH: 0.006 / Math.sqrt(density),
          maxH: 0.048 / Math.sqrt(density),
          gap: 0.12,
          decorate: (w: WordRecord) => {
            const c = lerpColor(PAL.stem, w.tc + (rnd() - 0.5) * 0.18).multiplyScalar(
              L.c * (1 - 0.4 * smooth(w.tc, 0.85, 1))
            );
            Object.assign(w, {
              comp: COMP.STEM,
              color: c,
              hinge: w.pose[1].P.clone(),
              appearStart: timeTipReaches(fi, w.tc),
              appearDur: 0.45,
              openStart: 0,
              openDur: 0,
              sway: clamp(w.pose[1].P.y / stemH, 0, 1.3),
              flowerIndex: fi,
              flowerDelay: flower.delay,
              bloomMax: flower.bloomMax,
              swayPhase,
            });
          },
        });
      }
    }

    // Build head at P3 oriented toward face (or stem tangent at t = 1 for buds)
    const isBud = flower.kind === 'bud' || flower.kind === 'nod';
    const headDir = isBud
      ? stemCurve.getTangent(1).normalize()
      : v3(flower.face[0], flower.face[1], flower.face[2]).normalize();
    headAxes.push(headDir.clone());
    const headQ = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), headDir);
    const headM = new THREE.Matrix4().compose(pts.P3, headQ, v3(1, 1, 1));

    buildDaisyHead(ctx, flower, headM, { density, swayPhase });
  });

  /* ------------------------------------------------ shared leaf bed ---- */
  const ovateShape = (u: number) => {
    const uu = clamp(u, 0, 1);
    return (
      0.18 * smooth(uu, 0, 0.1) +
      0.82 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(uu, 0.58))), 0.82)
    );
  };
  const stemLeafShape = (u: number) => {
    const uu = clamp(u, 0, 1);
    return Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(uu, 0.7))), 0.9);
  };

  interface LeafSpec {
    base: THREE.Vector3;
    az: number;
    L: number;
    W: number;
    teeth: number;
    toothDepth: number;
    elev: [number, number];
    droop: [number, number];
    fold: [number, number];
    twist: number;
    shape: (u: number) => number;
    isBed: boolean;
    idx: number;
    stemFi?: number;
    stemT?: number;
  }

  const leafSpecs: LeafSpec[] = [];

  // 11 broad, ovate, sharply toothed basal leaves radiating from clump centre
  for (let i = 0; i < 11; i++) {
    const az = (i * GOLDEN) / DEG + (rnd() - 0.5) * 10;
    const rad = 0.12 + 0.82 * Math.sqrt((i + 0.5) / 11) * (0.85 + rnd() * 0.2);
    const base = v3(Math.cos(az * DEG) * rad, 0.04, Math.sin(az * DEG) * rad);
    leafSpecs.push({
      base,
      az,
      L: 1.5 + rnd() * 0.8,
      W: 0.55 + rnd() * 0.2,
      teeth: 9,
      toothDepth: 0.16,
      elev: [80, 34],
      droop: [4, 30],
      fold: [1.15, 0.24],
      twist: (i % 2 === 0 ? 1 : -1) * (0.18 + rnd() * 0.16),
      shape: ovateShape,
      isBed: true,
      idx: i,
    });
  }

  // 2–3 lanceolate leaves on EVERY stem, alternating sides up the stem (like a real daisy),
  // lower leaves a little longer. Deterministic (no rnd()), and laid out after the flowers,
  // so nothing on the flowers moves or changes language.
  const LEAVES_PER_STEM = [3, 2, 3, 2, 3, 2, 3, 2, 2]; // index = flower id
  const stemLeafAssignments: Array<{ fi: number; t: number; azOffset: number; L: number; W: number }> = [];
  LEAVES_PER_STEM.forEach((n, fi) => {
    for (let k = 0; k < n; k++) {
      const t = n === 3 ? [0.2, 0.36, 0.52][k] : [0.26, 0.46][k];
      const lower = 1 - k / Math.max(1, n - 1); // 1 at the lowest leaf, 0 at the highest
      stemLeafAssignments.push({
        fi,
        t,
        azOffset: fi * 67 + k * 180 + (k % 2 ? 25 : -25), // alternate sides, vary per stem
        L: 0.5 + 0.18 * lower,
        W: 0.11 + 0.03 * lower,
      });
    }
  });

  stemLeafAssignments.forEach((sl, idx) => {
    const curve = stemCurves[sl.fi];
    const base = curve.getPoint(sl.t);
    const az = sl.azOffset;
    const D = v3(Math.cos(az * DEG), 0, Math.sin(az * DEG));
    base.addScaledVector(D, stemRadii[sl.fi](sl.t) * 0.85);
    leafSpecs.push({
      base,
      az,
      L: sl.L,
      W: sl.W,
      teeth: 5,
      toothDepth: 0.12,
      elev: [84, 42],
      droop: [4, 28],
      fold: [1.1, 0.26],
      twist: idx % 2 === 0 ? 0.24 : -0.24,
      shape: stemLeafShape,
      isBed: false,
      idx,
      stemFi: sl.fi,
      stemT: sl.t,
    });
  });

  const leafByWord = new Map<WordRecord, LeafSpec>();

  leafSpecs.forEach((lf) => {
    const D = v3(Math.cos(lf.az * DEG), 0, Math.sin(lf.az * DEG));
    const up = v3(0, 1, 0);
    const Lt = D.clone().cross(up).normalize();
    const N = 64;
    const mid = [0, 1].map((pose) => {
      const arr: Array<[number, number, number]> = [];
      let x = 0;
      let y = 0;
      for (let i = 0; i <= N; i++) {
        const e = (lf.elev[pose] - lf.droop[pose] * Math.pow(i / N, 1.4)) * DEG;
        arr.push([x, y, e]);
        x += (Math.cos(e) * lf.L) / N;
        y += (Math.sin(e) * lf.L) / N;
      }
      return arr;
    });

    const S: GuideSurface = (u, v, pose) => {
      const uu = clamp(u, 0, 1);
      const f = uu * N;
      const i = Math.min(N - 1, Math.floor(f));
      const k = f - i;
      const A = mid[pose][i];
      const B = mid[pose][i + 1];
      const x = A[0] + (B[0] - A[0]) * k;
      const y = A[1] + (B[1] - A[1]) * k;
      const e = A[2] + (B[2] - A[2]) * k;
      const nUp = D.clone().multiplyScalar(-Math.sin(e)).addScaledVector(up, Math.cos(e));
      const tw = lf.twist * uu;
      const lat = Lt.clone().multiplyScalar(Math.cos(tw)).addScaledVector(nUp, Math.sin(tw));
      const nn = Lt.clone().multiplyScalar(-Math.sin(tw)).addScaledVector(nUp, Math.cos(tw));
      let w = lf.W * lf.shape(uu) * (pose === 0 ? 0.4 : 1);
      // sharply toothed margin
      const sTooth = Math.sin(uu * Math.PI * 2 * lf.teeth);
      const sharpTooth = Math.sign(sTooth) * Math.pow(Math.abs(sTooth), 0.55);
      w *= 1 + lf.toothDepth * sharpTooth * smooth(uu, 0.25, 0.96);

      const pt = lf.base
        .clone()
        .addScaledVector(D, x)
        .addScaledVector(up, y)
        .addScaledVector(lat, v * w)
        .addScaledVector(
          nn,
          lf.fold[pose] * Math.abs(v) * w * 0.8 + 0.04 * lf.W * Math.sin(uu * 11 + v * 3) * v * v
        );
      if (pose === 1 && pt.y < 0.03) pt.y = 0.03;
      return pt;
    };

    const hinge = S(0, 0, 1);
    const stemReach = !lf.isBed && lf.stemFi !== undefined && lf.stemT !== undefined
      ? timeTipReaches(lf.stemFi, lf.stemT)
      : 0;

    const deco = (kind: 'rib' | 'vein' | 'edge') => (w: WordRecord) => {
      const [u, v] = w.ab;
      const tone = kind === 'rib' ? 0.95 : kind === 'edge' ? 0.82 : 0.36 + 0.48 * Math.abs(v);
      const c = lerpColor(PAL.leaf, tone + (rnd() - 0.5) * 0.1).multiplyScalar(0.85);
      if (kind === 'rib') c.multiplyScalar(1.08);
      Object.assign(w, {
        comp: COMP.LEAF,
        color: c,
        hinge,
        sway: clamp(hinge.y / 6.2, 0.02, 0.65),
        appearStart: lf.isBed
          ? 0.3 + lf.idx * 0.12 + u * 1.6 + rnd() * 0.1
          : stemReach + 0.15 + u * 0.6,
        appearDur: lf.isBed ? 0.5 : 0.45,
        openStart: lf.isBed ? 0.5 + lf.idx * 0.12 : stemReach + 0.3,
        openDur: lf.isBed ? 1.8 : 1.3,
        flowerIndex: -1,
        flowerDelay: 0,
        bloomMax: 1,
        swayPhase: lf.idx * 0.7,
        stemLeafParam: lf.isBed ? undefined : stemReach,
      });
      leafByWord.set(w, lf);
    };

    layLine(ctx, {
      S,
      line: (t) => [t, 0],
      t0: 0.02,
      t1: 0.97,
      hScale: (t) => 0.02 + 0.02 * Math.sin(Math.PI * Math.min(1, t * 1.2)),
      gap: 0.12,
      decorate: deco('rib'),
    });

    const veins = Math.round((lf.isBed ? 32 : 18) * Math.sqrt(density));
    const kk = 0.38;
    const du = 0.98 / veins;
    for (const side of [-1, 1]) {
      for (let j = 0; j < veins; j++) {
        const u0 = j * du + 0.02;
        layLine(ctx, {
          S,
          line: (t) => [u0 + kk * t, side * t],
          next: (t) => [u0 + du + kk * t, side * t],
          t0: 0.06,
          t1: Math.min(0.95, (0.995 - u0) / kk),
          fill: 1.5,
          minH: 0.007,
          maxH: 0.04,
          gap: 0.1,
          decorate: deco('vein'),
        });
      }
      layLine(ctx, {
        S,
        line: (t) => [t, side * 0.985],
        t0: 0.03,
        t1: 0.985,
        hScale: () => 0.022,
        gap: 0.1,
        decorate: deco('edge'),
      });
    }
  });

  // ---- Step 4: Scale finished leaf sentences in place (before pack) + determinism check
  const beforeCount = ctx.out.length;
  let nonLeafChecksumBefore = 0;
  let allChecksumBefore = 0;
  const leafBedBoxBefore = new THREE.Box3();
  for (const w of ctx.out) {
    const p1 = w.pose[1].P;
    const sum = p1.x + p1.y + p1.z;
    allChecksumBefore += sum;
    if (w.comp === COMP.LEAF) {
      const lf = leafByWord.get(w);
      if (lf?.isBed) leafBedBoxBefore.expandByPoint(p1);
    } else {
      nonLeafChecksumBefore += sum;
    }
  }

  // base leaves smaller, stem leaves much bigger (scaled in place about each leaf's own
  // attachment point, so the layout, languages and growth timing are unchanged)
  const LEAF_BED_SCALE = 0.85;
  const STEM_LEAF_SCALE = 1.8;
  const FLOOR_MIN_Y = 0.03;

  const leafWordsMap = new Map<LeafSpec, WordRecord[]>();
  for (const w of ctx.out) {
    if (w.comp !== COMP.LEAF) continue;
    const lf = leafByWord.get(w);
    if (!lf) continue;
    let arr = leafWordsMap.get(lf);
    if (!arr) {
      arr = [];
      leafWordsMap.set(lf, arr);
    }
    arr.push(w);
  }

  const tmpB = new THREE.Vector3();
  const tmpWp = new THREE.Vector3();
  const leafBedBoxAfter = new THREE.Box3();

  leafWordsMap.forEach((words, lf) => {
    const targetScale = lf.isBed ? LEAF_BED_SCALE : STEM_LEAF_SCALE;
    let safeScale = targetScale;

    for (const w of words) {
      for (const pose of w.pose) {
        tmpB.crossVectors(pose.N, pose.T);
        for (const px of [-0.5, 0, 0.5]) {
          for (const py of [-0.5, 0, 0.5]) {
            tmpWp
              .copy(pose.P)
              .addScaledVector(pose.T, px * pose.len)
              .addScaledVector(tmpB, py * w.h)
              .addScaledVector(pose.N, pose.cx * 4 * px * px + pose.cy * 4 * py * py);
            const dy = tmpWp.y - lf.base.y;
            if (dy < -1e-6) {
              const maxS = (FLOOR_MIN_Y - lf.base.y) / dy;
              if (maxS < safeScale) safeScale = maxS;
            }
          }
        }
      }
    }

    safeScale = Math.max(0, safeScale);
    if (safeScale < targetScale - 1e-4) {
      console.info(
        `[leaves] Clamped ${lf.isBed ? 'bed' : 'stem'} leaf #${lf.idx} scale ${targetScale.toFixed(3)} -> ${safeScale.toFixed(4)} to stay >= ${FLOOR_MIN_Y}`
      );
    }

    for (const w of words) {
      for (const pose of w.pose) {
        pose.P.sub(lf.base).multiplyScalar(safeScale).add(lf.base);
        pose.len *= safeScale;
        pose.cx *= safeScale;
        pose.cy *= safeScale;
      }
      w.h *= safeScale;
      w.hinge = w.hinge.clone().sub(lf.base).multiplyScalar(safeScale).add(lf.base);
      if (lf.isBed) {
        leafBedBoxAfter.expandByPoint(w.pose[1].P);
      }
    }
  });

  const afterCount = ctx.out.length;
  let nonLeafChecksumAfter = 0;
  let allChecksumAfter = 0;
  const rayHeights: number[] = [];
  for (const w of ctx.out) {
    const p1 = w.pose[1].P;
    const sum = p1.x + p1.y + p1.z;
    allChecksumAfter += sum;
    if (w.comp !== COMP.LEAF) {
      nonLeafChecksumAfter += sum;
    }
    if (w.comp === COMP.RAY) {
      rayHeights.push(w.h);
    }
  }
  rayHeights.sort((a, b) => a - b);
  const hTypical =
    rayHeights.length === 0
      ? 0.04
      : rayHeights.length % 2 === 1
        ? rayHeights[(rayHeights.length - 1) >> 1]
        : 0.5 * (rayHeights[rayHeights.length / 2 - 1] + rayHeights[rayHeights.length / 2]);

  const beforeSize = new THREE.Vector3();
  const afterSize = new THREE.Vector3();
  leafBedBoxBefore.getSize(beforeSize);
  leafBedBoxAfter.getSize(afterSize);

  console.info(
    `[determinism] count=${beforeCount}->${afterCount} nonLeafChecksum=${nonLeafChecksumBefore.toFixed(4)}->${nonLeafChecksumAfter.toFixed(4)} allChecksum=${allChecksumBefore.toFixed(4)}->${allChecksumAfter.toFixed(4)}`
  );
  console.info(
    `[leaves] bed bbox before=(${beforeSize.x.toFixed(3)}, ${beforeSize.y.toFixed(3)}, ${beforeSize.z.toFixed(3)}) after=(${afterSize.x.toFixed(3)}, ${afterSize.y.toFixed(3)}, ${afterSize.z.toFixed(3)})`
  );

  if (import.meta.env?.DEV) {
    for (const w of ctx.out) {
      if (w.comp === COMP.BRACT || w.comp === COMP.RAY || w.comp === COMP.DISC) {
        const f = w.flowerIndex ?? 0;
        const limit = tipDone(f) - 0.4;
        if (w.appearStart < limit - 1e-5) {
          console.warn(
            `[growth invariant] Head sentence (comp=${w.comp}, f=${f}) appearStart=${w.appearStart.toFixed(3)} < tipDone(f)-0.4 (${limit.toFixed(3)})`
          );
        }
      } else if (w.comp === COMP.STEM) {
        const f = w.flowerIndex ?? 0;
        const reach = timeTipReaches(f, w.tc);
        if (w.appearStart < reach - 1e-5) {
          console.warn(
            `[growth invariant] Stem sentence (f=${f}, t=${w.tc.toFixed(3)}) appearStart=${w.appearStart.toFixed(3)} < tipReach (${reach.toFixed(3)})`
          );
        }
      } else if (w.comp === COMP.LEAF && w.stemLeafParam !== undefined) {
        if (w.appearStart < w.stemLeafParam - 1e-5) {
          console.warn(
            `[growth invariant] Stem leaf sentence appearStart=${w.appearStart.toFixed(3)} < stemTipReach (${w.stemLeafParam.toFixed(3)})`
          );
        }
      }
    }

    const samples: string[] = [];
    let prev = 0;
    let jump = false;
    for (let t = 0; t <= 5.5; t += 0.1) {
      const val = tip(0, t);
      if (val < prev - 1e-6 || val - prev > 0.12) jump = true;
      prev = val;
      samples.push(`${t.toFixed(1)}:${val.toFixed(2)}`);
    }
    if (jump) {
      console.warn('[growth invariant] Non-monotonic or jumpy tip(0, T) curve');
    }
    console.info(`[growth] tip(0, 0..5.5s @0.1s): ${samples.join(' ')}`);
  }

  const attributes = pack(ctx.out, rnd);
  const phraseLookup = ctx.out.map((w) => ({ lang: w.ph.lang, text: w.ph.text }));
  const langs = new Set(ctx.out.map((w) => w.ph.lang));
  return {
    attributes,
    phraseLookup,
    count: ctx.out.length,
    languages: langs.size,
    flowerCount: FLOWERS.length,
    hTypical,
    stems,
    headBases,
    headAxes,
  };
}
