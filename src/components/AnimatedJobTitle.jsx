import { useEffect, useState } from 'react';

const DEFAULT_TITLES = ['Full-Stack Developer', 'Data Analyst'];

const TYPE_SPEED_MS = 78;
const DELETE_SPEED_MS = 44;
const HOLD_FULL_MS = 1800;
const HOLD_EMPTY_MS = 320;

export default function AnimatedJobTitle({ titles = DEFAULT_TITLES }) {
  const safeTitles = titles?.length ? titles : DEFAULT_TITLES;
  const [reducedMotion, setReducedMotion] = useState(
    () => (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) || false
  );
  const [titleIndex, setTitleIndex] = useState(0);
  const [charCount, setCharCount] = useState(() => (reducedMotion ? safeTitles[0].length : 0));
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return undefined;
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return undefined;

    const currentTitle = safeTitles[titleIndex % safeTitles.length];
    const delay = isDeleting ? DELETE_SPEED_MS : TYPE_SPEED_MS;
    let timerId;

    if (!isDeleting && charCount === currentTitle.length) {
      timerId = window.setTimeout(() => setIsDeleting(true), HOLD_FULL_MS);
    } else if (isDeleting && charCount === 0) {
      timerId = window.setTimeout(() => {
        setIsDeleting(false);
        setTitleIndex((prev) => (prev + 1) % safeTitles.length);
      }, HOLD_EMPTY_MS);
    } else {
      timerId = window.setTimeout(() => {
        setCharCount((prev) => prev + (isDeleting ? -1 : 1));
      }, delay);
    }

    return () => window.clearTimeout(timerId);
  }, [charCount, isDeleting, titleIndex, safeTitles, reducedMotion]);

  const currentFull = reducedMotion
    ? safeTitles[0]
    : safeTitles[titleIndex % safeTitles.length];
  const visibleText = reducedMotion ? currentFull : currentFull.slice(0, charCount);
  const longestTitle = safeTitles.reduce(
    (longest, item) => (item.length > longest.length ? item : longest),
    safeTitles[0] || ''
  );

  // Color contrast: keep leading words crisp white and highlight the final role word in neon green
  const lastSpace = currentFull.lastIndexOf(' ');
  const splitIdx = lastSpace === -1 ? 0 : lastSpace + 1;
  const leadPart = visibleText.slice(0, Math.min(visibleText.length, splitIdx));
  const accentPart = visibleText.length > splitIdx ? visibleText.slice(splitIdx) : '';

  return (
    <div className="job-title-aside" aria-label={safeTitles.join(', ')}>
      <span className="job-title-eyebrow" aria-hidden="true">
        I&apos;M A
      </span>
      <p className="job-title-text" aria-hidden="true">
        <span className="job-title-sizer" aria-hidden="true">
          {longestTitle}
          <span className="job-title-cursor job-title-cursor--sizer" aria-hidden="true" />
        </span>
        <span className="job-title-live">
          {leadPart && <span className="job-title-lead">{leadPart}</span>}
          {accentPart && <span className="job-title-accent">{accentPart}</span>}
          {!reducedMotion && <span className="job-title-cursor" aria-hidden="true" />}
        </span>
      </p>
    </div>
  );
}
