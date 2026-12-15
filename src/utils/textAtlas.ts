// Renders every "I love you" phrase once into a single texture atlas.
// The browser's own text shaper does the work, so Devanagari conjuncts, Bengali,
// Tamil, Thai, Khmer, Nastaliq Urdu and joined Arabic all render correctly.
import * as THREE from 'three';
import type { LanguagePhrase, ScriptKey } from '../data/languageData';
import type { FontStacks } from './fonts';

interface AtlasTier {
  scale: number;
  fontPx: number;
  cell: number;
  pad: number;
}

const ATLAS_TIERS: readonly AtlasTier[] = [
  { scale: 2, fontPx: 168, cell: 256, pad: 32 },
  { scale: 1.5, fontPx: 126, cell: 192, pad: 24 },
  { scale: 1, fontPx: 84, cell: 128, pad: 16 },
];

// per-script optical size tweaks so all languages read at a similar visual size
const SIZE: Partial<Record<ScriptKey, number>> = {
  latin: 1.18,
  greek: 1.06,
  urdu: 0.78,
  jp: 0.95,
  kr: 0.95,
  sc: 0.95,
  tc: 0.95,
  arabic: 1.1,
  hebrew: 1.05,
};

export interface AtlasEntry {
  id: number;
  lang: string;
  text: string;
  aspect: number;
  uv: [number, number, number, number];
  /** atlas cell height ÷ the font size the phrase was drawn at: converts a CSS font size
   *  into the on-screen height of this phrase's quad (used by the loading-screen hand-off) */
  cellPerPx: number;
}

export interface TextAtlas {
  texture: THREE.CanvasTexture;
  entries: AtlasEntry[];
  canvas: HTMLCanvasElement;
  scale: number;
  width: number;
  height: number;
}

export interface BuildAtlasOptions {
  maxTextureSize?: number;
  maxAnisotropy?: number;
}

interface MeasuredPhrase extends LanguagePhrase {
  px: number;
  m: TextMetrics;
  w: number;
  x: number;
  y: number;
}

export function buildAtlas(
  phrases: LanguagePhrase[],
  stacks: FontStacks,
  { maxTextureSize = 8192, maxAnisotropy = 16 }: BuildAtlasOptions = {}
): TextAtlas {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const atlasW = Math.min(8192, maxTextureSize);

  let chosenTier = ATLAS_TIERS[ATLAS_TIERS.length - 1];
  let chosenMeasured: MeasuredPhrase[] = [];
  let chosenH = 0;

  for (const tier of ATLAS_TIERS) {
    const measured: MeasuredPhrase[] = phrases.map((p) => {
      let px = tier.fontPx * (SIZE[p.font] || 1);
      let m!: TextMetrics;
      for (let i = 0; i < 6; i++) {
        ctx.font = `600 ${px}px ${stacks[p.font] || 'serif'}`;
        ctx.direction = p.rtl ? 'rtl' : 'ltr';
        m = ctx.measureText(p.text);
        const ink = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
        if (ink <= tier.cell - tier.pad * 1.5 || ink <= 0) break;
        px *= (tier.cell - tier.pad * 1.5) / ink;
      }
      const inkW = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
      return { ...p, px, m, w: Math.max(tier.pad * 2 + 4, inkW + tier.pad * 2), x: 0, y: 0 };
    });

    // shelf packing
    let x = 0;
    let y = 0;
    for (const e of measured) {
      if (x + e.w > atlasW) {
        x = 0;
        y += tier.cell;
      }
      e.x = x;
      e.y = y;
      x += e.w;
    }
    const H = THREE.MathUtils.ceilPowerOfTwo(y + tier.cell);

    chosenTier = tier;
    chosenMeasured = measured;
    chosenH = H;
    if (H <= maxTextureSize) break;
  }

  canvas.width = atlasW;
  canvas.height = chosenH;
  ctx.clearRect(0, 0, atlasW, chosenH);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';

  const { cell, pad, scale, fontPx } = chosenTier;
  const entries: AtlasEntry[] = chosenMeasured.map((e, i) => {
    ctx.font = `600 ${e.px}px ${stacks[e.font] || 'serif'}`;
    ctx.direction = e.rtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'left';
    const m = ctx.measureText(e.text);
    // centre the ink box inside the cell
    const left = e.x + pad + m.actualBoundingBoxLeft;
    const base = e.y + cell / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    ctx.fillText(e.text, e.rtl ? e.x + pad + m.actualBoundingBoxLeft : left, base);
    return {
      id: i,
      lang: e.lang,
      text: e.text,
      aspect: e.w / cell,
      cellPerPx: cell / e.px,
      // uv rect (u0, vBottom, u1, vTop) — texture uses flipY
      uv: [e.x / atlasW, 1 - (e.y + cell) / chosenH, (e.x + e.w) / atlasW, 1 - e.y / chosenH],
    };
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  texture.needsUpdate = true;

  console.info(
    `[atlas] ${atlasW}x${chosenH} · ${scale}x scale (FONT_PX=${fontPx}, CELL=${cell}, PAD=${pad}, anisotropy=${texture.anisotropy})`
  );

  return { texture, entries, canvas, scale, width: atlasW, height: chosenH };
}
