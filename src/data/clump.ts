import * as THREE from 'three';

export type FlowerKind = 'open' | 'half' | 'bud' | 'nod';

export interface FlowerSpec {
  id: number;
  base: [number, number];
  top: [number, number, number];
  face: [number, number, number];
  scale: number;
  delay: number;
  bloomMax: number;
  kind: FlowerKind;
}

const RAW_FLOWERS: FlowerSpec[] = [
  { id: 0, base: [0.0, 0.0], top: [0.25, 6.2, 0.15], face: [0.15, 0.75, 0.65], scale: 1.0, delay: 0.0, bloomMax: 1.0, kind: 'open' },
  { id: 1, base: [0.55, -0.35], top: [1.75, 5.5, -0.3], face: [0.45, 0.8, 0.4], scale: 0.92, delay: 0.05, bloomMax: 1.0, kind: 'open' },
  { id: 2, base: [-0.5, 0.25], top: [-1.85, 4.7, 0.65], face: [-0.35, 0.7, 0.6], scale: 0.86, delay: 0.1, bloomMax: 1.0, kind: 'open' },
  { id: 3, base: [0.3, -0.8], top: [0.85, 7.1, -1.9], face: [0.05, 0.85, 0.5], scale: 0.8, delay: 0.15, bloomMax: 1.0, kind: 'open' },
  { id: 4, base: [-0.3, -0.7], top: [-1.15, 6.6, -1.75], face: [-0.2, 0.8, 0.55], scale: 0.78, delay: 0.19, bloomMax: 1.0, kind: 'open' },
  { id: 5, base: [0.85, 0.3], top: [2.95, 4.1, 0.95], face: [0.95, 0.3, 0.1], scale: 0.72, delay: 0.23, bloomMax: 1.0, kind: 'open' }, // seen in profile
  { id: 6, base: [-0.75, -0.2], top: [-2.9, 5.6, -0.4], face: [-0.3, 0.9, 0.3], scale: 0.7, delay: 0.26, bloomMax: 0.55, kind: 'half' },
  { id: 7, base: [1.0, -0.55], top: [3.6, 7.3, -1.2], face: [0.0, 1.0, 0.0], scale: 0.62, delay: 0.08, bloomMax: 0.0, kind: 'bud' },
  { id: 8, base: [-0.95, 0.45], top: [-3.3, 5.0, 0.9], face: [-0.55, -0.75, 0.35], scale: 0.62, delay: 0.12, bloomMax: 0.0, kind: 'nod' }, // nodding bud
];

function resolveHeadSpacing(specs: FlowerSpec[]): FlowerSpec[] {
  const flowers = specs.map((f) => ({
    ...f,
    base: [...f.base] as [number, number],
    top: [...f.top] as [number, number, number],
    face: [...f.face] as [number, number, number],
  }));

  for (let i = 0; i < flowers.length; i++) {
    for (let j = i + 1; j < flowers.length; j++) {
      const a = flowers[i];
      const b = flowers[j];
      const minDist = 1.9 * Math.max(a.scale, b.scale);
      const dx = b.top[0] - a.top[0];
      const dy = b.top[1] - a.top[1];
      const dz = b.top[2] - a.top[2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist < minDist) {
        const horizSq = minDist * minDist - dy * dy;
        const neededHoriz = horizSq > 0 ? Math.sqrt(horizSq) : minDist;
        let nx = b.top[0] - a.top[0];
        let nz = b.top[2] - a.top[2];
        const hDist = Math.hypot(nx, nz);
        if (hDist < 1e-4) {
          nx = b.top[0] || 1;
          nz = b.top[2] || 0;
        }
        const scale = neededHoriz / Math.max(Math.hypot(nx, nz), 1e-4);
        const newX = a.top[0] + nx * scale;
        const newZ = a.top[2] + nz * scale;
        const shift = Math.hypot(newX - b.top[0], newZ - b.top[2]);
        b.top[0] = Number(newX.toFixed(4));
        b.top[2] = Number(newZ.toFixed(4));
        console.info(
          `[clump] nudged flower ${b.id} outward along XZ by ${shift.toFixed(3)} to clear flower ${a.id} (min ${minDist.toFixed(2)})`
        );
      }
    }
  }

  return flowers;
}

export const FLOWERS: FlowerSpec[] = resolveHeadSpacing(RAW_FLOWERS);

export interface FlowerStemPoints {
  P0: THREE.Vector3;
  P1: THREE.Vector3;
  P2: THREE.Vector3;
  P3: THREE.Vector3;
}

export function getFlowerStem(f: FlowerSpec): FlowerStemPoints {
  const P0 = new THREE.Vector3(f.base[0], 0, f.base[1]);
  const P3 = new THREE.Vector3(f.top[0], f.top[1], f.top[2]);
  const h = f.top[1];
  const lean = new THREE.Vector3(f.top[0] - f.base[0], 0, f.top[2] - f.base[1]);

  if (f.kind === 'nod') {
    const P1 = P0.clone().add(new THREE.Vector3(0, 0.55 * h, 0));
    const P2 = new THREE.Vector3(
      f.top[0] - 0.15 * lean.x,
      f.top[1] + 0.9,
      f.top[2] - 0.15 * lean.z
    );
    return { P0, P1, P2, P3 };
  }

  const faceN = new THREE.Vector3(f.face[0], f.face[1], f.face[2]).normalize();
  const faceAxis = faceN.clone().lerp(new THREE.Vector3(0, 1, 0), 0.45).normalize();
  const P1 = P0.clone()
    .add(new THREE.Vector3(0, 0.38 * h, 0))
    .addScaledVector(lean, 0.25);
  const P2 = P3.clone()
    .addScaledVector(faceAxis, -0.3 * h)
    .addScaledVector(lean, 0.15);
  return { P0, P1, P2, P3 };
}
