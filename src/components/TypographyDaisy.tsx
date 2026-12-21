import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { solidVertex, solidFragment, glowVertex, glowFragment } from '../shaders/wordShaders';
import type { TextAtlas } from '../utils/textAtlas';
import type { ClumpData } from '../utils/daisyCoordinates';
import type { DaisyUniforms } from '../animations/growthTimeline';
import { getPetals } from '../utils/petals';

const FOUR = new Set(['iUV', 'iShape', 'iTime', 'iColor', 'iMeta', 'iFlower']);
// every third of the baby-daisy ring ("seeds": ~36 little flowers) is drawn with about this
// many sentences, whatever its source disc
const SPROUT_SENTENCES = 15000;

interface TypographyDaisyProps {
  atlas: TextAtlas;
  daisy: ClumpData;
  uniforms: DaisyUniforms;
  geometryRef?: MutableRefObject<THREE.InstancedBufferGeometry | null>;
}

/**
 * The whole 9-daisy clump — stems, leaf bed, stem leaves, bracts, ray petals and Fibonacci discs —
 * is one InstancedBufferGeometry of sentence quads, drawn in two passes. No plant mesh exists.
 */
export default function TypographyDaisy({
  atlas,
  daisy,
  uniforms,
  geometryRef,
}: TypographyDaisyProps) {
  const geometry = useMemo(() => {
    const base = new THREE.PlaneGeometry(1, 1, 8, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    for (const [k, arr] of Object.entries(daisy.attributes)) {
      g.setAttribute(k, new THREE.InstancedBufferAttribute(arr as Float32Array, FOUR.has(k) ? 4 : 3));
    }
    // which petal each ray sentence belongs to ("loves me, loves me not"), packed into the
    // unused iMeta.y (WebGL allows only 16 vertex attributes, all already in use)
    const petalOf = getPetals(daisy).petalOf;
    const meta = daisy.attributes.iMeta;
    for (let i = 0; i < daisy.count; i++) meta[i * 4 + 1] = petalOf[i] + 1;
    g.instanceCount = daisy.count;
    base.dispose();
    return g;
  }, [daisy]);

  useEffect(() => {
    if (geometryRef) geometryRef.current = geometry;
    return () => {
      if (geometryRef && geometryRef.current === geometry) {
        geometryRef.current = null;
      }
    };
  }, [geometry, geometryRef]);

  // 4. seeds: one extra pass per sprout slot draws that flower's disc florets as pollen
  // flying out and settling into a tiny daisy on the ground (see uSproutSlot in wordShaders)
  const sproutMaterials = useMemo(() => {
    const base = {
      ...uniforms,
      uMap: { value: atlas.texture },
      uAtlasSize: { value: new THREE.Vector2(atlas.canvas.width, atlas.canvas.height) },
    };
    return Array.from({ length: 12 }, (_, k) =>
      new THREE.ShaderMaterial({
        uniforms: { ...base, uSproutSlot: { value: k } },
        vertexShader: solidVertex,
        fragmentShader: solidFragment,
        side: THREE.DoubleSide,
        alphaToCoverage: true,
        transparent: false,
        depthWrite: true,
      })
    );
  }, [uniforms, atlas]);
  const sproutMeshes = useRef<Array<THREE.Mesh | null>>([]);

  // a sprout's own geometry: one flower's disc florets, copied so there are always about
  // SPROUT_SENTENCES of them (iMeta.y = copy index, so each copy lands somewhere else)
  const sproutGeos = useMemo(() => new Map<number, THREE.InstancedBufferGeometry>(), [daisy]);
  const sproutGeometry = (fi: number): THREE.InstancedBufferGeometry => {
    const hit = sproutGeos.get(fi);
    if (hit) return hit;
    const A = daisy.attributes;
    const ids: number[] = [];
    for (let i = 0; i < daisy.count; i++) {
      if (Math.round(A.iMeta[i * 4]) === 2 && Math.round(A.iFlower[i * 4]) === fi) ids.push(i);
    }
    const copies = Math.min(100, Math.max(1, Math.ceil(SPROUT_SENTENCES / Math.max(1, ids.length))));
    const n = ids.length * copies;
    const base = new THREE.PlaneGeometry(1, 1, 8, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    for (const [k, arr] of Object.entries(A)) {
      const size = FOUR.has(k) ? 4 : 3;
      const src = arr as Float32Array;
      const out = new Float32Array(n * size);
      let j = 0;
      for (let c = 0; c < copies; c++) {
        for (const i of ids) {
          for (let q = 0; q < size; q++) out[j * size + q] = src[i * size + q];
          if (k === 'iMeta') out[j * 4 + 1] = c;
          j++;
        }
      }
      g.setAttribute(k, new THREE.InstancedBufferAttribute(out, size));
    }
    g.instanceCount = n;
    sproutGeos.set(fi, g);
    return g;
  };
  useEffect(() => () => sproutGeos.forEach((g) => g.dispose()), [sproutGeos]);

  // draw a sprout pass only while its slot holds a sprout (or one still withering)
  useFrame(() => {
    const slots = uniforms.uSproutA.value as THREE.Vector4[];
    const now = uniforms.uTime.value as number;
    for (let k = 0; k < 12; k++) {
      const m = sproutMeshes.current[k];
      if (!m) continue;
      m.visible = slots[k].w >= 0 && now - slots[k].y < 2;
      if (m.visible && m.userData.flower !== slots[k].w) {
        m.geometry = sproutGeometry(slots[k].w);
        m.userData.flower = slots[k].w;
      }
    }
  });

  const [solid, glow] = useMemo(() => {
    const u = {
      ...uniforms,
      uMap: { value: atlas.texture },
      uAtlasSize: { value: new THREE.Vector2(atlas.canvas.width, atlas.canvas.height) },
    };
    return [
      new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: solidVertex,
        fragmentShader: solidFragment,
        side: THREE.DoubleSide,
        alphaToCoverage: true,
        transparent: false,
        depthWrite: true,
      }),
      new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: glowVertex,
        fragmentShader: glowFragment,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ];
  }, [uniforms, atlas]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      solid.dispose();
      glow.dispose();
    };
  }, [geometry, solid, glow]);
  useEffect(() => () => sproutMaterials.forEach((m) => m.dispose()), [sproutMaterials]);

  return (
    <group>
      <mesh geometry={geometry} material={solid} frustumCulled={false} renderOrder={1} />
      <mesh geometry={geometry} material={glow} frustumCulled={false} renderOrder={2} />
      {sproutMaterials.map((m, k) => (
        <mesh
          key={k}
          ref={(el) => {
            sproutMeshes.current[k] = el;
          }}
          geometry={geometry}
          material={m}
          frustumCulled={false}
          renderOrder={1}
          visible={false}
        />
      ))}
    </group>
  );
}
