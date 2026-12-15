import type { PhraseInfo } from '../utils/daisyCoordinates';

interface ZoomCaptionProps {
  visible: boolean;
  phrase: PhraseInfo | null;
}

/** Minimal bottom-center language pill shown only while in fly-through ZOOM over a sentence. */
export default function ZoomCaption({ visible, phrase }: ZoomCaptionProps) {
  const show = visible && phrase !== null;
  return (
    <div className={`zoom-caption${show ? ' is-visible' : ''}`}>
      {phrase ? `${phrase.lang} · ${phrase.text}` : ''}
    </div>
  );
}
