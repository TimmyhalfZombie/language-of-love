import { useImperativeHandle, useMemo, useRef, type CSSProperties, type Ref } from 'react';
import { languages } from '../data/languageData';
import type { FontStacks } from '../utils/fonts';

/** One floating word, as it looks on screen at the moment of the hand-off. */
export interface SeedWord {
  text: string;
  /** centre of the glyph ink, in CSS pixels (viewport) */
  cx: number;
  cy: number;
  /** CSS font size in px */
  fontPx: number;
  /** sRGB 0..1 */
  r: number;
  g: number;
  b: number;
  /** effective opacity (colour alpha × fade-in) */
  opacity: number;
}

export interface LoadingWordsHandle {
  /** measure every visible word exactly as it is on screen right now */
  collect: () => SeedWord[];
  /** hide all words instantly (same frame the 3D sentences take their place) */
  hideWords: () => void;
}

interface LoadingWordsProps {
  /** true once the 3D scene is warm: the dark backdrop dissolves while the words keep floating */
  revealing: boolean;
  /** the same font stacks the 3D text atlas uses, once loaded (so the hand-off matches) */
  stacks: FontStacks | null;
  ref?: Ref<LoadingWordsHandle>;
}

// soft white, pale gold and pale green, echoing the daisies' petals, discs and leaves
const TINTS = [
  'rgba(240, 244, 255, 0.85)',
  'rgba(240, 244, 255, 0.6)',
  'rgba(246, 214, 138, 0.75)',
  'rgba(143, 209, 160, 0.6)',
];

const FALLBACK_STACK =
  "'Cormorant Garamond', 'Noto Serif', 'Nirmala UI', 'Segoe UI', 'Yu Gothic', 'Malgun Gothic', 'Microsoft YaHei', 'Leelawadee UI', serif";

const COLS = 6;
const ROWS = 5;

let measureCtx: CanvasRenderingContext2D | null = null;

/**
 * Loading screen: "I love you" in random languages floating in the dark.
 * Hand-off: once the 3D scene is warm the dark backdrop dissolves (the words keep floating),
 * then every word is measured and replaced, in the same frame, by a 3D sentence with the
 * same text at the same place, size and colour, which then flies into the flower.
 */
export default function LoadingWords({ revealing, stacks, ref }: LoadingWordsProps) {
  const wordsRef = useRef<HTMLDivElement>(null);

  const words = useMemo(() => {
    const pool = languages.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    // one phrase per cell of a jittered grid (spread out, never piled up), a few cells skipped
    const out: Array<{ key: string; text: string; font: string; rtl: boolean; style: CSSProperties }> = [];
    let n = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (Math.random() < 0.18) continue;
        const p = pool[n++ % pool.length];
        const x = ((c + 0.2 + Math.random() * 0.6) / COLS) * 100;
        const y = ((r + 0.2 + Math.random() * 0.6) / ROWS) * 100;
        const size = 13 + Math.pow(Math.random(), 1.6) * 22;
        out.push({
          key: `${r}-${c}`,
          text: p.text,
          font: p.font,
          rtl: Boolean(p.rtl),
          style: {
            left: `${x}%`,
            top: `${y}%`,
            fontSize: `${size.toFixed(1)}px`,
            color: TINTS[Math.floor(Math.random() * TINTS.length)],
            ['--delay' as string]: `${(Math.random() * 1.2).toFixed(2)}s`,
            ['--dur' as string]: `${(5 + Math.random() * 5).toFixed(2)}s`,
            ['--drift' as string]: `${(-10 - Math.random() * 18).toFixed(1)}px`,
            ['--op' as string]: (0.5 + Math.random() * 0.5).toFixed(2),
          },
        });
      }
    }
    return out;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      collect: () => {
        const root = wordsRef.current;
        if (!root) return [];
        measureCtx ??= document.createElement('canvas').getContext('2d');
        const seeds: SeedWord[] = [];
        root.querySelectorAll<HTMLSpanElement>('.lw-inner').forEach((inner) => {
          const text = inner.dataset.text ?? '';
          const cs = getComputedStyle(inner);
          const fontPx = parseFloat(cs.fontSize);
          const fade = parseFloat(cs.opacity);
          const m = cs.color.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255, 1];
          const opacity = (m[3] ?? 1) * (Number.isFinite(fade) ? fade : 1);
          if (!text || !(fontPx > 0) || opacity < 0.02) return;

          // where the glyph INK sits (the 3D quads centre the ink in their cell):
          // baseline from a zero-size marker, ink extents from canvas metrics in the same font
          const box = inner.getBoundingClientRect();
          const marker = inner.querySelector<HTMLElement>('.lw-baseline');
          const baseline = marker ? marker.getBoundingClientRect().top : box.top + box.height * 0.78;
          let cx = box.left + box.width / 2;
          let cy = box.top + box.height / 2;
          if (measureCtx) {
            measureCtx.font = `${cs.fontWeight} ${fontPx}px ${cs.fontFamily}`;
            measureCtx.direction = inner.dir === 'rtl' ? 'rtl' : 'ltr';
            const tm = measureCtx.measureText(text);
            cy = baseline - (tm.actualBoundingBoxAscent - tm.actualBoundingBoxDescent) / 2;
            if (inner.dir !== 'rtl') {
              cx = box.left + (tm.actualBoundingBoxRight - tm.actualBoundingBoxLeft) / 2;
            }
          }
          seeds.push({ text, cx, cy, fontPx, r: m[0] / 255, g: m[1] / 255, b: m[2] / 255, opacity });
        });
        return seeds;
      },
      hideWords: () => {
        if (wordsRef.current) wordsRef.current.style.visibility = 'hidden';
      },
    }),
    []
  );

  return (
    <div className="loading-words" aria-hidden="true">
      <div className={`lw-backdrop${revealing ? ' is-revealing' : ''}`} />
      <div className="lw-words" ref={wordsRef}>
        {words.map((w) => (
          <span key={w.key} className="lw-word" style={w.style}>
            <span
              className="lw-inner"
              data-text={w.text}
              dir={w.rtl ? 'rtl' : 'ltr'}
              style={{ fontFamily: stacks?.[w.font as keyof FontStacks] ?? FALLBACK_STACK }}
            >
              {w.text}
              <i className="lw-baseline" />
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
