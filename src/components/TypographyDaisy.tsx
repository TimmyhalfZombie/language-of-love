import { useEffect, useMemo, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { solidVertex, solidFragment, glowVertex, glowFragment } from '../shaders/wordShaders';
import type { TextAtlas } from '../utils/textAtlas';
import type { ClumpData } from '../utils/daisyCoordinates';
import type { DaisyUniforms } from '../animations/growthTimeline';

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
    const four = new Set(['iUV', 'iShape', 'iTime', 'iColor', 'iMeta', 'iFlower']);
    for (const [k, arr] of Object.entries(daisy.attributes)) {
      g.setAttribute(k, new THREE.InstancedBufferAttribute(arr as Float32Array, four.has(k) ? 4 : 3));
    }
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

  return (
    <group>
      <mesh geometry={geometry} material={solid} frustumCulled={false} renderOrder={1} />
      <mesh geometry={geometry} material={glow} frustumCulled={false} renderOrder={2} />
    </group>
  );
}
