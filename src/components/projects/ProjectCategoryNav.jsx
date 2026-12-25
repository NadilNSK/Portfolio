import { ChartNoAxesCombined, Code2 } from 'lucide-react';
import { PROJECT_TYPE_LIST, PROJECT_TYPES } from '../../lib/projectSchema';
import { formatProjectNumber } from '../../lib/projectsShowcase';

const CATEGORY_ICONS = {
  [PROJECT_TYPES.SOFTWARE_ENGINEERING]: Code2,
  [PROJECT_TYPES.DATA_ANALYTICS]: ChartNoAxesCombined,
};

export default function ProjectCategoryNav({
  activeCategory,
  counts = {},
  countsLoading = false,
  onSelectCategory,
}) {
  const handleKeyDown = (event, currentIdx) => {
    const lastIdx = PROJECT_TYPE_LIST.length - 1;
    let nextIdx = null;
    if (event.key === 'ArrowDown') {
      nextIdx = currentIdx >= lastIdx ? 0 : currentIdx + 1;
    } else if (event.key === 'ArrowUp') {
      nextIdx = currentIdx <= 0 ? lastIdx : currentIdx - 1;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = lastIdx;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      onSelectCategory(PROJECT_TYPE_LIST[nextIdx].id);
    }
  };

  return (
    <aside className="projects-category-sidebar" aria-label="Project categories">
      <div
        className="projects-category-list"
        role="tablist"
        aria-label="Select project category"
        aria-orientation="vertical"
      >
        {PROJECT_TYPE_LIST.map((category, index) => {
          const Icon = CATEGORY_ICONS[category.id] || Code2;
          const isActive = activeCategory === category.id;
          const rawCount = counts[category.id];
          const countLabel = countsLoading && typeof rawCount !== 'number'
            ? '--'
            : formatProjectNumber(rawCount || 0);

          return (
            <button
              key={category.id}
              id={`project-category-tab-${category.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls="projects-showcase-panel"
              tabIndex={isActive ? 0 : -1}
              className={`projects-category-btn${isActive ? ' is-active' : ''}`}
              onClick={() => onSelectCategory(category.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              <span className="projects-category-accent" aria-hidden="true" />
              <span className="projects-category-icon" aria-hidden="true">
                <Icon size={20} strokeWidth={2} />
              </span>
              <span className="projects-category-copy">
                <span className="projects-category-title-row">
                  <span className="projects-category-title">{category.title}</span>
                  <span className="projects-category-count" aria-label={`${rawCount || 0} published projects`}>
                    {countLabel}
                  </span>
                </span>
                <span className="projects-category-subtitle">{category.subtitle}</span>
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
