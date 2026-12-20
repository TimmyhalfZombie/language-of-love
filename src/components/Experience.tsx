import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { ClumpData } from '../utils/daisyCoordinates';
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
import type { SeedWord } from './LoadingWords';

const MAX_SEEDS = 32; // must match uSeedInst[32] in wordShaders
// loading words become stem/leaf sentences that land in this window, so each one has a
// long, slow, visible flight (seconds) from where the word was into the flower
const SEED_LAND_MIN = 2.2;
const SEED_LAND_MAX = 5.5;

interface ExperienceProps {
  atlas: TextAtlas;
  daisy: ClumpData;
  playId: number;
  unlocked: boolean;
  zoomedIn: boolean;
  onQuoteVisible: () => void;
  onOpeningComplete: () => void;
  onZoomChange: (zoomedIn: boolean) => void;
  onFirstInteract: () => void;
  /** called once the scene has rendered its first frames (shaders compiled, scene warm) */
  onSceneReady?: () => void;
  /** when true (and the scene is warm) the loading words are handed off and the opening starts */
  startSignal?: boolean;
  /** measures the floating loading words exactly as they are on screen */
  collectSeeds?: () => SeedWord[];
  /** called in the frame the 3D sentences first render in the words' place */
  onSeedsTaken?: () => void;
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
  onFirstInteract,
  onSceneReady,
  startSignal = true,
  collectSeeds,
  onSeedsTaken,
}: ExperienceProps) {
  const unlockedRef = useRef(false);
  // Seamless start: hold the opening at 0 until the first frames have rendered (the first one
  // compiles every shader and stalls) and the loading backdrop has dissolved; then, in one
  // frame, turn the floating loading words into 3D sentences and start the opening.
  const openingTlRef = useRef<ReturnType<typeof createGrowthTimeline> | null>(null);
  const autoStartRef = useRef(true);
  const framesRef = useRef(0);
  const readyRef = useRef(false);
  const startedRef = useRef(false);
  const startSignalRef = useRef(startSignal);
  startSignalRef.current = startSignal;
  const collectSeedsRef = useRef(collectSeeds);
  collectSeedsRef.current = collectSeeds;
  const onSeedsTakenRef = useRef(onSeedsTaken);
  onSeedsTakenRef.current = onSeedsTaken;
  const onSceneReadyRef = useRef(onSceneReady);
  onSceneReadyRef.current = onSceneReady;
  const geometryRef = useRef<THREE.InstancedBufferGeometry | null>(null);
  const { gl, size } = useThree();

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
      uSeedCount: { value: 0 },
      uSeedInst: { value: new Array(MAX_SEEDS).fill(-1) },
      uSeedA: { value: Array.from({ length: MAX_SEEDS }, () => new THREE.Vector4()) },
      uSeedC: { value: Array.from({ length: MAX_SEEDS }, () => new THREE.Vector3()) },
      // click interactions (see CameraController and wordShaders)
      uPluckF: { value: -1 },
      uPluckStart: { value: -100 },
      uPluckA0: { value: 0 },
      uPluckN: { value: 0 },
      uPluckA: { value: Array.from({ length: 10 }, () => new THREE.Vector4(2, 2, 2, 2)) },
      uPluckHero: { value: -1 },
      uWaveStart: { value: -100 },
      uWaveOrigin: { value: new THREE.Vector3() },
      uWaveUV: { value: new THREE.Vector4() },
      uWaveAspect: { value: 1 },
      uSproutSlot: { value: -1 },
      uSproutA: { value: Array.from({ length: 5 }, () => new THREE.Vector4(-100, 1e6, 0, -1)) },
      uSproutPos: { value: Array.from({ length: 5 }, () => new THREE.Vector3()) },
    };
  }, [daisy]);

  // dev only: lets headless checks step the animation clock (never shipped in a build)
  useLayoutEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __daisyUniforms?: DaisyUniforms }).__daisyUniforms = uniforms;
  }, [uniforms]);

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

    // normal visits: wait at 0 until the scene is warm (see useFrame below)
    const devControlled = shouldSkip || seekRaw !== null || shouldPause;
    autoStartRef.current = !devControlled;
    if (!devControlled) openingTl.pause(0);
    openingTlRef.current = openingTl;
    framesRef.current = 0;
    readyRef.current = false;
    startedRef.current = false;
    uniforms.uSeedCount.value = 0;

    return () => {
      openingTl.kill();
    };
  }, [uniforms, playId, onQuoteVisible, onOpeningComplete]);

  // Each loading word becomes a stem/leaf sentence with the SAME text that lands a few seconds
  // in: the shader starts it at the word's exact screen position, size and colour.
  const seedCandidates = useMemo(() => {
    const byText = new Map<string, number[]>();
    const iTime = daisy.attributes.iTime;
    const iMeta = daisy.attributes.iMeta;
    for (let i = 0; i < daisy.count; i++) {
      const comp = iMeta[i * 4];
      const land = iTime[i * 4] + iTime[i * 4 + 1];
      if (comp > 1.5 || land < SEED_LAND_MIN || land > SEED_LAND_MAX) continue;
      const text = daisy.phraseLookup[i]?.text;
      if (!text) continue;
      let arr = byText.get(text);
      if (!arr) byText.set(text, (arr = []));
      arr.push(i);
    }
    return byText;
  }, [daisy]);

  const cellPerPxByText = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of atlas.entries) if (!m.has(e.text)) m.set(e.text, e.cellPerPx);
    return m;
  }, [atlas]);

  const applySeeds = (seeds: SeedWord[]) => {
    const rect = gl.domElement.getBoundingClientRect();
    const w = rect.width || size.width;
    const h = rect.height || size.height;
    const used = new Set<number>();
    const col = new THREE.Color();
    let n = 0;
    for (const sd of seeds) {
      if (n >= MAX_SEEDS) break;
      const list = seedCandidates.get(sd.text);
      const cpp = cellPerPxByText.get(sd.text);
      if (!list || !cpp) continue;
      // spread choices across the candidates (stems and leaves, early and later landings)
      let id = -1;
      for (let tries = 0; tries < list.length; tries++) {
        const c = list[(n * 7 + tries * 13) % list.length];
        if (!used.has(c)) { id = c; break; }
      }
      if (id < 0) continue;
      used.add(id);
      col.setRGB(sd.r, sd.g, sd.b, THREE.SRGBColorSpace); // -> linear, like the scene
      uniforms.uSeedInst.value[n] = id;
      uniforms.uSeedA.value[n].set(
        ((sd.cx - rect.left) / w) * 2 - 1,
        -(((sd.cy - rect.top) / h) * 2 - 1),
        (2 * sd.fontPx * cpp) / h,
        sd.opacity
      );
      uniforms.uSeedC.value[n].set(col.r, col.g, col.b);
      n++;
    }
    uniforms.uSeedCount.value = n;
    console.info(`[handoff] ${n}/${seeds.length} loading words became 3D sentences`);
  };

  useFrame((_, dt) => {
    const clampedDt = Math.min(dt, 0.05);
    uniforms.uTime.value += clampedDt;
    syncGrowthUniforms(uniforms);

    if (!readyRef.current && ++framesRef.current >= 4) {
      readyRef.current = true;
      onSceneReadyRef.current?.();
    }
    if (readyRef.current && !startedRef.current && startSignalRef.current) {
      startedRef.current = true;
      if (autoStartRef.current) {
        applySeeds(collectSeedsRef.current?.() ?? []);
        openingTlRef.current?.play(0);
      }
      onSeedsTakenRef.current?.();
    }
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
