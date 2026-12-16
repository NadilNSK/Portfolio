import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { skillCategories } from '../data/portfolioData';
import {
  buildRadialLayout,
  buildTabletRadialLayout,
  INITIAL_SKILLS_STATE,
  selectSkillsViewState,
  skillsInteractionReducer,
} from '../lib/skillsRadial';

const DEVICON_BASE = 'https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/';
const STAGE_COLLAPSE_DELAY_MS = 220;

function detectViewportMode() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'desktop';
  if (window.matchMedia('(max-width: 640px)').matches) return 'mobile';
  if (window.matchMedia('(max-width: 960px)').matches) return 'tablet';
  return 'desktop';
}

function CpuMicrochipSvg() {
  return (
    <svg className="skills-cpu-svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <g className="skills-cpu-pins">
        {[28, 38, 48, 58, 68].map((pos) => (
          <g key={pos}>
            <line x1={pos} y1="6" x2={pos} y2="17" />
            <line x1={pos} y1="79" x2={pos} y2="90" />
            <line x1="6" y1={pos} x2="17" y2={pos} />
            <line x1="79" y1={pos} x2="90" y2={pos} />
          </g>
        ))}
      </g>
      <rect className="skills-cpu-frame" x="17" y="17" width="62" height="62" rx="10" />
      <rect className="skills-cpu-inner-ring" x="24" y="24" width="48" height="48" rx="6" />
      <circle className="skills-cpu-via" cx="22.5" cy="22.5" r="1.5" />
      <circle className="skills-cpu-via" cx="73.5" cy="22.5" r="1.5" />
      <circle className="skills-cpu-via" cx="22.5" cy="73.5" r="1.5" />
      <circle className="skills-cpu-via" cx="73.5" cy="73.5" r="1.5" />
      <rect className="skills-cpu-die" x="32" y="32" width="32" height="32" rx="5" />
      <path className="skills-cpu-traces" d="M24 48H32M64 48H72M48 24V32M48 64V72" />
      <path className="skills-cpu-glyph" d="M43 43L38 48L43 53M53 43L58 48L53 53M49.5 41.5L46.5 54.5" />
    </svg>
  );
}

function CategoryIcon({ iconKey }) {
  switch (iconKey) {
    case 'frontend':
      return (
        <svg className="skills-category-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
          <rect x="6" y="9" width="36" height="30" rx="5" fill="rgba(124, 240, 61, 0.1)" stroke="#7cf03d" strokeWidth="2.4" />
          <path d="M6 17H42" stroke="#7cf03d" strokeWidth="2.2" />
          <circle cx="12" cy="13" r="1.6" fill="#f6c944" />
          <circle cx="17.5" cy="13" r="1.6" fill="#7cf03d" />
          <circle cx="23" cy="13" r="1.6" fill="#a8f878" />
          <path d="M19 24L14 28.5L19 33M29 24L34 28.5L29 33M25.5 22.5L22.5 34.5" fill="none" stroke="#e9ffdb" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'backend':
      return (
        <svg className="skills-category-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
          <rect x="7" y="8" width="34" height="13" rx="3.5" fill="rgba(124, 240, 61, 0.1)" stroke="#7cf03d" strokeWidth="2.4" />
          <rect x="7" y="27" width="34" height="13" rx="3.5" fill="rgba(124, 240, 61, 0.1)" stroke="#7cf03d" strokeWidth="2.4" />
          <circle cx="14" cy="14.5" r="2" fill="#f6c944" />
          <circle cx="14" cy="33.5" r="2" fill="#7cf03d" />
          <path d="M21 14.5H34M21 33.5H34" stroke="#e9ffdb" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M24 21V27" stroke="#7cf03d" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'database':
      return (
        <svg className="skills-category-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
          <path d="M10 13V35C10 38.5 16.3 41 24 41C31.7 41 38 38.5 38 35V13" fill="rgba(124, 240, 61, 0.1)" stroke="#7cf03d" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="24" cy="13" rx="14" ry="5.5" fill="rgba(124, 240, 61, 0.18)" stroke="#e9ffdb" strokeWidth="2.4" />
          <path d="M10 20.5C10 24 16.3 26.5 24 26.5C31.7 26.5 38 24 38 20.5" fill="none" stroke="#7cf03d" strokeWidth="2.3" />
          <path d="M10 28C10 31.5 16.3 34 24 34C31.7 34 38 31.5 38 28" fill="none" stroke="#7cf03d" strokeWidth="2.3" />
          <circle cx="31.5" cy="13" r="1.6" fill="#f6c944" />
        </svg>
      );
    case 'mobile':
      return (
        <svg className="skills-category-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
          <rect x="13" y="5" width="22" height="38" rx="4.5" fill="rgba(124, 240, 61, 0.1)" stroke="#7cf03d" strokeWidth="2.4" />
          <path d="M20.5 10H27.5" stroke="#a8f878" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="17.5" y="15" width="13" height="8" rx="2" fill="rgba(233, 255, 219, 0.16)" stroke="#e9ffdb" strokeWidth="1.9" />
          <rect x="17.5" y="26" width="5.5" height="6" rx="1.5" fill="#7cf03d" opacity="0.8" />
          <rect x="25" y="26" width="5.5" height="6" rx="1.5" fill="#f6c944" opacity="0.85" />
          <circle cx="24" cy="37.5" r="1.8" fill="#e9ffdb" />
        </svg>
      );
    case 'tools':
    default:
      return (
        <svg className="skills-category-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
          <rect x="6" y="8" width="36" height="32" rx="5" fill="rgba(124, 240, 61, 0.1)" stroke="#7cf03d" strokeWidth="2.4" />
          <path d="M6 16H42" stroke="#7cf03d" strokeWidth="2" />
          <circle cx="12" cy="12" r="1.6" fill="#f6c944" />
          <circle cx="17.5" cy="12" r="1.6" fill="#7cf03d" />
          <path d="M14 23.5L20.5 28L14 32.5" fill="none" stroke="#e9ffdb" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M24 32.5H34" stroke="#7cf03d" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
  }
}

export default function Skills({ categories = skillCategories } = {}) {
  const [viewportMode, setViewportMode] = useState(detectViewportMode);
  const [state, dispatch] = useReducer(skillsInteractionReducer, INITIAL_SKILLS_STATE);
  const { cpuPinned, pinnedCategory } = state;

  const isMobile = viewportMode === 'mobile';
  const isTablet = viewportMode === 'tablet';

  const stageRef = useRef(null);
  const cpuBtnRef = useRef(null);
  const categoryBtnRefs = useRef([]);
  const stageTimerRef = useRef(null);

  const desktopLayout = useMemo(() => buildRadialLayout(categories), [categories]);
  const tabletLayout = useMemo(() => buildTabletRadialLayout(categories), [categories]);
  const activeLayout = isTablet ? tabletLayout : desktopLayout;

  const clearTimers = useCallback(() => {
    if (stageTimerRef.current) {
      window.clearTimeout(stageTimerRef.current);
      stageTimerRef.current = null;
    }
  }, []);

  const collapseAll = useCallback((returnFocus = false) => {
    clearTimers();
    dispatch({ type: 'ESCAPE' });
    if (returnFocus && stageRef.current?.contains(document.activeElement) && document.activeElement !== cpuBtnRef.current) {
      cpuBtnRef.current?.focus();
    }
  }, [clearTimers]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mqMobile = window.matchMedia('(max-width: 640px)');
    const mqTablet = window.matchMedia('(max-width: 960px)');
    const onChange = () => {
      setViewportMode(detectViewportMode());
      clearTimers();
      dispatch({ type: 'VIEWPORT_CHANGE' });
    };
    mqMobile.addEventListener('change', onChange);
    mqTablet.addEventListener('change', onChange);
    return () => {
      mqMobile.removeEventListener('change', onChange);
      mqTablet.removeEventListener('change', onChange);
    };
  }, [clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  const { isExpanded, activeCategory, hoveredTarget } = selectSkillsViewState(state, isMobile);

  useEffect(() => {
    if (!isExpanded) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        collapseAll(true);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isExpanded, collapseAll]);

  const handleStagePointerEnter = (event) => {
    if (isMobile || event.pointerType === 'touch') return;
    if (isExpanded && stageTimerRef.current) {
      window.clearTimeout(stageTimerRef.current);
      stageTimerRef.current = null;
    }
  };

  const handleStagePointerLeave = (event) => {
    if (isMobile || event.pointerType === 'touch') return;
    clearTimers();
    stageTimerRef.current = window.setTimeout(() => {
      stageTimerRef.current = null;
      dispatch({ type: 'STAGE_LEAVE' });
    }, STAGE_COLLAPSE_DELAY_MS);
  };

  const handleCpuPointerEnter = (event) => {
    if (isMobile || event.pointerType === 'touch') return;
    clearTimers();
    dispatch({ type: 'CPU_ENTER' });
  };

  const handleCpuPointerLeave = (event) => {
    if (isMobile || event.pointerType === 'touch') return;
    dispatch({ type: 'CPU_LEAVE' });
  };

  const handleCpuClick = () => {
    clearTimers();
    dispatch({ type: 'CPU_CLICK', isMobile });
  };

  const handleCategoryPointerEnter = (categoryId, event) => {
    if (isMobile || event.pointerType === 'touch' || !isExpanded) return;
    clearTimers();
    dispatch({ type: 'CATEGORY_ENTER', categoryId });
  };

  const handleCategoryPointerLeave = (categoryId, event) => {
    if (isMobile || event.pointerType === 'touch') return;
    dispatch({ type: 'CATEGORY_POINTER_LEAVE', categoryId });
  };

  const handleTechPointerEnter = (categoryId, techName, event) => {
    if (isMobile || event.pointerType === 'touch' || !isExpanded || activeCategory !== categoryId) return;
    clearTimers();
    dispatch({ type: 'TECH_ENTER', categoryId, techKey: `${categoryId}:${techName}` });
  };

  const handleTechPointerLeave = (categoryId, techName, event) => {
    if (isMobile || event.pointerType === 'touch') return;
    dispatch({ type: 'TECH_LEAVE', techKey: `${categoryId}:${techName}` });
  };

  const handleCategoryClick = (categoryId) => {
    clearTimers();
    dispatch({ type: 'CATEGORY_CLICK', categoryId, isMobile });
  };

  const handleCpuFocus = (event) => {
    if (event.currentTarget.matches(':focus-visible')) {
      dispatch({ type: 'CPU_FOCUS_VISIBLE' });
    }
  };

  const handleCategoryFocus = (categoryId, event) => {
    if (event.currentTarget.matches(':focus-visible')) {
      dispatch({ type: 'CATEGORY_FOCUS_VISIBLE', categoryId, isMobile });
    }
  };

  const handleStageBlurCapture = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      dispatch({ type: 'STAGE_BLUR_OUTSIDE' });
    }
  };

  const handleCpuKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      dispatch({
        type: 'KEYBOARD_SELECT_CATEGORY',
        categoryId: activeLayout.categories[0]?.id || null,
        isMobile,
        openCpu: !isExpanded,
      });
      window.requestAnimationFrame(() => categoryBtnRefs.current[0]?.focus());
    }
  };

  const handleCategoryKeyDown = (index, event) => {
    const count = activeLayout.categories.length;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = (index + 1) % count;
      dispatch({ type: 'KEYBOARD_SELECT_CATEGORY', categoryId: activeLayout.categories[nextIndex].id, isMobile });
      categoryBtnRefs.current[nextIndex]?.focus();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIndex = (index - 1 + count) % count;
      dispatch({ type: 'KEYBOARD_SELECT_CATEGORY', categoryId: activeLayout.categories[prevIndex].id, isMobile });
      categoryBtnRefs.current[prevIndex]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      dispatch({ type: 'KEYBOARD_SELECT_CATEGORY', categoryId: activeLayout.categories[0].id, isMobile });
      categoryBtnRefs.current[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      const last = activeLayout.categories[count - 1];
      dispatch({ type: 'KEYBOARD_SELECT_CATEGORY', categoryId: last.id, isMobile });
      categoryBtnRefs.current[count - 1]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      collapseAll(true);
    }
  };

  const activeCategoryData = activeLayout.categories.find((cat) => cat.id === activeCategory) || null;
  const isCpuHovered = hoveredTarget === 'cpu';

  return (
    <section
      className="skills-grid"
      id="skills-grid"
      data-mode={viewportMode}
      aria-labelledby="skills-heading"
    >
      <div className="skills-header">
        <h2 className="heading" id="skills-heading">My <span>Skills</span></h2>
        <p className="skills-subtitle">
          {isMobile
            ? 'Tap the CPU core, then pick a category to inspect its stack.'
            : 'Hover or click the central CPU to reveal categories, then explore each technology cluster.'}
        </p>
      </div>

      {viewportMode === 'desktop' && (
        <div
          ref={stageRef}
          className="skills-radial-stage"
          data-expanded={isExpanded}
          data-has-active={Boolean(activeCategory)}
          onPointerEnter={handleStagePointerEnter}
          onPointerLeave={handleStagePointerLeave}
          onBlurCapture={handleStageBlurCapture}
        >
          <svg
            className="skills-radial-svg"
            viewBox={`0 0 ${desktopLayout.viewBox.width} ${desktopLayout.viewBox.height}`}
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
            focusable="false"
          >
            {desktopLayout.categories.map((category) => {
              const isCatActive = activeCategory === category.id;
              const isCatDimmed = Boolean(activeCategory) && !isCatActive;
              return (
                <g key={category.id} className="skills-svg-branch">
                  <path
                    className="skills-trace-base"
                    d={category.primaryPath}
                    pathLength="100"
                    data-expanded={isExpanded}
                    data-active={isCatActive}
                    data-dimmed={isCatDimmed}
                    style={{ '--branch-delay': `${category.index * 55}ms` }}
                  />
                  {category.items.map((tech) => (
                    <path
                      key={tech.name}
                      className="skills-subtrace"
                      d={tech.path}
                      pathLength="100"
                      data-visible={isExpanded && isCatActive}
                      style={{ '--tech-delay': `${tech.index * 50}ms` }}
                    />
                  ))}
                </g>
              );
            })}
          </svg>

          <div
            className="skills-cpu-anchor"
            style={{ left: desktopLayout.center.leftPct, top: desktopLayout.center.topPct }}
          >
            <button
              ref={cpuBtnRef}
              type="button"
              className="skills-cpu-node"
              aria-expanded={isExpanded}
              aria-pressed={cpuPinned}
              aria-label={isExpanded ? 'Collapse skill categories' : 'Explore skill categories'}
              data-expanded={isExpanded}
              data-hovered={isCpuHovered}
              data-pinned={cpuPinned}
              onPointerEnter={handleCpuPointerEnter}
              onPointerLeave={handleCpuPointerLeave}
              onClick={handleCpuClick}
              onFocus={handleCpuFocus}
              onKeyDown={handleCpuKeyDown}
            >
              <CpuMicrochipSvg />
              <span className="skills-cpu-caption">
                {isExpanded ? (cpuPinned ? 'PINNED' : 'TECH STACK') : 'HOVER CORE'}
              </span>
            </button>
          </div>

          {desktopLayout.categories.map((category, idx) => {
            const isCatActive = activeCategory === category.id;
            const isCatHovered = hoveredTarget === `category:${category.id}`;
            const isCatPinned = pinnedCategory === category.id;
            const isCatDimmed = Boolean(activeCategory) && !isCatActive;

            return (
              <div key={category.id} className="skills-branch-group">
                <div
                  className="skills-category-anchor"
                  data-active={isCatActive}
                  data-hovered={isCatHovered}
                  style={{ left: category.leftPct, top: category.topPct }}
                >
                  <button
                    ref={(el) => { categoryBtnRefs.current[idx] = el; }}
                    type="button"
                    className="skills-category-card"
                    tabIndex={isExpanded ? 0 : -1}
                    aria-hidden={!isExpanded}
                    aria-expanded={isExpanded && isCatActive}
                    aria-pressed={isCatPinned}
                    aria-controls={`skills-tech-list-${category.id}`}
                    data-expanded={isExpanded}
                    data-active={isCatActive}
                    data-hovered={isCatHovered}
                    data-pinned={isCatPinned}
                    data-dimmed={isCatDimmed}
                    style={{ '--branch-delay': `${category.index * 55 + 70}ms` }}
                    onPointerEnter={(e) => handleCategoryPointerEnter(category.id, e)}
                    onPointerLeave={(e) => handleCategoryPointerLeave(category.id, e)}
                    onClick={() => handleCategoryClick(category.id)}
                    onFocus={(e) => handleCategoryFocus(category.id, e)}
                    onKeyDown={(e) => handleCategoryKeyDown(idx, e)}
                  >
                    <CategoryIcon iconKey={category.iconKey} />
                    <span className="skills-category-name">{category.title}</span>
                    {isCatPinned && <span className="skills-pin-dot" aria-hidden="true" />}
                  </button>
                </div>

                <ul
                  id={`skills-tech-list-${category.id}`}
                  className="skills-tech-layer"
                  aria-label={`${category.title} technologies`}
                  aria-hidden={!(isExpanded && isCatActive)}
                >
                  {category.items.map((tech) => {
                    const showTech = isExpanded && isCatActive;
                    const isTechHovered = hoveredTarget === `tech:${category.id}:${tech.name}`;
                    return (
                      <li
                        key={tech.name}
                        className="skills-tech-anchor"
                        style={{
                          left: tech.leftPct,
                          top: tech.topPct,
                          '--tech-delay': `${tech.index * 55 + 60}ms`,
                        }}
                        data-visible={showTech}
                        data-hovered={isTechHovered}
                      >
                        <div
                          className="skills-tech-card"
                          data-hovered={isTechHovered}
                          onPointerEnter={(e) => handleTechPointerEnter(category.id, tech.name, e)}
                          onPointerLeave={(e) => handleTechPointerLeave(category.id, tech.name, e)}
                        >
                          <img
                            src={`${DEVICON_BASE}${tech.icon}`}
                            alt={`${tech.name} logo`}
                            width="48"
                            height="48"
                            loading="eager"
                            decoding="async"
                          />
                          <span>{tech.name}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {viewportMode === 'tablet' && (
        <div
          ref={stageRef}
          className="skills-tablet-stage"
          data-expanded={isExpanded}
          data-has-active={Boolean(activeCategory)}
          onPointerEnter={handleStagePointerEnter}
          onPointerLeave={handleStagePointerLeave}
          onBlurCapture={handleStageBlurCapture}
        >
          <div className="skills-tablet-hub">
            <svg
              className="skills-radial-svg"
              viewBox={`0 0 ${tabletLayout.viewBox.width} ${tabletLayout.viewBox.height}`}
              preserveAspectRatio="xMidYMid meet"
              aria-hidden="true"
              focusable="false"
            >
              {tabletLayout.categories.map((category) => {
                const isCatActive = activeCategory === category.id;
                const isCatDimmed = Boolean(activeCategory) && !isCatActive;
                return (
                  <path
                    key={category.id}
                    className="skills-trace-base"
                    d={category.primaryPath}
                    pathLength="100"
                    data-expanded={isExpanded}
                    data-active={isCatActive}
                    data-dimmed={isCatDimmed}
                    style={{ '--branch-delay': `${category.index * 55}ms` }}
                  />
                );
              })}
            </svg>

            <div
              className="skills-cpu-anchor"
              style={{ left: tabletLayout.center.leftPct, top: tabletLayout.center.topPct }}
            >
              <button
                ref={cpuBtnRef}
                type="button"
                className="skills-cpu-node skills-cpu-node--tablet"
                aria-expanded={isExpanded}
                aria-pressed={cpuPinned}
                aria-label={isExpanded ? 'Collapse skill categories' : 'Explore skill categories'}
                data-expanded={isExpanded}
                data-hovered={isCpuHovered}
                data-pinned={cpuPinned}
                onPointerEnter={handleCpuPointerEnter}
                onPointerLeave={handleCpuPointerLeave}
                onClick={handleCpuClick}
                onFocus={handleCpuFocus}
                onKeyDown={handleCpuKeyDown}
              >
                <CpuMicrochipSvg />
                <span className="skills-cpu-caption">
                  {isExpanded ? (cpuPinned ? 'PINNED' : 'TECH STACK') : 'CORE'}
                </span>
              </button>
            </div>

            {tabletLayout.categories.map((category, idx) => {
              const isCatActive = activeCategory === category.id;
              const isCatHovered = hoveredTarget === `category:${category.id}`;
              const isCatPinned = pinnedCategory === category.id;
              const isCatDimmed = Boolean(activeCategory) && !isCatActive;
              return (
                <div
                  key={category.id}
                  className="skills-category-anchor"
                  data-active={isCatActive}
                  data-hovered={isCatHovered}
                  style={{ left: category.leftPct, top: category.topPct }}
                >
                  <button
                    ref={(el) => { categoryBtnRefs.current[idx] = el; }}
                    type="button"
                    className="skills-category-card skills-category-card--tablet"
                    tabIndex={isExpanded ? 0 : -1}
                    aria-hidden={!isExpanded}
                    aria-expanded={isExpanded && isCatActive}
                    aria-pressed={isCatPinned}
                    aria-controls="skills-dock-panel"
                    data-expanded={isExpanded}
                    data-active={isCatActive}
                    data-hovered={isCatHovered}
                    data-pinned={isCatPinned}
                    data-dimmed={isCatDimmed}
                    style={{ '--branch-delay': `${category.index * 55 + 60}ms` }}
                    onPointerEnter={(e) => handleCategoryPointerEnter(category.id, e)}
                    onPointerLeave={(e) => handleCategoryPointerLeave(category.id, e)}
                    onClick={() => handleCategoryClick(category.id)}
                    onFocus={(e) => handleCategoryFocus(category.id, e)}
                    onKeyDown={(e) => handleCategoryKeyDown(idx, e)}
                  >
                    <CategoryIcon iconKey={category.iconKey} />
                    <span className="skills-category-name">{category.title}</span>
                    {isCatPinned && <span className="skills-pin-dot" aria-hidden="true" />}
                  </button>
                </div>
              );
            })}
          </div>

          <div
            id="skills-dock-panel"
            className="skills-tech-dock"
            data-open={Boolean(isExpanded && activeCategoryData)}
            aria-live="polite"
          >
            {isExpanded && activeCategoryData && (
              <>
                <svg className="skills-dock-connector" viewBox="0 0 180 24" aria-hidden="true" focusable="false">
                  <path d="M90 0V12M90 12C64 12 36 12 18 24M90 12C116 12 144 12 162 24" pathLength="100" />
                </svg>
                <p className="skills-dock-heading">
                  <span>{activeCategoryData.title}</span>
                  {pinnedCategory === activeCategoryData.id ? ' · Pinned' : ''}
                </p>
                <ul
                  key={activeCategoryData.id}
                  className="skills-dock-grid"
                  data-count={activeCategoryData.items.length}
                  aria-label={`${activeCategoryData.title} technologies`}
                >
                  {activeCategoryData.items.map((tech) => {
                    const isTechHovered = hoveredTarget === `tech:${activeCategoryData.id}:${tech.name}`;
                    return (
                      <li
                        key={tech.name}
                        className="skills-dock-item"
                        style={{ '--tech-delay': `${tech.index * 50}ms` }}
                      >
                        <div
                          className="skills-tech-card skills-tech-card--dock"
                          data-hovered={isTechHovered}
                          onPointerEnter={(e) => handleTechPointerEnter(activeCategoryData.id, tech.name, e)}
                          onPointerLeave={(e) => handleTechPointerLeave(activeCategoryData.id, tech.name, e)}
                        >
                          <img
                            src={`${DEVICON_BASE}${tech.icon}`}
                            alt={`${tech.name} logo`}
                            width="44"
                            height="44"
                            loading="eager"
                            decoding="async"
                          />
                          <span>{tech.name}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      {viewportMode === 'mobile' && (
        <div
          ref={stageRef}
          className="skills-mobile-compact"
          data-expanded={isExpanded}
          data-has-active={Boolean(activeCategory)}
          onBlurCapture={handleStageBlurCapture}
        >
          <div className="skills-mobile-cpu-wrap">
            <button
              ref={cpuBtnRef}
              type="button"
              className="skills-cpu-node skills-cpu-node--compact"
              aria-expanded={isExpanded}
              aria-pressed={cpuPinned}
              aria-label={isExpanded ? 'Collapse skill categories' : 'Tap to explore skill categories'}
              data-expanded={isExpanded}
              onClick={handleCpuClick}
              onFocus={handleCpuFocus}
              onKeyDown={handleCpuKeyDown}
            >
              <CpuMicrochipSvg />
              <span className="skills-cpu-caption">{isExpanded ? 'ACTIVE' : 'TAP CORE'}</span>
            </button>
          </div>

          <div className="skills-mobile-manifold" data-expanded={isExpanded} aria-hidden={!isExpanded}>
            <svg className="skills-mobile-manifold-svg" viewBox="0 0 320 22" aria-hidden="true" focusable="false">
              <path d="M160 0V10M160 10C106 10 66 10 58 22M160 10V22M160 10C214 10 254 10 262 22" pathLength="100" />
            </svg>

            <ul className="skills-mobile-cat-grid" aria-label="Skill categories">
              {desktopLayout.categories.map((category, idx) => {
                const isCatActive = isExpanded && activeCategory === category.id;
                const isCatDimmed = Boolean(activeCategory) && !isCatActive;
                return (
                  <li
                    key={category.id}
                    className="skills-mobile-cat-cell"
                    style={{ '--branch-delay': `${category.index * 45}ms` }}
                  >
                    <button
                      ref={(el) => { categoryBtnRefs.current[idx] = el; }}
                      type="button"
                      className="skills-category-card skills-category-card--mobile"
                      tabIndex={isExpanded ? 0 : -1}
                      aria-expanded={isCatActive}
                      aria-pressed={isCatActive}
                      aria-controls="skills-mobile-dock-panel"
                      data-expanded={isExpanded}
                      data-active={isCatActive}
                      data-dimmed={isCatDimmed}
                      onClick={() => handleCategoryClick(category.id)}
                      onFocus={(e) => handleCategoryFocus(category.id, e)}
                      onKeyDown={(e) => handleCategoryKeyDown(idx, e)}
                    >
                      <CategoryIcon iconKey={category.iconKey} />
                      <span className="skills-category-name">{category.title}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div
            id="skills-mobile-dock-panel"
            className="skills-tech-dock skills-tech-dock--mobile"
            data-open={Boolean(isExpanded && activeCategoryData)}
            aria-live="polite"
          >
            {isExpanded && activeCategoryData && (
              <>
                <svg className="skills-dock-connector" viewBox="0 0 180 18" aria-hidden="true" focusable="false">
                  <path d="M90 0V9M90 9C64 9 38 9 24 18M90 9C116 9 142 9 156 18" pathLength="100" />
                </svg>
                <p className="skills-dock-heading">
                  <span>{activeCategoryData.title}</span>
                </p>
                <ul
                  key={activeCategoryData.id}
                  className="skills-dock-grid skills-dock-grid--mobile"
                  data-count={activeCategoryData.items.length}
                  aria-label={`${activeCategoryData.title} technologies`}
                >
                  {activeCategoryData.items.map((tech) => (
                    <li
                      key={tech.name}
                      className="skills-dock-item"
                      style={{ '--tech-delay': `${tech.index * 45}ms` }}
                    >
                      <div className="skills-tech-card skills-tech-card--mobile">
                        <img
                          src={`${DEVICON_BASE}${tech.icon}`}
                          alt={`${tech.name} logo`}
                          width="38"
                          height="38"
                          loading="eager"
                          decoding="async"
                        />
                        <span>{tech.name}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      {!isMobile && (
        <p className="skills-stage-status" aria-live="polite">
          {!isExpanded && 'Hover or click the central CPU to expand 5 skill categories'}
          {isExpanded && !activeCategoryData && 'Hover a category card to view its technologies · Click to pin'}
          {isExpanded && activeCategoryData && (
            <>
              <span className="skills-status-highlight">{activeCategoryData.title}:</span>{' '}
              {activeCategoryData.items.map((item) => item.name).join(' · ')}
              {pinnedCategory ? ' · Pinned (Esc or click to unpin)' : ''}
            </>
          )}
        </p>
      )}
    </section>
  );
}
