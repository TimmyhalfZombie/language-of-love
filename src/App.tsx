import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { languages } from './data/languageData';
import { loadFonts, type FontStacks } from './utils/fonts';
import { buildAtlas, type TextAtlas } from './utils/textAtlas';
import { buildDaisy, type ClumpData } from './utils/daisyCoordinates';
import Experience from './components/Experience';
import ClosingQuote from './components/ClosingQuote';
import LoadingWords, { type LoadingWordsHandle } from './components/LoadingWords';

// keep the floating-words loading screen up at least this long, so it never just flashes
const LOADER_MIN_MS = 2400;
// how long the dark backdrop takes to dissolve (the words keep floating) before the words
// turn into 3D sentences and the opening starts; matches .lw-backdrop's CSS transition
const BACKDROP_FADE_MS = 1700;

interface SceneData {
  atlas: TextAtlas;
  daisy: ClumpData;
}

interface WebGLCaps {
  hasLogDepth: boolean;
  maxTextureSize: number;
  maxAnisotropy: number;
}

function detectWebGLCaps(): WebGLCaps {
  try {
    const test = document.createElement('canvas');
    const gl2 = test.getContext('webgl2');
    const gl = gl2 ?? test.getContext('webgl');
    if (!gl) {
      return { hasLogDepth: false, maxTextureSize: 4096, maxAnisotropy: 8 };
    }
    const hasLogDepth = Boolean(gl2) || Boolean(gl.getExtension('EXT_frag_depth'));
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
    const extAniso =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    const maxAnisotropy = extAniso
      ? Number(gl.getParameter(extAniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 8
      : 1;
    return { hasLogDepth, maxTextureSize, maxAnisotropy };
  } catch {
    return { hasLogDepth: false, maxTextureSize: 4096, maxAnisotropy: 8 };
  }
}

export default function App() {
  const [data, setData] = useState<SceneData | null>(null);
  const [loaderMounted, setLoaderMounted] = useState(true);
  const [sceneReady, setSceneReady] = useState(false);
  const [startSignal, setStartSignal] = useState(false);
  const [fontStacks, setFontStacks] = useState<FontStacks | null>(null);
  const loaderRef = useRef<LoadingWordsHandle>(null);
  const [playId, setPlayId] = useState(0);
  const [unlocked, setUnlocked] = useState(false);
  const [zoomedIn, setZoomedIn] = useState(false);
  const [openingQuoteVisible, setOpeningQuoteVisible] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);

  const webglCaps = useMemo(() => detectWebGLCaps(), []);

  useEffect(() => {
    if (!webglCaps.hasLogDepth) {
      console.warn(
        '[clump] EXT_frag_depth unavailable; falling back to standard depth buffer'
      );
    }

    let active = true;
    let builtAtlas: TextAtlas | null = null;

    const loadStart = performance.now();
    loadFonts().then((stacks) => {
      if (!active) return;
      // the floating words switch to the exact fonts the 3D atlas uses (well before hand-off)
      setFontStacks(stacks);
      const atlas = buildAtlas(languages, stacks, {
        maxTextureSize: webglCaps.maxTextureSize,
        maxAnisotropy: webglCaps.maxAnisotropy,
      });
      builtAtlas = atlas;
      const small = Math.min(window.innerWidth, window.innerHeight) < 700;
      const daisy = buildDaisy(atlas.entries, { density: small ? 0.6 : 1 });
      console.info(
        `[clump] ${daisy.count} sentences · ${daisy.languages} languages · ${daisy.flowerCount} flowers`
      );
      const wait = Math.max(0, LOADER_MIN_MS - (performance.now() - loadStart));
      window.setTimeout(() => {
        if (active) setData({ atlas, daisy });
      }, wait);
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') {
        setZoomedIn(false);
        setUnlocked(false);
        setOpeningQuoteVisible(false);
        setPlayId((n) => n + 1);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
      if (builtAtlas) builtAtlas.texture.dispose();
    };
  }, [webglCaps]);

  // scene warm -> the dark backdrop dissolves while the words keep floating -> then the
  // words become 3D sentences (see handleSeedsTaken) and the opening starts
  useEffect(() => {
    if (!sceneReady) return;
    const t = window.setTimeout(() => setStartSignal(true), BACKDROP_FADE_MS);
    return () => window.clearTimeout(t);
  }, [sceneReady]);

  const collectSeeds = useCallback(() => loaderRef.current?.collect() ?? [], []);

  // called in the same frame the 3D seed sentences first render in the words' place
  const handleSeedsTaken = useCallback(() => {
    loaderRef.current?.hideWords();
    window.setTimeout(() => setLoaderMounted(false), 300);
  }, []);

  const handleQuoteVisible = useCallback(() => {
    setOpeningQuoteVisible(true);
  }, []);

  const handleOpeningComplete = useCallback(() => {
    setUnlocked(true);
  }, []);

  const handleZoomChange = useCallback((isClose: boolean) => {
    setZoomedIn(isClose);
  }, []);

  const handleSceneReady = useCallback(() => {
    setSceneReady(true);
  }, []);

  const handleFirstInteract = useCallback(() => {
    setHasInteracted(true);
  }, []);

  return (
    <>
      <div id="stage" className={unlocked ? 'is-unlocked' : ''}>
        <Canvas
          dpr={[1, 2]}
          gl={{
            antialias: false,
            powerPreference: 'high-performance',
            logarithmicDepthBuffer: webglCaps.hasLogDepth,
          }}
          camera={{ fov: 38, near: 0.01, far: 250, position: [3, 2, 4] }}
          onCreated={({ gl }) => {
            console.info(
              `[renderer] pixelRatio=${gl.getPixelRatio()} maxTextureSize=${gl.capabilities.maxTextureSize}`
            );
          }}
        >
          {data && (
            <Experience
              key={playId}
              atlas={data.atlas}
              daisy={data.daisy}
              playId={playId}
              unlocked={unlocked}
              zoomedIn={zoomedIn}
              onQuoteVisible={handleQuoteVisible}
              onOpeningComplete={handleOpeningComplete}
              onZoomChange={handleZoomChange}
              onFirstInteract={handleFirstInteract}
              onSceneReady={handleSceneReady}
              startSignal={startSignal}
              collectSeeds={collectSeeds}
              onSeedsTaken={handleSeedsTaken}
            />
          )}
        </Canvas>
      </div>
      {loaderMounted && <LoadingWords ref={loaderRef} revealing={sceneReady} stacks={fontStacks} />}
      <ClosingQuote
        openingVisible={openingQuoteVisible}
        unlocked={unlocked}
        tourProgress={hasInteracted || zoomedIn ? 1 : 0}
      />
    </>
  );
}
