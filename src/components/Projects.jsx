import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChartNoAxesCombined, Code2 } from 'lucide-react';
import { initialProjectsData } from '../data/initialProjects';
import {
  fetchPublishedProjectCounts,
  fetchPublishedProjects,
  fetchPublishedProjectsByType,
} from '../lib/projectsApi';
import {
  filterPublishedProjects,
  getGroupedTechnologies,
  getProjectMediaGallery,
  normalizeProjectRecord,
  normalizeProjectType,
  PROJECT_TYPES,
} from '../lib/projectSchema';
import {
  clampProjectIndex,
  classifyImageOrientation,
  formatProjectCounter,
  formatProjectNumber,
  stepProjectIndex,
} from '../lib/projectsShowcase';
import {
  buildProjectPath,
  findProjectBySlug,
  normalizePathname,
} from '../lib/routes';
import { isSupabaseConfigured } from '../lib/supabase';
import ProjectCategoryNav from './projects/ProjectCategoryNav';
import AnalyticsShowcase from './projects/AnalyticsShowcase';

function buildStaticDataset(explicitProjects) {
  const source = Array.isArray(explicitProjects) ? explicitProjects : initialProjectsData;
  const normalized = filterPublishedProjects(source.map(normalizeProjectRecord));
  const software = filterPublishedProjects(normalized, PROJECT_TYPES.SOFTWARE_ENGINEERING);
  const analytics = filterPublishedProjects(normalized, PROJECT_TYPES.DATA_ANALYTICS);
  return {
    byType: {
      [PROJECT_TYPES.SOFTWARE_ENGINEERING]: software,
      [PROJECT_TYPES.DATA_ANALYTICS]: analytics,
    },
    counts: {
      [PROJECT_TYPES.SOFTWARE_ENGINEERING]: software.length,
      [PROJECT_TYPES.DATA_ANALYTICS]: analytics.length,
      total: normalized.length,
    },
  };
}

export default function Projects({
  initialProjects = null,
  initialCategory = PROJECT_TYPES.SOFTWARE_ENGINEERING,
  routeProjectSlug = null,
  routeCategory = null,
  onProjectPathChange = null,
}) {
  const hasExplicitInitial = Array.isArray(initialProjects);
  const supabaseEnabled = !hasExplicitInitial && isSupabaseConfigured();
  const normalizedRouteSlug = routeProjectSlug ? String(routeProjectSlug).trim().toLowerCase() : null;

  const staticBundle = useMemo(
    () => (supabaseEnabled ? null : buildStaticDataset(initialProjects)),
    [initialProjects, supabaseEnabled]
  );

  const initialRouteMatch = useMemo(
    () => (staticBundle && normalizedRouteSlug ? findProjectBySlug(staticBundle.byType, normalizedRouteSlug) : null),
    [staticBundle, normalizedRouteSlug]
  );

  const [activeCategory, setActiveCategory] = useState(() => (
    initialRouteMatch
      ? initialRouteMatch.category
      : normalizeProjectType(routeCategory || initialCategory)
  ));
  const [projectsByType, setProjectsByType] = useState(() => (
    staticBundle ? staticBundle.byType : {}
  ));
  const [counts, setCounts] = useState(() => (
    staticBundle
      ? staticBundle.counts
      : {
          [PROJECT_TYPES.SOFTWARE_ENGINEERING]: 0,
          [PROJECT_TYPES.DATA_ANALYTICS]: 0,
          total: 0,
        }
  ));
  const [countsLoading, setCountsLoading] = useState(() => supabaseEnabled);
  const [loading, setLoading] = useState(() => supabaseEnabled);
  const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(() => (
    initialRouteMatch ? initialRouteMatch.index : 0
  ));
  const [activeScreenshotIndex, setActiveScreenshotIndex] = useState(0);
  const [orientationByUrl, setOrientationByUrl] = useState({});

  const thumbRefs = useRef([]);
  const carouselTrackRef = useRef(null);
  const featuredImgRef = useRef(null);
  const hasInteractedRef = useRef(Boolean(initialRouteMatch));
  const touchStartRef = useRef(null);
  const activeProjectIdRef = useRef('');
  const activeCategoryRef = useRef(activeCategory);
  const cacheRef = useRef(staticBundle ? { ...staticBundle.byType } : {});
  const refreshingRef = useRef(false);
  const initialRouteSlugRef = useRef(normalizedRouteSlug);
  const lastSyncedSlugRef = useRef(normalizedRouteSlug);

  useEffect(() => {
    activeCategoryRef.current = activeCategory;
  }, [activeCategory]);

  const syncUrlForProject = useCallback((slug, category, { replace = false } = {}) => {
    const cleanSlug = slug ? String(slug).trim().toLowerCase() : null;
    const nextPath = cleanSlug ? buildProjectPath(cleanSlug) : '/projects';
    const historyState = { projectSlug: cleanSlug, projectCategory: category || null };
    lastSyncedSlugRef.current = cleanSlug;

    if (typeof onProjectPathChange === 'function') {
      onProjectPathChange(nextPath, { replace, state: historyState });
      return;
    }

    if (typeof window !== 'undefined' && window.history) {
      const normalizedCurrent = normalizePathname(window.location.pathname);
      if (normalizedCurrent !== nextPath) {
        const method = replace ? 'replaceState' : 'pushState';
        window.history[method](historyState, '', nextPath);
      }
    }
  }, [onProjectPathChange]);

  const fetchCategoryLive = useCallback(async (
    categoryType,
    { showSpinner = true, preserveSelection = false, syncUrlOnLoad = false } = {}
  ) => {
    if (!supabaseEnabled) return;
    const normalizedType = normalizeProjectType(categoryType);
    if (showSpinner) setLoading(true);
    setError('');

    try {
      const published = await fetchPublishedProjectsByType(normalizedType);
      cacheRef.current[normalizedType] = published;
      setProjectsByType((prev) => ({ ...prev, [normalizedType]: published }));
      setCounts((prev) => ({
        ...prev,
        [normalizedType]: published.length,
        total:
          (normalizedType === PROJECT_TYPES.SOFTWARE_ENGINEERING
            ? published.length
            : (prev[PROJECT_TYPES.SOFTWARE_ENGINEERING] || 0))
          + (normalizedType === PROJECT_TYPES.DATA_ANALYTICS
            ? published.length
            : (prev[PROJECT_TYPES.DATA_ANALYTICS] || 0)),
      }));

      if (activeCategoryRef.current === normalizedType) {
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
        if (syncUrlOnLoad) {
          if (published[0]?.slug) {
            syncUrlForProject(published[0].slug, normalizedType);
          } else if (lastSyncedSlugRef.current) {
            syncUrlForProject(null, normalizedType);
          }
        }
      }
    } catch (err) {
      if (activeCategoryRef.current === normalizedType) {
        setError(err?.message || 'Unable to load projects right now.');
      }
    } finally {
      if (showSpinner && activeCategoryRef.current === normalizedType) {
        setLoading(false);
      }
    }
  }, [supabaseEnabled, syncUrlForProject]);

  useEffect(() => {
    if (!supabaseEnabled) return undefined;
    let active = true;
    const initialType = activeCategoryRef.current;
    const initialSlug = initialRouteSlugRef.current;

    refreshingRef.current = true;
    const loadInitial = initialSlug
      ? fetchPublishedProjects().then((allPublished) => {
          if (!active) return;
          const byType = {
            [PROJECT_TYPES.SOFTWARE_ENGINEERING]: filterPublishedProjects(
              allPublished,
              PROJECT_TYPES.SOFTWARE_ENGINEERING
            ),
            [PROJECT_TYPES.DATA_ANALYTICS]: filterPublishedProjects(
              allPublished,
              PROJECT_TYPES.DATA_ANALYTICS
            ),
          };
          cacheRef.current = byType;
          setProjectsByType(byType);
          setCounts({
            [PROJECT_TYPES.SOFTWARE_ENGINEERING]: byType[PROJECT_TYPES.SOFTWARE_ENGINEERING].length,
            [PROJECT_TYPES.DATA_ANALYTICS]: byType[PROJECT_TYPES.DATA_ANALYTICS].length,
            total: allPublished.length,
          });

          const targetSlug = lastSyncedSlugRef.current || initialSlug;
          const match = findProjectBySlug(byType, targetSlug);
          if (match) {
            hasInteractedRef.current = true;
            activeCategoryRef.current = match.category;
            setActiveCategory(match.category);
            setActiveIndex(match.index);
            setActiveScreenshotIndex(0);
          } else {
            const fallbackList = byType[initialType] || [];
            setActiveIndex((prev) => clampProjectIndex(prev, fallbackList.length));
            setActiveScreenshotIndex(0);
          }
          setError('');
        })
      : Promise.all([
          fetchPublishedProjectsByType(initialType),
          fetchPublishedProjectCounts().catch(() => null),
        ]).then(([published, liveCounts]) => {
          if (!active) return;
          cacheRef.current[initialType] = published;
          setProjectsByType((prev) => ({ ...prev, [initialType]: published }));
          if (liveCounts) {
            setCounts(liveCounts);
          } else {
            setCounts((prev) => ({ ...prev, [initialType]: published.length }));
          }
          setActiveIndex((prev) => clampProjectIndex(prev, published.length));
          setActiveScreenshotIndex(0);
          setError('');
        });

    loadInitial
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load projects right now.');
      })
      .finally(() => {
        refreshingRef.current = false;
        if (active) {
          setLoading(false);
          setCountsLoading(false);
        }
      });

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || refreshingRef.current) return;
      refreshingRef.current = true;
      const currentType = activeCategoryRef.current;

      Promise.all([
        fetchPublishedProjectsByType(currentType),
        fetchPublishedProjectCounts().catch(() => null),
      ])
        .then(([published, liveCounts]) => {
          if (!active) return;
          cacheRef.current = { [currentType]: published };
          setProjectsByType({ [currentType]: published });
          if (liveCounts) setCounts(liveCounts);
          setActiveIndex((prev) => {
            if (activeProjectIdRef.current) {
              const keptIdx = published.findIndex((item) => item.id === activeProjectIdRef.current);
              if (keptIdx !== -1) return keptIdx;
            }
            return clampProjectIndex(prev, published.length);
          });
        })
        .catch(() => {
          // Keep currently rendered data on transient background failure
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

  useEffect(() => {
    if (normalizedRouteSlug === lastSyncedSlugRef.current) {
      if (!normalizedRouteSlug && routeCategory) {
        const targetCat = normalizeProjectType(routeCategory);
        if (targetCat !== activeCategoryRef.current) {
          queueMicrotask(() => {
            activeCategoryRef.current = targetCat;
            setActiveCategory(targetCat);
            setActiveIndex(0);
            setActiveScreenshotIndex(0);
          });
        }
      }
      return undefined;
    }

    lastSyncedSlugRef.current = normalizedRouteSlug;

    if (!normalizedRouteSlug) {
      const fallbackCat = routeCategory
        ? normalizeProjectType(routeCategory)
        : normalizeProjectType(initialCategory);
      queueMicrotask(() => {
        activeCategoryRef.current = fallbackCat;
        setActiveCategory(fallbackCat);
        setActiveIndex(0);
        setActiveScreenshotIndex(0);
      });
      return undefined;
    }

    const cachedMatch = findProjectBySlug(cacheRef.current, normalizedRouteSlug);
    if (cachedMatch) {
      queueMicrotask(() => {
        hasInteractedRef.current = true;
        activeCategoryRef.current = cachedMatch.category;
        setActiveCategory(cachedMatch.category);
        setActiveIndex(cachedMatch.index);
        setActiveScreenshotIndex(0);
        setLoading(false);
        setError('');
      });
      return undefined;
    }

    if (!supabaseEnabled) return undefined;
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setLoading(true);
        setError('');
      }
    });

    fetchPublishedProjects()
      .then((allPublished) => {
        if (!active) return;
        const byType = {
          [PROJECT_TYPES.SOFTWARE_ENGINEERING]: filterPublishedProjects(
            allPublished,
            PROJECT_TYPES.SOFTWARE_ENGINEERING
          ),
          [PROJECT_TYPES.DATA_ANALYTICS]: filterPublishedProjects(
            allPublished,
            PROJECT_TYPES.DATA_ANALYTICS
          ),
        };
        cacheRef.current = byType;
        setProjectsByType(byType);
        setCounts({
          [PROJECT_TYPES.SOFTWARE_ENGINEERING]: byType[PROJECT_TYPES.SOFTWARE_ENGINEERING].length,
          [PROJECT_TYPES.DATA_ANALYTICS]: byType[PROJECT_TYPES.DATA_ANALYTICS].length,
          total: allPublished.length,
        });
        setCountsLoading(false);

        const liveMatch = findProjectBySlug(byType, normalizedRouteSlug);
        if (liveMatch) {
          hasInteractedRef.current = true;
          activeCategoryRef.current = liveMatch.category;
          setActiveCategory(liveMatch.category);
          setActiveIndex(liveMatch.index);
          setActiveScreenshotIndex(0);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load projects right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialCategory, normalizedRouteSlug, routeCategory, supabaseEnabled]);

  const handleSelectCategory = useCallback((nextCategory) => {
    const normalized = normalizeProjectType(nextCategory);
    if (normalized === activeCategory) return;

    hasInteractedRef.current = false;
    activeCategoryRef.current = normalized;
    setActiveCategory(normalized);
    setActiveIndex(0);
    setActiveScreenshotIndex(0);
    setError('');

    const cachedList = cacheRef.current[normalized];
    if (!supabaseEnabled || Array.isArray(cachedList)) {
      setLoading(false);
      const list = Array.isArray(cachedList) ? cachedList : [];
      if (list[0]?.slug) {
        syncUrlForProject(list[0].slug, normalized);
      } else if (lastSyncedSlugRef.current) {
        syncUrlForProject(null, normalized);
      }
      return;
    }

    fetchCategoryLive(normalized, {
      showSpinner: true,
      preserveSelection: false,
      syncUrlOnLoad: true,
    });
  }, [activeCategory, fetchCategoryLive, supabaseEnabled, syncUrlForProject]);

  const projects = useMemo(
    () => projectsByType[activeCategory] || [],
    [activeCategory, projectsByType]
  );

  const safeActiveIndex = clampProjectIndex(activeIndex, projects.length);
  const activeProject = projects[safeActiveIndex] || null;
  const isAnalyticsCategory = activeCategory === PROJECT_TYPES.DATA_ANALYTICS;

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
    const clamped = clampProjectIndex(nextIndex, projects.length);
    setActiveIndex(clamped);
    setActiveScreenshotIndex(0);
    const nextProject = projects[clamped];
    if (nextProject?.slug) {
      syncUrlForProject(nextProject.slug, activeCategory);
    }
  }, [activeCategory, projects, syncUrlForProject]);

  const goPrevious = useCallback(() => {
    if (projects.length <= 1) return;
    selectProject(stepProjectIndex(safeActiveIndex, -1, projects.length));
  }, [projects.length, safeActiveIndex, selectProject]);

  const goNext = useCallback(() => {
    if (projects.length <= 1) return;
    selectProject(stepProjectIndex(safeActiveIndex, 1, projects.length));
  }, [projects.length, safeActiveIndex, selectProject]);

  useEffect(() => {
    if (!hasInteractedRef.current) return;
    const node = thumbRefs.current[safeActiveIndex];
    if (!node) return;
    const reduced = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const track = carouselTrackRef.current;
    if (track && typeof track.scrollTo === 'function') {
      const targetLeft = node.offsetLeft - (track.clientWidth - node.offsetWidth) / 2;
      track.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: reduced ? 'auto' : 'smooth',
      });
    } else if (typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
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

        <div className="projects-workspace">
          {/* LEFT COLUMN: Two Vertically Stacked Category Navigation Buttons */}
          <ProjectCategoryNav
            activeCategory={activeCategory}
            counts={counts}
            countsLoading={countsLoading}
            onSelectCategory={handleSelectCategory}
          />

          {/* RIGHT COLUMN: Dynamic Project Showcase */}
          <div
            id="projects-showcase-panel"
            role="tabpanel"
            aria-labelledby={`project-category-tab-${activeCategory}`}
            className="projects-showcase-column"
          >
            {loading && (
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
            )}

            {!loading && error && (
              <div className="projects-state-panel projects-state-panel--error" role="alert">
                <i className="bx bx-error-circle" aria-hidden="true" />
                <p>{error}</p>
                <button
                  type="button"
                  className="projects-cta projects-cta--primary"
                  onClick={() => fetchCategoryLive(activeCategory, { showSpinner: true, preserveSelection: false })}
                >
                  <i className="bx bx-refresh" aria-hidden="true" />
                  Retry Loading Projects
                </button>
              </div>
            )}

            {!loading && !error && projects.length === 0 && (
              <div className="projects-state-panel projects-empty-category">
                <span className="projects-empty-icon" aria-hidden="true">
                  {isAnalyticsCategory
                    ? <ChartNoAxesCombined size={30} strokeWidth={1.8} />
                    : <Code2 size={30} strokeWidth={1.8} />}
                </span>
                <h3>
                  {isAnalyticsCategory
                    ? 'Data Analytics & Business Intelligence'
                    : 'Software Engineering & Full-Stack Development'}
                </h3>
                <p>
                  {isAnalyticsCategory
                    ? 'No published Data Analytics projects are available yet. Power BI dashboards, SQL analyses, and Excel BI reports published in the Admin Dashboard will appear here automatically.'
                    : 'No published projects are available right now. Check back soon.'}
                </p>
              </div>
            )}

            {!loading && !error && activeProject && (
              <div
                className="projects-editorial"
                onKeyDown={handleCarouselKeyDown}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
              >
                {isAnalyticsCategory ? (
                  <AnalyticsShowcase
                    key={activeProject.id}
                    project={activeProject}
                    counterText={counterText}
                    totalProjects={projects.length}
                    onPreviousProject={goPrevious}
                    onNextProject={goNext}
                  />
                ) : (
                  /* Software Engineering Featured Showcase (Preserved Editorial Composition) */
                  <div className="projects-upper-zone">
                    <article
                      key={activeProject.id}
                      className="projects-featured"
                      aria-live="polite"
                      aria-label={`Featured project: ${activeProject.title}`}
                    >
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
                )}

                {/* Simplified Horizontal Project Carousel (Shared by Software Engineering & Data Analytics) */}
                <div className="projects-carousel-band" role="region" aria-label="Project showcase carousel">
                  <span className="projects-carousel-watermark" aria-hidden="true">
                    {isAnalyticsCategory ? 'DATA ANALYTICS' : 'SELECTED WORKS'}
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
                        ref={carouselTrackRef}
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
                                    {isAnalyticsCategory
                                      ? <ChartNoAxesCombined size={22} />
                                      : <i className="bx bx-code-alt" />}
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
        </div>
      </div>
    </section>
  );
}
