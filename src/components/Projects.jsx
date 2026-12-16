import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { initialProjectsData } from '../data/initialProjects';
import { fetchPublishedProjects } from '../lib/projectsApi';
import {
  filterPublishedProjects,
  getGroupedTechnologies,
  getProjectMediaGallery,
  normalizeProjectRecord,
} from '../lib/projectSchema';
import {
  clampProjectIndex,
  classifyImageOrientation,
  formatProjectCounter,
  formatProjectNumber,
  stepProjectIndex,
} from '../lib/projectsShowcase';
import { isSupabaseConfigured } from '../lib/supabase';

function normalizeStaticFallback() {
  return filterPublishedProjects(initialProjectsData.map(normalizeProjectRecord));
}

export default function Projects({ initialProjects = null }) {
  const hasExplicitInitial = Array.isArray(initialProjects);
  const supabaseEnabled = !hasExplicitInitial && isSupabaseConfigured();

  const [projects, setProjects] = useState(() => {
    if (hasExplicitInitial) {
      return filterPublishedProjects(initialProjects.map(normalizeProjectRecord));
    }
    return supabaseEnabled ? [] : normalizeStaticFallback();
  });
  const [loading, setLoading] = useState(() => supabaseEnabled);
  const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeScreenshotIndex, setActiveScreenshotIndex] = useState(0);
  const [orientationByUrl, setOrientationByUrl] = useState({});

  const thumbRefs = useRef([]);
  const featuredImgRef = useRef(null);
  const hasInteractedRef = useRef(false);
  const touchStartRef = useRef(null);
  const activeProjectIdRef = useRef('');
  const refreshingRef = useRef(false);

  const loadLiveProjects = useCallback(async () => {
    if (!supabaseEnabled) return;
    setLoading(true);
    setError('');
    try {
      const published = await fetchPublishedProjects();
      setProjects(published);
      setActiveIndex((prev) => clampProjectIndex(prev, published.length));
      setActiveScreenshotIndex(0);
    } catch (err) {
      setError(err?.message || 'Unable to load projects right now.');
    } finally {
      setLoading(false);
    }
  }, [supabaseEnabled]);

  useEffect(() => {
    if (!supabaseEnabled) return undefined;
    let active = true;

    const applyPublished = (published, { preserveSelection = false } = {}) => {
      setProjects(published);
      setActiveIndex((prev) => {
        if (preserveSelection && activeProjectIdRef.current) {
          const keptIdx = published.findIndex((item) => item.id === activeProjectIdRef.current);
          if (keptIdx !== -1) return keptIdx;
        }
        return clampProjectIndex(prev, published.length);
      });
      if (!preserveSelection) {
        setActiveScreenshotIndex(0);
      }
      setError('');
    };

    refreshingRef.current = true;
    fetchPublishedProjects()
      .then((published) => {
        if (!active) return;
        applyPublished(published, { preserveSelection: false });
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load projects right now.');
      })
      .finally(() => {
        refreshingRef.current = false;
        if (active) setLoading(false);
      });

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || refreshingRef.current) return;
      refreshingRef.current = true;
      fetchPublishedProjects()
        .then((published) => {
          if (!active) return;
          applyPublished(published, { preserveSelection: true });
        })
        .catch(() => {
          // Keep currently visible projects if a background sync fails transiently
        })
        .finally(() => {
          refreshingRef.current = false;
        });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [supabaseEnabled]);

  const safeActiveIndex = clampProjectIndex(activeIndex, projects.length);
  const activeProject = projects[safeActiveIndex] || null;

  useEffect(() => {
    activeProjectIdRef.current = activeProject?.id || '';
  }, [activeProject?.id]);

  const mediaGallery = useMemo(() => getProjectMediaGallery(activeProject), [activeProject]);
  const safeScreenshotIndex = clampProjectIndex(activeScreenshotIndex, mediaGallery.length);
  const activeImageUrl = mediaGallery[safeScreenshotIndex] || activeProject?.thumbnailUrl || '';
  const activeOrientation = orientationByUrl[activeImageUrl] || 'landscape';
  const techGroups = useMemo(() => getGroupedTechnologies(activeProject), [activeProject]);

  const recordImageOrientation = useCallback((url, img) => {
    if (!url || !img) return;
    if (!img.naturalWidth || !img.naturalHeight) return;
    const detected = classifyImageOrientation(img.naturalWidth, img.naturalHeight);
    setOrientationByUrl((prev) => (prev[url] === detected ? prev : { ...prev, [url]: detected }));
  }, []);

  useEffect(() => {
    const img = featuredImgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && activeImageUrl) {
      const detected = classifyImageOrientation(img.naturalWidth, img.naturalHeight);
      if (orientationByUrl[activeImageUrl] !== detected) {
        queueMicrotask(() => {
          setOrientationByUrl((prev) => (
            prev[activeImageUrl] === detected ? prev : { ...prev, [activeImageUrl]: detected }
          ));
        });
      }
    }
  }, [activeImageUrl, orientationByUrl]);

  const selectProject = useCallback((nextIndex) => {
    hasInteractedRef.current = true;
    setActiveIndex(clampProjectIndex(nextIndex, projects.length));
    setActiveScreenshotIndex(0);
  }, [projects.length]);

  const goPrevious = useCallback(() => {
    if (projects.length <= 1) return;
    hasInteractedRef.current = true;
    setActiveIndex((prev) => stepProjectIndex(prev, -1, projects.length));
    setActiveScreenshotIndex(0);
  }, [projects.length]);

  const goNext = useCallback(() => {
    if (projects.length <= 1) return;
    hasInteractedRef.current = true;
    setActiveIndex((prev) => stepProjectIndex(prev, 1, projects.length));
    setActiveScreenshotIndex(0);
  }, [projects.length]);

  useEffect(() => {
    if (!hasInteractedRef.current) return;
    const node = thumbRefs.current[safeActiveIndex];
    if (!node || typeof node.scrollIntoView !== 'function') return;
    const reduced = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [safeActiveIndex]);

  const handleCarouselKeyDown = (event) => {
    if (projects.length <= 1) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goPrevious();
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectProject(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectProject(projects.length - 1);
    }
  };

  const handleTouchStart = (event) => {
    const touch = event.touches?.[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = event.changedTouches?.[0];
    if (!start || !touch || projects.length <= 1) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      if (dx < 0) goNext();
      else goPrevious();
    }
  };

  const counterText = formatProjectCounter(safeActiveIndex, projects.length);

  return (
    <section className="projects" id="projects" aria-labelledby="projects-heading">
      <div className="projects-stage">
        <div className="projects-header">
          <span className="projects-eyebrow">Selected Works</span>
          <h2 className="heading" id="projects-heading">My <span>Projects</span></h2>
        </div>

        {loading && (
          <div className="projects-inner">
            <div className="projects-state-panel" role="status" aria-live="polite">
              <div className="projects-skeleton-grid" aria-hidden="true">
                <div className="projects-skeleton-media" />
                <div className="projects-skeleton-body">
                  <span className="projects-skeleton-line projects-skeleton-line--short" />
                  <span className="projects-skeleton-line projects-skeleton-line--title" />
                  <span className="projects-skeleton-line" />
                  <span className="projects-skeleton-line" />
                  <span className="projects-skeleton-line projects-skeleton-line--mid" />
                </div>
              </div>
              <p className="projects-state-caption">Loading published projects...</p>
            </div>
          </div>
        )}

        {!loading && error && (
          <div className="projects-inner">
            <div className="projects-state-panel projects-state-panel--error" role="alert">
              <i className="bx bx-error-circle" aria-hidden="true" />
              <p>{error}</p>
              <button type="button" className="projects-cta projects-cta--primary" onClick={loadLiveProjects}>
                <i className="bx bx-refresh" aria-hidden="true" />
                Retry Loading Projects
              </button>
            </div>
          </div>
        )}

        {!loading && !error && projects.length === 0 && (
          <div className="projects-inner">
            <div className="projects-state-panel">
              <i className="bx bx-folder-open" aria-hidden="true" />
              <p>No published projects are available right now. Check back soon.</p>
            </div>
          </div>
        )}

        {!loading && !error && activeProject && (
          <div
            className="projects-editorial"
            onKeyDown={handleCarouselKeyDown}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {/* Zone A: Wicked Games-inspired Editorial Two-Column Featured Showcase */}
            <div className="projects-upper-zone">
              <article
                key={activeProject.id}
                className="projects-featured"
                aria-live="polite"
                aria-label={`Featured project: ${activeProject.title}`}
              >
                {/* Left Column: Full-height Vertical Neon Accent Panel + Dominant Portrait Frame */}
                <div className="projects-featured-visual">
                  <div className="projects-editorial-spine" aria-hidden="true" />

                  <div className="projects-frame-shell">
                    <div
                      className="projects-frame-viewport"
                      data-orientation={activeOrientation}
                    >
                      {activeImageUrl ? (
                        activeOrientation === 'portrait' ? (
                          <img
                            ref={featuredImgRef}
                            src={activeImageUrl}
                            alt={`${activeProject.title} preview screenshot`}
                            className="projects-frame-img projects-frame-img--portrait"
                            decoding="async"
                            onLoad={(e) => recordImageOrientation(activeImageUrl, e.currentTarget)}
                          />
                        ) : (
                          <div className="projects-poster-stage">
                            <img
                              src={activeImageUrl}
                              alt=""
                              aria-hidden="true"
                              className="projects-poster-backdrop"
                              decoding="async"
                            />
                            <div className="projects-poster-header" aria-hidden="true">
                              <span className="projects-poster-code">
                                #{formatProjectNumber(safeActiveIndex + 1)}
                              </span>
                              <span className="projects-poster-cat">{activeProject.category}</span>
                            </div>
                            <div className="projects-poster-media-box">
                              <img
                                ref={featuredImgRef}
                                src={activeImageUrl}
                                alt={`${activeProject.title} preview screenshot`}
                                className="projects-frame-img projects-frame-img--landscape"
                                decoding="async"
                                onLoad={(e) => recordImageOrientation(activeImageUrl, e.currentTarget)}
                              />
                            </div>
                            <div className="projects-poster-footer" aria-hidden="true">
                              <span className="projects-poster-title">{activeProject.title}</span>
                              {activeProject.isFeatured && (
                                <span className="projects-poster-star">
                                  <i className="bx bxs-star" /> Featured
                                </span>
                              )}
                            </div>
                          </div>
                        )
                      ) : (
                        <div className="projects-frame-placeholder" aria-hidden="true">
                          <i className="bx bx-code-alt" />
                        </div>
                      )}
                    </div>

                    {mediaGallery.length > 1 && (
                      <div className="projects-gallery-strip" role="group" aria-label="Project screenshots">
                        {mediaGallery.map((url, idx) => (
                          <button
                            key={`${url}-${idx}`}
                            type="button"
                            className={`projects-gallery-dot${idx === safeScreenshotIndex ? ' is-active' : ''}`}
                            onClick={() => setActiveScreenshotIndex(idx)}
                            aria-label={`View screenshot ${idx + 1} of ${mediaGallery.length}`}
                            aria-pressed={idx === safeScreenshotIndex}
                          >
                            <img src={url} alt="" aria-hidden="true" loading="lazy" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Bold neon-green editorial navigation tab resting on the lower seam */}
                  <div className="projects-spine-footer">
                    <button
                      type="button"
                      className="projects-spine-arrow"
                      onClick={goPrevious}
                      disabled={projects.length <= 1}
                      aria-label="Previous project"
                    >
                      <i className="bx bx-chevron-left" aria-hidden="true" />
                    </button>
                    <span className="projects-spine-label">
                      PROJECT {formatProjectNumber(safeActiveIndex + 1)}
                    </span>
                    <button
                      type="button"
                      className="projects-spine-arrow"
                      onClick={goNext}
                      disabled={projects.length <= 1}
                      aria-label="Next project"
                    >
                      <i className="bx bx-chevron-right" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Right Column: Compact Editorial Project Dossier */}
                <div className="projects-featured-details">
                  <div className="projects-meta-bar">
                    <span className="projects-meta-count">{counterText}</span>
                    <span className="projects-meta-divider" aria-hidden="true" />
                    <span className="projects-meta-category">{activeProject.category}</span>
                    {activeProject.isFeatured && (
                      <span className="projects-featured-inline-pill">
                        <i className="bx bxs-star" aria-hidden="true" />
                        Featured
                      </span>
                    )}
                  </div>

                  <h3 className="projects-featured-title">{activeProject.title}</h3>

                  <p className="projects-featured-description">
                    {activeProject.detailedDescription || activeProject.shortSummary}
                  </p>

                  {activeProject.keyFeatures.length > 0 && (
                    <div className="projects-detail-block">
                      <h4 className="projects-detail-label">Key Implemented Features</h4>
                      <ul className="projects-features-list">
                        {activeProject.keyFeatures.map((feature, idx) => (
                          <li key={`${activeProject.id}-feat-${idx}`}>
                            <span className="projects-feature-bullet" aria-hidden="true" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {techGroups.length > 0 && (
                    <div className="projects-detail-block">
                      <h4 className="projects-detail-label">Verified Tech Stack</h4>
                      <div className="projects-tech-groups">
                        {techGroups.map((group) => (
                          <div key={group.key} className="projects-tech-group">
                            <span className="projects-tech-group-label">{group.label}</span>
                            <ul className="projects-tech-badges" aria-label={`${group.label} technologies`}>
                              {group.items.map((tech) => (
                                <li key={`${group.key}-${tech}`} className="projects-tech-badge">
                                  {tech}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="projects-actions">
                    {activeProject.liveDemoUrl && (
                      <a
                        href={activeProject.liveDemoUrl}
                        className="projects-cta projects-cta--primary"
                        target="_blank"
                        rel="noreferrer"
                      >
                        <i className="bx bx-link-external" aria-hidden="true" />
                        Live Demo
                      </a>
                    )}
                    {activeProject.githubUrl && (
                      <a
                        href={activeProject.githubUrl}
                        className={`projects-cta ${activeProject.liveDemoUrl ? 'projects-cta--secondary' : 'projects-cta--primary'}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <i className="bx bxl-github" aria-hidden="true" />
                        GitHub Repository
                      </a>
                    )}
                  </div>
                </div>
              </article>
            </div>

            {/* Zone B: Full-Width Editorial Horizontal Thumbnail Carousel */}
            <div className="projects-carousel-band" role="region" aria-label="Project showcase carousel">
              <span className="projects-carousel-watermark" aria-hidden="true">
                SELECTED WORKS
              </span>

              <div className="projects-carousel-inner">
                <div className="projects-carousel-shell">
                  <button
                    type="button"
                    className="projects-carousel-nav projects-carousel-nav--prev"
                    onClick={goPrevious}
                    disabled={projects.length <= 1}
                    aria-label="Show previous project"
                  >
                    <i className="bx bx-chevron-left" aria-hidden="true" />
                  </button>

                  <div
                    className="projects-carousel-track"
                    data-count={projects.length}
                    role="listbox"
                    aria-label="Select a project"
                  >
                    {projects.map((project, index) => {
                      const isActive = index === safeActiveIndex;
                      return (
                        <button
                          key={project.id}
                          ref={(el) => {
                            thumbRefs.current[index] = el;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`projects-thumb-card${isActive ? ' is-active' : ''}`}
                          onClick={() => selectProject(index)}
                        >
                          <div className="projects-thumb-media">
                            {project.thumbnailUrl ? (
                              <img
                                src={project.thumbnailUrl}
                                alt={`${project.title} thumbnail`}
                                loading="lazy"
                                decoding="async"
                              />
                            ) : (
                              <div className="projects-thumb-empty" aria-hidden="true">
                                <i className="bx bx-code-alt" />
                              </div>
                            )}
                            <span className="projects-thumb-scrim" aria-hidden="true" />
                            <span className="projects-thumb-index">{formatProjectNumber(index + 1)}</span>
                          </div>
                          <div className="projects-thumb-body">
                            <span className="projects-thumb-title">{project.title}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className="projects-carousel-nav projects-carousel-nav--next"
                    onClick={goNext}
                    disabled={projects.length <= 1}
                    aria-label="Show next project"
                  >
                    <i className="bx bx-chevron-right" aria-hidden="true" />
                  </button>
                </div>

                <div className="projects-carousel-footer">
                  <div className="projects-pagination-dots" role="tablist" aria-label="Project pagination">
                    {projects.map((project, index) => (
                      <button
                        key={`dot-${project.id}`}
                        type="button"
                        role="tab"
                        aria-selected={index === safeActiveIndex}
                        aria-label={`Jump to project ${index + 1}: ${project.title}`}
                        className={`projects-pagination-dot${index === safeActiveIndex ? ' is-active' : ''}`}
                        onClick={() => selectProject(index)}
                      />
                    ))}
                  </div>
                  <span className="projects-carousel-counter" aria-live="polite">
                    {counterText}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
