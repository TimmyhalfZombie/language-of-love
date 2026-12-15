import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { ClumpData, PhraseInfo } from '../utils/daisyCoordinates';
import type { TextAtlas } from '../utils/textAtlas';
import {
  createGrowthTimeline,
  syncGrowthUniforms,
  type CameraState,
  type DaisyUniforms,
} from '../animations/growthTimeline';
import TypographyDaisy from './TypographyDaisy';
import ReflectiveFloor from './ReflectiveFloor';
import ParticleSystem from './ParticleSystem';
import CameraController from './CameraController';

interface ExperienceProps {
  atlas: TextAtlas;
  daisy: ClumpData;
  playId: number;
  unlocked: boolean;
  zoomedIn: boolean;
  onQuoteVisible: () => void;
  onOpeningComplete: () => void;
  onZoomChange: (zoomedIn: boolean) => void;
  onCaptionChange: (phrase: PhraseInfo | null) => void;
  onFirstInteract: () => void;
}

export default function Experience({
  atlas,
  daisy,
  playId,
  unlocked,
  zoomedIn,
  onQuoteVisible,
  onOpeningComplete,
  onZoomChange,
  onCaptionChange,
  onFirstInteract,
}: ExperienceProps) {
  const unlockedRef = useRef(false);
  const geometryRef = useRef<THREE.InstancedBufferGeometry | null>(null);
  const { gl } = useThree();

  // Ensure atlas anisotropy matches the active WebGLRenderer's maximum anisotropy
  useLayoutEffect(() => {
    const maxAniso = gl.capabilities.getMaxAnisotropy();
    if (atlas.texture.anisotropy !== maxAniso) {
      atlas.texture.anisotropy = maxAniso;
      atlas.texture.needsUpdate = true;
    }
  }, [gl, atlas]);

  const uniforms = useMemo<DaisyUniforms>(() => {
    const stemP: THREE.Vector3[] = [];
    for (const s of daisy.stems) {
      stemP.push(s.P0.clone(), s.P1.clone(), s.P2.clone(), s.P3.clone());
    }
    const headBase = daisy.headBases.map((b) => b.clone());
    const headAxis = daisy.headAxes.map((a) => a.clone());
    return {
      uT: { value: 0 },
      uTime: { value: 0 },
      uTip: { value: new Array(9).fill(0) },
      uBud: { value: new Array(9).fill(0) },
      uSway: { value: 0 },
      uZoom: { value: 0 },
      uDust: { value: 0 },
      uScrollVel: { value: 0 },
      uStemP: { value: stemP },
      uHeadBase: { value: headBase },
      uHeadAxis: { value: headAxis },
    };
  }, [daisy]);

  const cam = useRef<CameraState>({
    radius: 6.5,
    az: 20,
    el: 10,
    follow: 1,
    ty: 1.2,
  });

  useLayoutEffect(() => {
    unlockedRef.current = false;

    const unlockControls = () => {
      if (unlockedRef.current) return;
      unlockedRef.current = true;
      Object.assign(cam.current, { radius: 22, az: 228, el: 5, ty: 1.6, follow: 0 });
      onOpeningComplete();
    };

    const openingTl = createGrowthTimeline(uniforms, cam.current, unlockControls);
    openingTl.call(() => onQuoteVisible(), [], 27);

    const params = new URLSearchParams(window.location.search);
    const shouldSkip = playId === 0 && params.has('skip');
    const seekRaw = params.get('seek');
    const shouldPause = params.has('pause');

    if (shouldSkip) {
      openingTl.progress(1, true);
      syncGrowthUniforms(uniforms);
      onQuoteVisible();
      unlockControls();
    } else if (seekRaw !== null) {
      const seekSec = Number(seekRaw);
      if (Number.isFinite(seekSec)) {
        openingTl.seek(seekSec, true);
        syncGrowthUniforms(uniforms);
        if (seekSec >= 27) onQuoteVisible();
        if (seekSec >= 30) unlockControls();
      }
      if (shouldPause) {
        openingTl.pause();
      }
    } else if (shouldPause) {
      openingTl.pause();
    }

    return () => {
      openingTl.kill();
    };
  }, [uniforms, playId, onQuoteVisible, onOpeningComplete]);

  useFrame((_, dt) => {
    const clampedDt = Math.min(dt, 0.05);
    uniforms.uTime.value += clampedDt;
    syncGrowthUniforms(uniforms);
  });

  return (
    <>
      <color attach="background" args={['#04050a']} />
      <fogExp2 attach="fog" args={['#04050a', 0.024]} />

      <ambientLight color="#eef2ff" intensity={1.0} />
      <pointLight position={[3, 8, 5]} intensity={40} distance={30} color="#fff4e6" />
      <spotLight position={[-6, 10, -4]} angle={0.5} penumbra={1} intensity={55} color="#cfdcff" />

      <TypographyDaisy
        atlas={atlas}
        daisy={daisy}
        uniforms={uniforms}
        geometryRef={geometryRef}
      />
      <ReflectiveFloor />
      <ParticleSystem uniforms={uniforms} count={800} />
      <CameraController
        cam={cam.current}
        uniforms={uniforms}
        daisy={daisy}
        atlas={atlas}
        geometryRef={geometryRef}
        unlocked={unlocked}
        zoomedIn={zoomedIn}
        onZoomChange={onZoomChange}
        onCaptionChange={onCaptionChange}
        onFirstInteract={onFirstInteract}
      />

      <EffectComposer multisampling={4}>
        <Bloom
          mipmapBlur
          luminanceThreshold={0.95}
          luminanceSmoothing={0.15}
          intensity={0.22}
          radius={0.55}
        />
        <Vignette eskil={false} offset={0.3} darkness={0.62} />
      </EffectComposer>
    </>
  );
}
