// Generic machinery for "drawing with sentences":
// a surface S(a, b, pose) -> world point is only a positioning guide (never rendered);
// sentences are laid end to end along lines on it, each with its own 3D frame and bend.
import * as THREE from 'three';
import type { AtlasEntry } from './textAtlas';

export const v3 = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const COMP = { STEM: 0, LEAF: 1, DISC: 2, RAY: 3, BRACT: 4 } as const;

export function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shuffled rotation through every language, so all cultures appear evenly everywhere. */
export class Picker {
  entries: AtlasEntry[];
  rnd: () => number;
  bag: AtlasEntry[];

  constructor(entries: AtlasEntry[], rnd: () => number) {
    this.entries = entries;
    this.rnd = rnd;
    this.bag = [];
  }

  refill(): void {
    const b = this.entries.slice();
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1));
      [b[i], b[j]] = [b[j], b[i]];
    }
    this.bag.push(...b);
  }

  next(maxAspect = Infinity): AtlasEntry | null {
    if (this.bag.length < 24) this.refill();
    for (let i = 0; i < 24; i++) {
      if (this.bag[i].aspect <= maxAspect) return this.bag.splice(i, 1)[0];
    }
    return null;
  }
}

export const lerpColor = (stops: Array<[number, string]>, t: number): THREE.Color => {
  t = THREE.MathUtils.clamp(t, 0, 1);
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1];
      const [t1, c1] = stops[i];
      return new THREE.Color(c0).lerp(new THREE.Color(c1), (t - t0) / (t1 - t0));
    }
  }
  return new THREE.Color(stops[stops.length - 1][1]);
};

export type GuideSurface = (a: number, b: number, pose: number) => THREE.Vector3;
export type ParamLine = (t: number) => [number, number];

export interface WordPose {
  P: THREE.Vector3;
  T: THREE.Vector3;
  N: THREE.Vector3;
  cx: number;
  cy: number;
  len: number;
}

export interface WordRecord {
  pose: WordPose[];
  h: number;
  ph: AtlasEntry;
  tc: number;
  ab: [number, number];
  comp: number;
  color: THREE.Color;
  hinge: THREE.Vector3;
  appearStart: number;
  appearDur: number;
  openStart: number;
  openDur: number;
  sway?: number;
  aux?: number;
  flowerIndex?: number;
  flowerDelay?: number;
  bloomMax?: number;
  swayPhase?: number;
  stemLeafParam?: number;
}

export interface PlacementContext {
  rnd: () => number;
  picker: Picker;
  out: WordRecord[];
}

export interface LayLineOptions {
  S: GuideSurface;
  line: ParamLine;
  next?: ParamLine;
  t0: number;
  t1: number;
  fill?: number;
  minH?: number;
  maxH?: number;
  gap?: number;
  hScale?: (t: number) => number;
  decorate: (w: WordRecord) => void;
}

const E = 1e-3;

/**
 * Lay sentences along one line of a surface.
 *  line(t) -> [a, b] in surface parameters; next(t) -> the neighbouring line (sets sentence height)
 *  or hScale(t) -> explicit height in world units.
 */
export function layLine(
  ctx: PlacementContext,
  {
    S,
    line,
    next,
    t0,
    t1,
    fill = 1.3,
    minH = 0.012,
    maxH = 1,
    gap = 0.2,
    hScale = () => 1,
    decorate,
  }: LayLineOptions
): void {
  const { picker, rnd } = ctx;
  const at = (t: number, pose = 1) => S(...line(t), pose);
  const speed = (t: number) => at(t).distanceTo(at(t + E)) / E;
  const heightAt = (t: number) => {
    if (!next) return hScale(t);
    const P = at(t);
    const T = at(t + E).sub(at(t - E)).normalize();
    const d = S(...next(t), 1).sub(P);
    d.addScaledVector(T, -d.dot(T));
    return Math.min(maxH, d.length() * fill * hScale(t));
  };
  let t = t0 + rnd() * 0.05 * (t1 - t0);
  let guard = 0;
  while (t < t1 && guard++ < 500) {
    const sp = speed(t);
    if (sp < 1e-5) break;
    const h = heightAt(t) * (0.84 + rnd() * 0.3);
    if (h < minH) {
      t += (minH * 2.5) / sp;
      continue;
    }
    const ph = picker.next(((t1 - t) * sp) / h);
    if (!ph) break;
    const len = ph.aspect * h;
    let dt = len / sp;
    dt = len / speed(t + dt / 2);
    if (t + dt > t1) break;
    pushWord(ctx, { S, line, ta: t, tb: t + dt, h, ph, decorate });
    t += dt + (gap * h) / sp;
  }
}

export function pushWord(
  ctx: PlacementContext,
  {
    S,
    line,
    ta,
    tb,
    h,
    ph,
    decorate,
  }: {
    S: GuideSurface;
    line: ParamLine;
    ta: number;
    tb: number;
    h: number;
    ph: AtlasEntry;
    decorate: (w: WordRecord) => void;
  }
): void {
  const tc = (ta + tb) / 2;
  const [ac, bc] = line(tc);
  const poses: WordPose[] = [0, 1].map((pose) => {
    const Pa = S(...line(ta), pose);
    const Pb = S(...line(tb), pose);
    const P = S(ac, bc, pose);
    const Su = S(ac + E, bc, pose).sub(S(ac - E, bc, pose)).multiplyScalar(1 / (2 * E));
    const Sv = S(ac, bc + E, pose).sub(S(ac, bc - E, pose)).multiplyScalar(1 / (2 * E));
    const T = Pb.clone().sub(Pa).normalize();
    if (!isFinite(T.x) || T.lengthSq() < 0.5) T.set(1, 0, 0);
    const N = Su.clone().cross(Sv);
    if (N.lengthSq() < 1e-14) N.set(0, 0, 1);
    N.normalize().addScaledVector(T, -N.dot(T)).normalize();
    // bend along the reading direction and across the glyph height so text hugs the surface
    const cx = N.dot(Pa.clone().add(Pb).multiplyScalar(0.5).sub(P));
    const qa = Sv.dot(T);
    const qb = -Su.dot(T);
    const Wq = Su.clone().multiplyScalar(qa).addScaledVector(Sv, qb);
    let cy = 0;
    if (Wq.length() > 1e-9) {
      const s = h / 2 / Wq.length();
      const Pl = S(ac + qa * s, bc + qb * s, pose);
      const Pr = S(ac - qa * s, bc - qb * s, pose);
      cy = N.dot(Pl.add(Pr).multiplyScalar(0.5).sub(P));
    }
    return { P, T, N, cx, cy, len: Pa.distanceTo(Pb) };
  });
  const w: WordRecord = {
    pose: poses,
    h,
    ph,
    tc,
    ab: [ac, bc],
    comp: 0,
    color: new THREE.Color('#ffffff'),
    hinge: new THREE.Vector3(),
    appearStart: 0,
    appearDur: 0.45,
    openStart: 0,
    openDur: 0,
  };
  decorate(w);
  ctx.out.push(w);
}

export interface PackedAttributes {
  iPos0: Float32Array;
  iPos1: Float32Array;
  iTan0: Float32Array;
  iTan1: Float32Array;
  iNrm0: Float32Array;
  iNrm1: Float32Array;
  iHinge: Float32Array;
  iUV: Float32Array;
  iShape: Float32Array;
  iTime: Float32Array;
  iColor: Float32Array;
  iMeta: Float32Array;
  iFlower: Float32Array;
}

/** Flatten sentence records into GPU instance attributes. */
export function pack(words: WordRecord[], rnd: () => number): PackedAttributes {
  const n = words.length;
  const A = (k: number) => new Float32Array(n * k);
  const at: PackedAttributes = {
    iPos0: A(3),
    iPos1: A(3),
    iTan0: A(3),
    iTan1: A(3),
    iNrm0: A(3),
    iNrm1: A(3),
    iHinge: A(3),
    iUV: A(4),
    iShape: A(4),
    iTime: A(4),
    iColor: A(4),
    iMeta: A(4),
    iFlower: A(4),
  };
  words.forEach((w, i) => {
    const [p0, p1] = w.pose;
    p0.P.toArray(at.iPos0, i * 3);
    p1.P.toArray(at.iPos1, i * 3);
    p0.T.toArray(at.iTan0, i * 3);
    p1.T.toArray(at.iTan1, i * 3);
    p0.N.toArray(at.iNrm0, i * 3);
    p1.N.toArray(at.iNrm1, i * 3);
    w.hinge.toArray(at.iHinge, i * 3);
    at.iUV.set(w.ph.uv, i * 4);
    at.iShape.set([p1.len, w.h, p1.cx, p1.cy], i * 4);
    at.iTime.set([w.appearStart, w.appearDur, w.openStart, w.openDur], i * 4);
    at.iColor.set([w.color.r, w.color.g, w.color.b, rnd()], i * 4);
    at.iMeta.set([w.comp, 0, w.sway ?? 0, w.aux ?? 0], i * 4);
    at.iFlower.set(
      [w.flowerIndex ?? -1, w.flowerDelay ?? 0, w.bloomMax ?? 1, w.swayPhase ?? 0],
      i * 4
    );
  });
  return at;
}
