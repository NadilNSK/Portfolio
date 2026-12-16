export function clampProjectIndex(index, total) {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const safe = Number.isFinite(index) ? Math.trunc(index) : 0;
  return Math.min(Math.max(safe, 0), total - 1);
}

export function stepProjectIndex(currentIndex, delta, total) {
  if (!Number.isFinite(total) || total <= 0) return 0;
  return ((currentIndex + delta) % total + total) % total;
}

export function formatProjectNumber(number) {
  return String(Math.max(0, Math.trunc(number || 0))).padStart(2, '0');
}

export function formatProjectCounter(activeIndex, total) {
  if (!total || total <= 0) return '00 / 00';
  return `${formatProjectNumber(activeIndex + 1)} / ${formatProjectNumber(total)}`;
}
