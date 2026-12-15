import * as THREE from 'three';

interface ClosingQuoteProps {
  openingVisible: boolean;
  unlocked: boolean;
  tourProgress: number;
}

export default function ClosingQuote({
  openingVisible,
  unlocked,
  tourProgress,
}: ClosingQuoteProps) {
  const opacity = unlocked
    ? 1 - THREE.MathUtils.clamp(tourProgress / 0.04, 0, 1)
    : openingVisible
      ? 1
      : 0;

  return (
    <div
      style={{
        position: 'fixed',
        left: '50%',
        bottom: '6.5%',
        transform: 'translateX(-50%)',
        width: 'min(90vw, 680px)',
        textAlign: 'center',
        pointerEvents: 'none',
        zIndex: 10,
        fontFamily: '"Cormorant Garamond", serif',
        fontStyle: 'italic',
        fontWeight: 600,
        fontSize: 'clamp(18px, 2.2vw, 22px)',
        lineHeight: 1.35,
        letterSpacing: '0.02em',
        color: 'rgba(240, 244, 255, 0.85)',
        opacity,
        transition: unlocked
          ? 'opacity 140ms linear'
          : 'opacity 2400ms cubic-bezier(0.37, 0, 0.63, 1)',
      }}
    >
      Love has no language, yet every language knows how to express it.
    </div>
  );
}
