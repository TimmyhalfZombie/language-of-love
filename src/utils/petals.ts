import * as THREE from 'three';
import type { ClumpData } from './daisyCoordinates';

/**
 * "Loves me, loves me not": every ray petal can be plucked on its own.
 *
 * Each ray sentence gets a petal number (flower * PETALS_MAX + petal), stored as the iPetal
 * instance attribute. A small float texture (PETALS_MAX x 9, one texel per petal) holds each
 * petal's state, read by the word shader:
 *   R = uTime when it was plucked (-100: still on the flower)
 *   G = its glow: +1 warm "loves me", -1 cool "loves me not"
 *   B = uTime when it starts growing back (1e6: not scheduled)
 */
export const PETALS_MAX = 40;
const FLOWERS = 9;
const COMP_RAY = 3;
const NOT_PLUCKED = -100;
const NEVER = 1e6;
// once a daisy is bare, its petals start growing back this long after the last pluck
const REGROW_AFTER_BARE = 2.8;
// a partly plucked daisy regrows if nobody plucks it for this long
const REGROW_AFTER_IDLE = 25;
const REGROW_STAGGER = 0.03;
const REGROW_DUR = 1.3;
// a plucked petal has finished falling and faded by then (must match the shader)
const FALL_DUR = 2.7;

export interface PetalInfo {
  /** per instance: flower * PETALS_MAX + petal, or -1 for anything that is not a ray petal */
  petalOf: Float32Array;
  /** number of petals per flower */
  counts: number[];
}

const cache = new WeakMap<ClumpData, PetalInfo>();

/** Group every flower's ray sentences into petals (sentences of one petal share a hinge). */
export function getPetals(daisy: ClumpData): PetalInfo {
  const hit = cache.get(daisy);
  if (hit) return hit;
  const A = daisy.attributes;
  const petalOf = new Float32Array(daisy.count).fill(-1);
  const counts = new Array(FLOWERS).fill(0);
  const maps = Array.from({ length: FLOWERS }, () => new Map<string, number>());
  for (let i = 0; i < daisy.count; i++) {
    if (Math.round(A.iMeta[i * 4]) !== COMP_RAY) continue;
    const fi = Math.round(A.iFlower[i * 4]);
    if (fi < 0 || fi >= FLOWERS) continue;
    const key = `${A.iHinge[i * 3].toFixed(4)},${A.iHinge[i * 3 + 1].toFixed(4)},${A.iHinge[i * 3 + 2].toFixed(4)}`;
    let k = maps[fi].get(key);
    if (k === undefined) {
      if (counts[fi] >= PETALS_MAX) continue;
      k = counts[fi] as number;
      maps[fi].set(key, k);
      counts[fi]++;
    }
    petalOf[i] = fi * PETALS_MAX + (k as number);
  }
  const info = { petalOf, counts };
  cache.set(daisy, info);
  return info;
}

export function createPetalTexture(): THREE.DataTexture {
  const data = new Float32Array(PETALS_MAX * FLOWERS * 4);
  for (let i = 0; i < PETALS_MAX * FLOWERS; i++) {
    data[i * 4] = NOT_PLUCKED;
    data[i * 4 + 2] = NEVER;
  }
  const tex = new THREE.DataTexture(data, PETALS_MAX, FLOWERS, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Pluck bookkeeping on the CPU side; writes into the petal texture. */
export class PetalState {
  private plucked = new Array(FLOWERS).fill(0);
  private lastPluck = new Array(FLOWERS).fill(-NEVER);
  private regrowEnd = new Array(FLOWERS).fill(-1); // >= 0 while a regrowth is scheduled
  private tex: THREE.DataTexture;
  private info: PetalInfo;

  constructor(tex: THREE.DataTexture, info: PetalInfo) {
    this.tex = tex;
    this.info = info;
  }

  private get data(): Float32Array {
    return this.tex.image.data as Float32Array;
  }

  /** Pluck one petal (the one clicked). Returns false if it is already gone. */
  pluck(petal: number, now: number): boolean {
    const fi = Math.floor(petal / PETALS_MAX);
    if (this.regrowEnd[fi] >= 0) return false; // growing back: wait until it is whole
    const d = this.data;
    if (d[petal * 4] > NOT_PLUCKED / 2) return false;
    const n = this.info.counts[fi];
    const k = this.plucked[fi];
    // count so the very last petal is always "loves me"
    d[petal * 4] = now;
    d[petal * 4 + 1] = (n - 1 - k) % 2 === 0 ? 1 : -1;
    this.plucked[fi] = k + 1;
    this.lastPluck[fi] = now;
    if (this.plucked[fi] >= n) this.scheduleRegrow(fi, now + REGROW_AFTER_BARE);
    this.tex.needsUpdate = true;
    return true;
  }

  private scheduleRegrow(fi: number, start: number): void {
    const d = this.data;
    let order = 0;
    let end = start;
    for (let k = 0; k < this.info.counts[fi]; k++) {
      const i = (fi * PETALS_MAX + k) * 4;
      if (d[i] <= NOT_PLUCKED / 2) continue;
      // never before the petal has finished falling
      const b = Math.max(start + order * REGROW_STAGGER, d[i] + FALL_DUR);
      d[i + 2] = b;
      end = Math.max(end, b + REGROW_DUR);
      order++;
    }
    this.regrowEnd[fi] = end;
    this.tex.needsUpdate = true;
  }

  /** Call every frame: idle regrowth, and reset petals once they have grown back. */
  tick(now: number): void {
    const d = this.data;
    for (let fi = 0; fi < FLOWERS; fi++) {
      if (this.plucked[fi] === 0) continue;
      if (this.regrowEnd[fi] < 0) {
        if (now - this.lastPluck[fi] > REGROW_AFTER_IDLE) this.scheduleRegrow(fi, now);
        continue;
      }
      if (now > this.regrowEnd[fi] + 0.1) {
        for (let k = 0; k < this.info.counts[fi]; k++) {
          const i = (fi * PETALS_MAX + k) * 4;
          d[i] = NOT_PLUCKED;
          d[i + 1] = 0;
          d[i + 2] = NEVER;
        }
        this.plucked[fi] = 0;
        this.regrowEnd[fi] = -1;
        this.tex.needsUpdate = true;
      }
    }
  }
}
