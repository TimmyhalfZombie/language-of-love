import { useMemo } from 'react';
import * as THREE from 'three';
import { MeshReflectorMaterial } from '@react-three/drei';

// soft noise used to ripple the reflection very slightly, like polished lacquer
function useNoiseTexture() {
  return useMemo(() => {
    const s = 128;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d')!;
    const img = g.createImageData(s, s);
    for (let i = 0; i < s * s; i++) {
      const v = 110 + Math.random() * 40;
      img.data.set([v, v, v, 255], i * 4);
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 6);
    return t;
  }, []);
}

function useShadowTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, 'rgba(0,0,0,0.85)');
    grd.addColorStop(0.35, 'rgba(0,0,0,0.45)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }, []);
}

/** Glossy black planar mirror with soft contact shadows. */
export default function ReflectiveFloor() {
  const noise = useNoiseTexture();
  const shadow = useShadowTexture();
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={0}>
        <planeGeometry args={[400, 400]} />
        <MeshReflectorMaterial
          resolution={1024}
          blur={[160, 40]}
          mixBlur={0.25}
          mixStrength={58}
          mixContrast={1.05}
          mirror={0.97}
          depthScale={0.35}
          minDepthThreshold={0.35}
          maxDepthThreshold={1.6}
          distortion={0.06}
          distortionMap={noise}
          color="#101318"
          metalness={0}
          roughness={0.75}
        />
      </mesh>
      {/* contact shadows: tight under the leaf bed, broad and faint under the clump */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, 0]} renderOrder={0}>
        <planeGeometry args={[3.4, 3.4]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0.05, 0.003, -0.2]} renderOrder={0}>
        <planeGeometry args={[11, 11]} />
        <meshBasicMaterial map={shadow} transparent opacity={0.45} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
