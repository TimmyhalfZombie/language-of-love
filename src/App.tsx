import { useCallback, useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { languages } from './data/languageData';
import { loadFonts } from './utils/fonts';
import { buildAtlas, type TextAtlas } from './utils/textAtlas';
import { buildDaisy, type ClumpData, type PhraseInfo } from './utils/daisyCoordinates';
import Experience from './components/Experience';
import ClosingQuote from './components/ClosingQuote';
import InteractionHint from './components/InteractionHint';
import ZoomCaption from './components/ZoomCaption';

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
  const [dotMounted, setDotMounted] = useState(true);
  const [playId, setPlayId] = useState(0);
  const [unlocked, setUnlocked] = useState(false);
  const [zoomedIn, setZoomedIn] = useState(false);
  const [zoomCaption, setZoomCaption] = useState<PhraseInfo | null>(null);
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

    loadFonts().then((stacks) => {
      if (!active) return;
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
      setData({ atlas, daisy });
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') {
        setZoomedIn(false);
        setZoomCaption(null);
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

  useEffect(() => {
    if (!data) return;
    const t = window.setTimeout(() => setDotMounted(false), 620);
    return () => window.clearTimeout(t);
  }, [data]);

  const handleQuoteVisible = useCallback(() => {
    setOpeningQuoteVisible(true);
  }, []);

  const handleOpeningComplete = useCallback(() => {
    setUnlocked(true);
  }, []);

  const handleZoomChange = useCallback((isClose: boolean) => {
    setZoomedIn(isClose);
    if (!isClose) setZoomCaption(null);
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
              onCaptionChange={setZoomCaption}
              onFirstInteract={handleFirstInteract}
            />
          )}
        </Canvas>
      </div>
      {dotMounted && <div className={`daisy-loader-dot${data ? ' is-hidden' : ''}`} />}
      <InteractionHint unlocked={unlocked} interacted={hasInteracted} />
      <ClosingQuote
        openingVisible={openingQuoteVisible}
        unlocked={unlocked}
        tourProgress={hasInteracted || zoomedIn ? 1 : 0}
      />
      <ZoomCaption visible={zoomCaption !== null} phrase={zoomCaption} />
    </>
  );
}
