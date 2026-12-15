import { useEffect, useMemo, useState } from 'react';

interface InteractionHintProps {
  unlocked: boolean;
  interacted: boolean;
}

/**
 * One-time bottom-center hint shown 0.6 s after unlock.
 * Fades out on first wheel/pinch/drag or after 5 s.
 */
export default function InteractionHint({ unlocked, interacted }: InteractionHintProps) {
  const [shown, setShown] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const label = useMemo(() => {
    const isTouch =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    return isTouch ? 'pinch to zoom · drag to rotate' : 'scroll to zoom · drag to rotate';
  }, []);

  useEffect(() => {
    if (!unlocked || dismissed) {
      setShown(false);
      return;
    }

    const fadeInTimer = window.setTimeout(() => {
      setShown(true);
    }, 600);

    const autoHideTimer = window.setTimeout(() => {
      setDismissed(true);
    }, 5600);

    return () => {
      window.clearTimeout(fadeInTimer);
      window.clearTimeout(autoHideTimer);
    };
  }, [unlocked, dismissed]);

  useEffect(() => {
    if (interacted && !dismissed) {
      setDismissed(true);
    }
  }, [interacted, dismissed]);

  const visible = unlocked && shown && !dismissed;

  return <div className={`interaction-hint${visible ? ' is-visible' : ''}`}>{label}</div>;
}
