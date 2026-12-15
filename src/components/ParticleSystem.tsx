import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { DaisyUniforms } from '../animations/growthTimeline';

interface ParticleSystemProps {
  uniforms: DaisyUniforms;
  count?: number;
}

/** Fine, slow, pollen-like motes in the air — light motes only, never words. */
export default function ParticleSystem({ uniforms, count = 800 }: ParticleSystemProps) {
  const dustShift = useRef({ value: 0 });

  const [geometry, material] = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.pow(Math.random(), 0.7) * 16;
      pos.set([Math.cos(a) * r, Math.random() * 13, Math.sin(a) * r], i * 3);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uDust: uniforms.uDust,
        uScrollVel: uniforms.uScrollVel,
        uDustShift: dustShift.current,
        uPx: { value: Math.min(window.devicePixelRatio, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float seed;
        uniform float uTime, uDust, uScrollVel, uDustShift, uPx;
        varying float vA;
        varying float vS;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * (0.05 + seed * 0.08) + uDustShift, 13.0);
          p.x += sin(uTime * 0.21 + seed * 40.0) * 0.35;
          p.z += cos(uTime * 0.17 + seed * 23.0) * 0.35;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = (1.2 + seed * 2.4) * uPx * (9.0 / max(0.05, -mv.z)) * (1.0 + abs(uScrollVel) * 0.01);
          float camFade = smoothstep(0.25, 1.2, length(cameraPosition - p));
          vA = uDust * camFade * (0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.7 + seed) + seed * 60.0), 2.0)) * smoothstep(0.0, 1.0, p.y);
          vS = seed;
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        varying float vA;
        varying float vS;
        void main() {
          #include <logdepthbuf_fragment>
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA * 0.5;
          vec3 c = mix(vec3(1.0, 0.92, 0.62), vec3(0.88, 0.93, 1.0), vS);
          gl_FragColor = vec4(c * a, 1.0);
        }
      `,
    });
    return [g, m];
  }, [count, uniforms]);

  useFrame((_, dt) => {
    dustShift.current.value += Math.abs(uniforms.uScrollVel.value) * 0.02 * Math.min(dt, 0.05);
  });

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
