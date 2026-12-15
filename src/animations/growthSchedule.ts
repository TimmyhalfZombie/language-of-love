// Shared per-flower growth curves and inverse timing helpers.
// Used both to precompute every sentence's appearance schedule in JS and to drive
// uTip[9] / uBud[9] every frame so heads are always locked to their stem tips.

export const S = [0.0, 0.25, 0.45, 0.7, 0.9, 1.1, 1.3, 0.35, 0.6] as const; // index = flower id

export const STEM_START = 0.6;
export const STEM_DUR = 4.2;

export const easeInOutCubic = (x: number): number =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

export const sm = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const tip = (f: number, T: number): number =>
  easeInOutCubic(Math.min(1, Math.max(0, (T - S[f] - STEM_START) / STEM_DUR)));

export const tipDone = (f: number): number => S[f] + STEM_START + STEM_DUR; // ≈ 4.8 – 6.1 s

export const bud = (f: number, T: number): number => {
  const d = tipDone(f);
  return (
    0.2 * sm(d - 0.5, d + 0.3, T) +
    0.18 * sm(d + 0.3, d + 1.8, T) +
    0.62 * sm(d + 2.4, d + 6.5, T)
  );
};

/**
 * Numerical inverse of tip(f, T) = t via 64-step bisection on [S[f] + STEM_START, tipDone(f)].
 */
export const timeTipReaches = (f: number, t: number): number => {
  const clamped = Math.min(1, Math.max(0, t));
  let lo = S[f] + STEM_START;
  let hi = tipDone(f);
  for (let i = 0; i < 64; i++) {
    const mid = 0.5 * (lo + hi);
    if (tip(f, mid) < clamped) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
};
