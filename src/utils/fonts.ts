import { languages, type ScriptKey } from '../data/languageData';

const FAMILIES: Record<ScriptKey, string> = {
  latin: 'Cormorant Garamond',
  greek: 'Noto Serif',
  devanagari: 'Noto Serif Devanagari',
  bengali: 'Noto Serif Bengali',
  jp: 'Noto Serif JP',
  kr: 'Noto Serif KR',
  sc: 'Noto Serif SC',
  tc: 'Noto Serif TC',
  arabic: 'Noto Naskh Arabic',
  thai: 'Noto Serif Thai',
  hebrew: 'Noto Serif Hebrew',
  tamil: 'Noto Serif Tamil',
  telugu: 'Noto Serif Telugu',
  gujarati: 'Noto Serif Gujarati',
  kannada: 'Noto Serif Kannada',
  malayalam: 'Noto Serif Malayalam',
  gurmukhi: 'Noto Serif Gurmukhi',
  oriya: 'Noto Serif Oriya',
  urdu: 'Noto Nastaliq Urdu',
  sinhala: 'Noto Serif Sinhala',
  khmer: 'Noto Serif Khmer',
  armenian: 'Noto Serif Armenian',
  georgian: 'Noto Serif Georgian',
  ethiopic: 'Noto Serif Ethiopic',
  lao: 'Noto Serif Lao',
  myanmar: 'Noto Serif Myanmar',
};

const FALLBACK =
  '"Nirmala UI","Noto Sans","Segoe UI","Yu Gothic","Malgun Gothic","Microsoft YaHei","Leelawadee UI", serif';

export type FontStacks = Record<ScriptKey, string>;

export async function loadFonts(): Promise<FontStacks> {
  if (typeof document !== 'undefined' && document.fonts) {
    const loads = languages.map((phrase) => {
      const family = FAMILIES[phrase.font];
      return document.fonts
        .load(`600 84px "${family}"`, phrase.text)
        .catch((err) => {
          console.warn(`[fonts] failed to load "${family}" for ${phrase.lang}:`, err);
        });
    });

    loads.push(
      document.fonts
        .load('italic 600 20px "Cormorant Garamond"')
        .catch((err) => {
          console.warn('[fonts] failed to load Cormorant Garamond italic:', err);
        })
    );

    await Promise.all(loads);
    await document.fonts.ready;
  }

  const stacks = {} as FontStacks;
  (Object.keys(FAMILIES) as ScriptKey[]).forEach((key) => {
    stacks[key] = `"${FAMILIES[key]}", ${FALLBACK}`;
  });
  return stacks;
}
