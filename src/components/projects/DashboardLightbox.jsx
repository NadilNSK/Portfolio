import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export default function DashboardLightbox({
  entries = [],
  activeIndex = 0,
  projectTitle = '',
  onSelect,
  onClose,
}) {
  const total = entries.length;
  const safeIdx = total > 0 ? Math.min(Math.max(activeIndex, 0), total - 1) : 0;
  const current = entries[safeIdx] || null;

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight' && total > 1) {
        event.preventDefault();
        onSelect((safeIdx + 1) % total);
      } else if (event.key === 'ArrowLeft' && total > 1) {
        event.preventDefault();
        onSelect((safeIdx - 1 + total) % total);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, onSelect, safeIdx, total]);

  if (!current) return null;

  return (
    <div
      className="projects-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${projectTitle} dashboard screenshot viewer`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="projects-lightbox-shell">
        <div className="projects-lightbox-topbar">
          <div className="projects-lightbox-title-group">
            <span className="projects-lightbox-counter">
              {String(safeIdx + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
            </span>
            <span className="projects-lightbox-title">
              {current.caption || projectTitle}
            </span>
          </div>
          <button
            type="button"
            className="projects-lightbox-close"
            onClick={onClose}
            aria-label="Close enlarged dashboard view"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="projects-lightbox-stage">
          {total > 1 && (
            <button
              type="button"
              className="projects-lightbox-nav"
              onClick={() => onSelect((safeIdx - 1 + total) % total)}
              aria-label="Previous dashboard screenshot"
            >
              <ChevronLeft size={24} aria-hidden="true" />
            </button>
          )}

          <div className="projects-lightbox-frame">
            <img
              src={current.url}
              alt={current.caption ? `${projectTitle} — ${current.caption}` : `${projectTitle} dashboard`}
            />
          </div>

          {total > 1 && (
            <button
              type="button"
              className="projects-lightbox-nav"
              onClick={() => onSelect((safeIdx + 1) % total)}
              aria-label="Next dashboard screenshot"
            >
              <ChevronRight size={24} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
