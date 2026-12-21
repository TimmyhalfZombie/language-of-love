import gsap from 'gsap';
import * as THREE from 'three';
import { bud, tip } from './growthSchedule';

export const DURATION = 30;

export interface DaisyUniforms {
  [key: string]: THREE.IUniform;
  uT: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uTip: THREE.IUniform<number[]>;
  uBud: THREE.IUniform<number[]>;
  uSway: THREE.IUniform<number>;
  uZoom: THREE.IUniform<number>;
  uDust: THREE.IUniform<number>;
  uScrollVel: THREE.IUniform<number>;
  uStemP: THREE.IUniform<THREE.Vector3[]>;
  uHeadBase: THREE.IUniform<THREE.Vector3[]>;
  uHeadAxis: THREE.IUniform<THREE.Vector3[]>;
}

export interface CameraState {
  radius: number;
  az: number;
  el: number;
  follow: number;
  ty: number;
}

export function syncGrowthUniforms(uniforms: DaisyUniforms): void {
  const T = uniforms.uT.value;
  const tips = uniforms.uTip.value;
  const buds = uniforms.uBud.value;
  for (let f = 0; f < 9; f++) {
    tips[f] = tip(f, T);
    buds[f] = bud(f, T);
  }
}

export function createGrowthTimeline(
  uniforms: DaisyUniforms,
  cam: CameraState,
  onComplete: () => void
): gsap.core.Timeline {
  uniforms.uT.value = 0;
  uniforms.uSway.value = 0;
  uniforms.uZoom.value = 0;
  uniforms.uDust.value = 0;
  syncGrowthUniforms(uniforms);

  Object.assign(cam, { radius: 6.5, az: 20, el: 10, follow: 1, ty: 1.2 });

  const tl = gsap.timeline({ onComplete });

  // Single master clock uT: 0 -> 30 s linearly, plus dust and gentle sway
  tl.to(uniforms.uT, { value: DURATION, duration: DURATION, ease: 'none' }, 0)
    .to(uniforms.uDust, { value: 1, duration: 2, ease: 'sine.out' }, 0)
    .to(uniforms.uSway, { value: 1, duration: 3, ease: 'sine.inOut' }, 18);

  // Camera choreography synchronized with the faster ordered growth
  tl.to(cam, { radius: 9.5, az: -35, el: 12, duration: 6, ease: 'sine.inOut' }, 0)
    .to(cam, { radius: 12, az: -120, el: 22, duration: 8, ease: 'sine.inOut' }, 6)
    .to(
      cam,
      { radius: 13, az: -215, el: 34, follow: 0.5, ty: 5.4, duration: 8, ease: 'sine.inOut' },
      14
    )
    .to(
      cam,
      { radius: 24, az: -295, el: 7, follow: 0, ty: 2.2, duration: 4, ease: 'sine.inOut' },
      22
    )
    .to(cam, { radius: 22, az: -340, el: 5, ty: 1.6, duration: 4, ease: 'sine.inOut' }, 26);

  return tl;
}

export function createTourTimeline(cam: CameraState): gsap.core.Timeline {
  const tourTl = gsap.timeline({ paused: true });

  tourTl
    .fromTo(
      cam,
      { radius: 22, az: -340, el: 5, ty: 1.6, follow: 0 },
      { radius: 13, az: 270, el: 18, ty: 4.8, follow: 0, duration: 1, ease: 'sine.inOut' }
    )
    .to(cam, { radius: 9, az: 320, el: 42, ty: 5.6, follow: 0, duration: 1, ease: 'sine.inOut' })
    .to(cam, { radius: 11, az: 380, el: 3, ty: 2.0, follow: 0, duration: 1, ease: 'sine.inOut' })
    .to(cam, { radius: 7, az: 430, el: 12, ty: 3.2, follow: 0, duration: 1, ease: 'sine.inOut' })
    .to(cam, { radius: 16, az: 480, el: 24, ty: 4.2, follow: 0, duration: 1, ease: 'sine.inOut' });

  return tourTl;
}
