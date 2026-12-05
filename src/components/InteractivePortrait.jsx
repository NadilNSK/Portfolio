import { useEffect, useRef, useState } from 'react';

const RING_RADIUS = 38;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default function InteractivePortrait({ alt }) {
  const stageRef = useRef(null);
  const controllerRef = useRef(null);
  const desiredRevealedRef = useRef(false);

  const [loadProgress, setLoadProgress] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let cancelled = false;
    let controller = null;

    const init = async () => {
      try {
        const { createThreePortraitScene } = await import('../animations/threePortraitScene.js');
        if (cancelled) return;

        controller = createThreePortraitScene(stage, {
          onProgress: (p) => {
            if (!cancelled) setLoadProgress(p);
          },
          onLoaded: () => {
            if (!cancelled) {
              setLoadProgress(1);
              setIsLoaded(true);
            }
          },
          onError: () => {
            if (!cancelled) setHasError(true);
          },
        });

        if (!controller) {
          if (!cancelled) setHasError(true);
          return;
        }

        controller.setReducedMotion(preference.matches);
        controllerRef.current = controller;
        if (desiredRevealedRef.current) {
          controller.setRevealed(true);
        }
      } catch {
        if (!cancelled) setHasError(true);
      }
    };

    init();

    const trackTarget = stage.closest('.home') || stage;

    const onMotionChange = () => {
      controllerRef.current?.setReducedMotion(preference.matches);
    };

    const onPointerMove = (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      controllerRef.current?.setPointer(event.clientX, event.clientY);
    };

    const onPointerLeave = () => {
      controllerRef.current?.clearPointer();
    };

    preference.addEventListener('change', onMotionChange);
    trackTarget.addEventListener('pointermove', onPointerMove, { passive: true });
    trackTarget.addEventListener('pointerleave', onPointerLeave);
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('blur', onPointerLeave);

    return () => {
      cancelled = true;
      preference.removeEventListener('change', onMotionChange);
      trackTarget.removeEventListener('pointermove', onPointerMove);
      trackTarget.removeEventListener('pointerleave', onPointerLeave);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onPointerLeave);
      controllerRef.current = null;
      controller?.dispose();
    };
  }, []);

  const handleToggle = () => {
    const next = !isRevealed;
    desiredRevealedRef.current = next;
    setIsRevealed(next);
    controllerRef.current?.setRevealed(next);
  };

  const pct = Math.round(loadProgress * 100);
  const strokeOffset = RING_CIRCUMFERENCE * (1 - loadProgress);

  return (
    <div className="portrait-wrapper">
      <div
        className="portrait-stage"
        ref={stageRef}
        role="img"
        aria-label={alt}
        style={{ '--reveal-progress': 0 }}
      >
        <div className="portrait-bg-glow" aria-hidden="true" />

        <div className="portrait-film-grain" aria-hidden="true" />

        {!isLoaded && !hasError && (
          <div className="portrait-loading" aria-live="polite">
            <svg className="portrait-loading-ring" viewBox="0 0 96 96" aria-hidden="true">
              <circle className="portrait-ring-track" cx="48" cy="48" r={RING_RADIUS} />
              <circle
                className="portrait-ring-progress"
                cx="48"
                cy="48"
                r={RING_RADIUS}
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={strokeOffset}
              />
            </svg>
            <span className="portrait-loading-pct">{pct}%</span>
          </div>
        )}

        {hasError && (
          <img
            src="/portrait/portrait-cutout.png"
            alt={alt}
            className="portrait-fallback-photo"
            draggable={false}
          />
        )}
      </div>

      {!hasError && (
        <button
          type="button"
          className="portrait-toggle"
          onClick={handleToggle}
          disabled={!isLoaded}
          aria-pressed={isRevealed}
          aria-label={
            isRevealed
              ? 'Return 3D sculpture back to green particle dots'
              : 'Reveal original colour portrait photograph'
          }
        >
          <span className="portrait-toggle-dot" aria-hidden="true" />
          <span>{isRevealed ? 'BACK TO DOTS' : 'REVEAL'}</span>
        </button>
      )}
    </div>
  );
}
