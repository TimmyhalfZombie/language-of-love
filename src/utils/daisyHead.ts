import * as THREE from 'three';
import {
  v3,
  COMP,
  lerpColor,
  layLine,
  type GuideSurface,
  type PlacementContext,
} from './typographyPlacement';
import type { FlowerSpec } from '../data/clump';
import { tipDone } from '../animations/growthSchedule';

const DEG = Math.PI / 180;
const GOLDEN = 137.50776 * DEG;
const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;

const HEAD_PAL: Record<string, Array<[number, string]>> = {
  ray: [
    [0, '#b9c6ae'],
    [0.1, '#dfe4d8'],
    [0.3, '#f3f2ec'],
    [0.6, '#fbfaf6'],
    [0.9, '#ffffff'],
    [1, '#fff8ec'],
  ],
  rayEdge: [
    [0, '#ffffff'],
    [0.6, '#f8f5ec'],
    [1, '#efe6d2'],
  ],
  disc: [
    [0, '#7d9a22'],
    [0.18, '#b8b21c'],
    [0.4, '#e9b40c'],
    [0.7, '#f6c21b'],
    [0.92, '#f0a50f'],
    [1, '#d9870b'],
  ],
  bract: [
    [0, '#173f26'],
    [1, '#7fb47e'],
  ],
};

const TINTS = [
  new THREE.Color('#eef3ff'),
  new THREE.Color('#fff4dc'),
  new THREE.Color('#fdeef2'),
  new THREE.Color('#e9ecef'),
];

interface PetalParams {
  theta: number;
  r0: number;
  L: number;
  W: number;
  lift: number;
  seed: number;
  shape: (u: number) => number;
  phi: [number, number];
  bend: [number, number];
  wrap: [number, number];
  cup: [number, number];
  roll: [number, number];
  notch?: boolean;
  twist?: number;
}

export interface HeadBuildOptions {
  density: number;
  swayPhase: number;
}

export function buildDaisyHead(
  ctx: PlacementContext,
  flower: FlowerSpec,
  headMatrix: THREE.Matrix4,
  opts: HeadBuildOptions
): void {
  const { rnd } = ctx;
  const { density, swayPhase } = opts;
  const sp = (x: number) => x / Math.sqrt(density);
  const s = 0.55 * flower.scale;
  const isBud = flower.kind === 'bud' || flower.kind === 'nod';
  const toWorld = (p: THREE.Vector3) => p.applyMatrix4(headMatrix);
  const dTip = tipDone(flower.id);

  const flowerMeta = {
    flowerIndex: flower.id,
    flowerDelay: flower.delay,
    bloomMax: flower.bloomMax,
    swayPhase,
  };

  const rayShape = (u: number) => {
    const uu = clamp(u, 0, 1);
    const claw = Math.pow(smooth(uu, 0, 0.14), 0.6) * (0.72 + 0.28 * smooth(uu, 0, 0.4));
    const tip = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (uu - 0.8) / 0.2), 2.2)));
    return claw * tip;
  };
  const bractShape = (u: number) =>
    Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.5))), 1.2);

  function petalGuide(P: PetalParams): GuideSurface {
    const N = 48;
    const er = v3(Math.cos(P.theta), 0, Math.sin(P.theta));
    const cl = [0, 1].map((pose) => {
      const phi = P.phi[pose] * DEG;
      const bend = P.bend[pose] * DEG;
      const arr: Array<[number, number, number]> = [];
      let rho = 0;
      let y = 0;
      for (let k = 0; k <= N; k++) {
        const a = phi + bend * Math.pow(k / N, 1.5);
        arr.push([rho, y, a]);
        rho += (Math.sin(a) * P.L) / N;
        y += (Math.cos(a) * P.L) / N;
      }
      return arr;
    });
    const up = v3(0, 1, 0);

    return (u, v, pose) => {
      const uu = clamp(u, 0, 1);
      const f = uu * N;
      const k = Math.min(N - 1, Math.floor(f));
      const q = f - k;
      const A = cl[pose][k];
      const B = cl[pose][k + 1];
      let rho = P.r0 + A[0] + (B[0] - A[0]) * q;
      let y = A[1] + (B[1] - A[1]) * q;
      const a = A[2] + (B[2] - A[2]) * q;

      if (P.notch) {
        const notch = 0.035 * P.L * smooth(uu, 0.93, 1) * (1 - Math.abs(v));
        rho -= notch * Math.sin(a);
        y -= notch * Math.cos(a);
      }

      const w = P.W * P.shape(uu);
      const sw = v * w;
      const Rw = Math.max(rho, 0.06) / Math.max(P.wrap[pose], 0.05);
      const al = clamp(sw / Rw, -2.6, 2.6);
      const c = er.clone().multiplyScalar(rho - Rw);
      const ea = v3(Math.cos(P.theta + al), 0, Math.sin(P.theta + al));
      const nin = ea.clone().multiplyScalar(-Math.cos(a)).addScaledVector(up, Math.sin(a));
      const cup = P.cup[pose] * w * v * v * (0.4 + 0.6 * uu);
      const roll =
        P.roll[pose] * w * (smooth(uu, 0.45, 1) * Math.pow(Math.abs(v), 2.5) + 0.45 * smooth(uu, 0.8, 1));
      const twist = P.twist ? P.twist * pose * uu * v * w : 0;
      const ruffle = 0.04 * P.W * Math.sin(uu * 10 + v * 3 + P.seed) * v * v * uu;

      return toWorld(
        c
          .addScaledVector(ea, Rw)
          .addScaledVector(up, y + P.lift)
          .addScaledVector(nin, cup - roll + twist + ruffle)
      );
    };
  }

  function drawPetal(
    P: PetalParams,
    comp: number,
    palette: Array<[number, string]>,
    k: number,
    rayOpenDelay: number
  ): void {
    const S = petalGuide(P);
    const tint = TINTS[Math.floor(rnd() * TINTS.length)];
    const tintAmt = comp === COMP.RAY ? 0.04 + rnd() * 0.1 : 0;
    const hinge = S(0, 0, 1);

    if (comp === COMP.BRACT) {
      const Kb = Math.max(2, Math.round(2 * Math.sqrt(density)));
      for (let j = 0; j < Kb; j++) {
        const v0 = -0.5 + (j / Math.max(1, Kb - 1)) * 1.0;
        layLine(ctx, {
          S,
          line: (t) => [t, v0],
          next: (t) => [t, v0 + 1.0 / Kb],
          t0: 0.04,
          t1: 0.96,
          fill: 1.3,
          minH: 0.004 * sp(1),
          maxH: (0.016 * s + 0.004) * sp(1),
          gap: 0.08,
          decorate: (w) => {
            const u = w.tc;
            const c = lerpColor(HEAD_PAL.bract, 0.15 + 0.7 * u + (rnd() - 0.5) * 0.1);
            Object.assign(w, {
              ...flowerMeta,
              comp,
              color: c,
              hinge,
              appearStart: dTip - 0.35 + rnd() * 0.25,
              appearDur: 0.45,
              openStart: dTip + 2.6 + rnd() * 0.3,
              openDur: 1.8,
              sway: 1,
              aux: k,
            });
          },
        });
      }
      for (const side of [-1, 1]) {
        layLine(ctx, {
          S,
          line: (t) => [t, side * 0.95],
          t0: 0.05,
          t1: 0.97,
          hScale: () => 0.014 * Math.max(s, 0.55) * sp(1),
          gap: 0.1,
          decorate: (w) => {
            const c = lerpColor(HEAD_PAL.bract, 0.85);
            Object.assign(w, {
              ...flowerMeta,
              comp,
              color: c,
              hinge,
              appearStart: dTip - 0.35 + rnd() * 0.25,
              appearDur: 0.45,
              openStart: dTip + 2.6 + rnd() * 0.3,
              openDur: 1.8,
              sway: 1,
              aux: k,
            });
          },
        });
      }
      return;
    }

    // Ray petals: 2–4 lines across width, two sheets (front + back), plus outline chains
    const K = Math.round(clamp((2 * P.W) / sp(0.11 * Math.max(s, 0.5)), 2, 4));
    const sheets = isBud ? [0] : [0, 1];
    const rayOpenStart = dTip + 3.0 + rayOpenDelay * 4.0;
    for (const sheet of sheets) {
      const off = -0.024 * P.W;
      const Ss: GuideSurface = sheet
        ? (u, v, pose) => {
            const p = S(u, v, pose);
            const n = S(u + 1e-3, v, pose)
              .sub(S(u - 1e-3, v, pose))
              .cross(S(u, v + 1e-3, pose).sub(S(u, v - 1e-3, pose)))
              .normalize();
            return p.addScaledVector(n, off);
          }
        : S;

      for (let j = 0; j < K; j++) {
        const v0 = -1 + ((j + 0.5 + sheet * 0.5) * 2) / K;
        if (v0 >= 0.999) continue;
        layLine(ctx, {
          S: Ss,
          line: (t) => [t, v0],
          next: (t) => [t, v0 + 2 / K],
          t0: 0.03,
          t1: 0.985,
          fill: 1.4,
          minH: 0.007 * sp(1),
          maxH: 0.062 * Math.max(s, 0.55) * sp(1),
          gap: 0.16,
          decorate: (w) => {
            const u = w.tc;
            const tone = 0.04 + u * 0.82 + Math.abs(v0) * 0.06 + (rnd() - 0.5) * 0.08;
            const c = lerpColor(palette, tone);
            c.lerp(tint, tintAmt).multiplyScalar((0.62 + 0.38 * smooth(u, 0, 0.5)) * (sheet ? 0.6 : 1));
            Object.assign(w, {
              ...flowerMeta,
              comp,
              color: c,
              hinge,
              appearStart: dTip + 0.2 + u * 1.1 + rnd() * 0.15,
              appearDur: 0.5,
              openStart: rayOpenStart,
              openDur: 2.6,
              sway: 1,
              aux: k,
            });
          },
        });
      }
    }

    for (const side of [-1, 1]) {
      layLine(ctx, {
        S,
        line: (t) => [t, side * 0.975],
        t0: 0.04,
        t1: 0.995,
        hScale: () => 0.025 * Math.max(s, 0.55) * sp(1),
        gap: 0.14,
        decorate: (w) => {
          const u = w.tc;
          const c = lerpColor(HEAD_PAL.rayEdge, rnd() * 0.6 + 0.4 * u)
            .lerp(tint, tintAmt)
            .multiplyScalar(0.85);
          Object.assign(w, {
            ...flowerMeta,
            comp,
            color: c,
            hinge,
            appearStart: dTip + 0.2 + u * 1.1 + rnd() * 0.15,
            appearDur: 0.5,
            openStart: rayOpenStart,
            openDur: 2.6,
            sway: 1,
            aux: k,
          });
        },
      });
    }
  }

  /* ------------------------------------------------ involucre bracts (8 + 13) ---- */
  for (const [ring, n] of [
    [0, 8],
    [1, 13],
  ] as const) {
    for (let i = 0; i < n; i++) {
      const theta = (i / n) * Math.PI * 2 + ring * (Math.PI / n) + (rnd() - 0.5) * 0.08;
      const budLenMult = isBud ? 1.45 : 1.0;
      drawPetal(
        {
          theta,
          r0: (ring ? 0.46 : 0.5) * s * (isBud ? 0.72 : 1),
          L: ((ring ? 0.34 : 0.42) + rnd() * 0.06) * s * budLenMult,
          W: (ring ? 0.07 : 0.085) * s * (isBud ? 1.15 : 1),
          lift: (ring ? -0.03 : -0.08) * s,
          seed: rnd() * 6,
          shape: bractShape,
          phi: [isBud ? 4 : 6, 112 + rnd() * 12],
          bend: [isBud ? -12 : -8, 28],
          wrap: [0.95, 0.3],
          cup: [0.6, 0.3],
          roll: [0, 0],
        },
        COMP.BRACT,
        HEAD_PAL.bract,
        0.5,
        0
      );
    }
  }

  /* ------------------------------------------------ ray petals (21 + 13) ---- */
  for (const [whorl, n] of [
    [0, 21],
    [1, 13],
  ] as const) {
    for (let i = 0; i < n; i++) {
      const j = () => rnd() - 0.5;
      const theta = (i / n) * Math.PI * 2 + whorl * (Math.PI / n) + j() * 0.05;
      const subtleTwist = !isBud && rnd() < 0.2 ? (rnd() - 0.5) * 0.32 : 0;
      const rayLenScale = isBud ? 0.65 : 1.0;
      const rayR0Scale = isBud ? 0.68 : 1.0;
      const rayOpenDelay = clamp(
        0.06 + whorl * 0.16 + 0.48 * ((i / n + (whorl * 0.5) / n) % 1) + rnd() * 0.04,
        0,
        1
      );
      drawPetal(
        {
          theta,
          r0: (whorl ? 0.56 : 0.62) * s * rayR0Scale,
          L: (whorl ? 1.78 : 1.95) * (0.92 + rnd() * 0.16) * s * rayLenScale,
          W: (whorl ? 0.15 : 0.17) * (0.9 + rnd() * 0.2) * s * (isBud ? 0.85 : 1),
          lift: (whorl ? 0.05 : 0.0) * s,
          seed: rnd() * 6,
          shape: rayShape,
          phi: [isBud ? 2 + rnd() * 2 : 3 + rnd() * 3, 86 + whorl * -8 + j() * 10],
          bend: [isBud ? -(24 + rnd() * 6) : -(20 + rnd() * 8), 10 + rnd() * 10],
          wrap: [1.0, 0.04],
          cup: [0.5, 0.22],
          roll: [0, 0.08 + rnd() * 0.06],
          notch: !isBud,
          twist: subtleTwist,
        },
        COMP.RAY,
        HEAD_PAL.ray,
        0.6,
        rayOpenDelay
      );
    }
  }

  /* ------------------------------------------------ Fibonacci disc (21 + 13 arms) ---- */
  const R = (isBud ? 0.26 : 0.6) * s;
  const domeH = 0.17 * s;
  const btnR = 0.16 * s;
  const btnBump = 0.05 * s;
  const dome = (r: number) => {
    const baseDome = domeH * Math.pow(Math.max(0, 1 - (r / R) ** 2), 0.75);
    const button = r < btnR ? btnBump * Math.pow(1 - r / btnR, 2) : 0;
    return baseDome + button;
  };
  const discBaseS: GuideSurface = (r, ang) =>
    toWorld(v3(r * Math.cos(ang), 0.03 * s + dome(r), r * Math.sin(ang)));

  const discOffsetS = (offset: number): GuideSurface => (r, ang, pose) => {
    const p = discBaseS(r, ang, pose);
    if (!offset) return p;
    const dr = 1e-3 * s;
    const da = 1e-3 / Math.max(r / s, 0.05);
    const pr = discBaseS(r + dr, ang, pose).sub(discBaseS(Math.max(0, r - dr), ang, pose));
    const pa = discBaseS(r, ang + da, pose).sub(discBaseS(r, ang - da, pose));
    const n = pa.cross(pr).normalize();
    return p.addScaledVector(n, offset);
  };

  const wrapPi = (a: number) => {
    let x = (a + Math.PI) % (Math.PI * 2);
    if (x < 0) x += Math.PI * 2;
    return x - Math.PI;
  };

  const Ntot = isBud ? 240 : 600;
  const armLine = (F: number, j: number, dir: number, t: number): [number, number] => {
    const i = j + t * (Ntot - j);
    const stepDelta = Math.abs(wrapPi(F * GOLDEN)) * dir;
    return [R * Math.sqrt(i / Ntot), j * GOLDEN + ((i - j) / F) * stepDelta];
  };

  const discFamilies: Array<{ F: number; dir: number; off: number; mult: number; col: number }> = isBud
    ? [{ F: 13, dir: 1, off: 0, mult: 0.75, col: 0.9 }]
    : [
        { F: 21, dir: 1, off: 0, mult: 1.0, col: 1.0 },
        { F: 13, dir: -1, off: 0.008 * s, mult: 0.7, col: 0.85 },
      ];

  for (const fam of discFamilies) {
    const S = discOffsetS(fam.off);
    for (let j = 0; j < fam.F; j++) {
      layLine(ctx, {
        S,
        line: (t) => armLine(fam.F, j, fam.dir, t),
        next: (t) => {
          const [r, ang] = armLine(fam.F, j, fam.dir, t);
          return [r, ang + (Math.PI * 2) / fam.F];
        },
        t0: 0.04,
        t1: 0.995,
        fill: 1.35 * fam.mult,
        minH: 0.004 * sp(1),
        maxH: 0.034 * Math.max(s, 0.55) * fam.mult * sp(1),
        gap: 0.16,
        hScale: (t) => (0.45 + 0.55 * t) * 1.05 * sp(1),
        decorate: (w) => {
          const r = w.ab[0];
          const rn = clamp(r / R, 0, 1);
          const c = lerpColor(HEAD_PAL.disc, rn + (rnd() - 0.5) * 0.08).multiplyScalar(
            (0.82 + 0.18 * rn) * fam.col
          );
          Object.assign(w, {
            ...flowerMeta,
            comp: COMP.DISC,
            color: c,
            hinge: w.pose[1].P.clone(),
            appearStart: dTip + 5.0 + (1 - rn) * 3.0 + rnd() * 0.1,
            appearDur: 0.5,
            openStart: 0,
            openDur: 0,
            sway: 1,
          });
        },
      });
    }
  }

  if (!isBud) {
    // Central green-yellow button
    const arms = 5;
    const turns = 2.2;
    const S = discOffsetS(0.01 * s);
    for (let a = 0; a < arms; a++) {
      const a0 = (a / arms) * Math.PI * 2;
      layLine(ctx, {
        S,
        line: (t) => [btnR * t, a0 + turns * Math.PI * 2 * t],
        next: (t) => [btnR * t, a0 + (Math.PI * 2) / arms + turns * Math.PI * 2 * t],
        t0: 0.08,
        t1: 0.99,
        fill: 1.35,
        minH: 0.004 * sp(1),
        maxH: 0.017 * Math.max(s, 0.55) * sp(1),
        gap: 0.12,
        hScale: (t) => (0.45 + 0.55 * t) * 0.85 * sp(1),
        decorate: (w) => {
          const r = w.ab[0];
          const rn = clamp(r / R, 0, 1);
          const c = lerpColor(HEAD_PAL.disc, rn * 0.75 + (rnd() - 0.5) * 0.06).multiplyScalar(
            0.85 + 0.15 * rn
          );
          Object.assign(w, {
            ...flowerMeta,
            comp: COMP.DISC,
            color: c,
            hinge: w.pose[1].P.clone(),
            appearStart: dTip + 5.0 + (1 - rn) * 3.0 + rnd() * 0.1,
            appearDur: 0.5,
            openStart: 0,
            openDur: 0,
            sway: 1,
          });
        },
      });
    }
  }
}
