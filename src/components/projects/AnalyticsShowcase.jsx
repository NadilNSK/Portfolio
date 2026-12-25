import { useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  FileText,
  Lightbulb,
  Maximize2,
  MonitorPlay,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  getAllProjectTechnologies,
  getProjectMediaEntries,
  isAllowedPublicEmbedUrl,
} from '../../lib/projectSchema';
import { clampProjectIndex, formatProjectNumber } from '../../lib/projectsShowcase';
import DashboardLightbox from './DashboardLightbox';

export default function AnalyticsShowcase({
  project,
  counterText,
  totalProjects,
  onPreviousProject,
  onNextProject,
}) {
  const [screenshotIdx, setScreenshotIdx] = useState(0);
  const [viewMode, setViewMode] = useState('screenshots'); // 'screenshots' | 'embed'
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const mediaEntries = useMemo(() => getProjectMediaEntries(project), [project]);
  const safeShotIdx = clampProjectIndex(screenshotIdx, mediaEntries.length);
  const activeMedia = mediaEntries[safeShotIdx] || null;
  const allTech = useMemo(() => getAllProjectTechnologies(project), [project]);
  const canShowEmbed = Boolean(project?.enableDashboardEmbed && isAllowedPublicEmbedUrl(project?.dashboardEmbedUrl));
  const showingEmbed = canShowEmbed && viewMode === 'embed';

  const hasContextCards = Boolean(
    project.businessProblem
    || project.projectObjectives.length > 0
    || project.datasetInformation
    || project.dataCleaning
    || project.methodology
  );
  const hasInsights = Boolean(project.keyFindings.length > 0 || project.recommendations.length > 0);

  return (
    <article
      className="analytics-showcase"
      aria-live="polite"
      aria-label={`Data Analytics project: ${project.title}`}
    >
      {/* Top Header Bar */}
      <div className="analytics-header-row">
        <div className="analytics-header-copy">
          <div className="projects-meta-bar">
            <span className="projects-meta-count">{counterText}</span>
            <span className="projects-meta-divider" aria-hidden="true" />
            <span className="projects-meta-category">{project.category}</span>
            {project.isFeatured && (
              <span className="projects-featured-inline-pill">
                <i className="bx bxs-star" aria-hidden="true" />
                Featured
              </span>
            )}
          </div>
          <h3 className="projects-featured-title analytics-title">{project.title}</h3>
          {project.subtitle && <p className="analytics-subtitle">{project.subtitle}</p>}
        </div>

        {totalProjects > 1 && (
          <div className="analytics-project-nav" role="group" aria-label="Switch analytics project">
            <button
              type="button"
              className="analytics-nav-btn"
              onClick={onPreviousProject}
              aria-label="Previous analytics project"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span className="analytics-nav-counter">{counterText}</span>
            <button
              type="button"
              className="analytics-nav-btn"
              onClick={onNextProject}
              aria-label="Next analytics project"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Primary 16:9 Power BI / Dashboard Visual Stage */}
      <div className="analytics-visual-card">
        <div className="analytics-visual-toolbar">
          <div className="analytics-visual-status">
            <BarChart3 size={15} aria-hidden="true" />
            <span>
              {showingEmbed
                ? 'Interactive Public Report'
                : activeMedia?.caption
                  ? activeMedia.caption
                  : 'Dashboard Preview (16:9)'}
            </span>
            {!showingEmbed && mediaEntries.length > 1 && (
              <span className="analytics-page-count">
                Page {formatProjectNumber(safeShotIdx + 1)} / {formatProjectNumber(mediaEntries.length)}
              </span>
            )}
          </div>

          <div className="analytics-visual-controls">
            {canShowEmbed && (
              <div className="analytics-mode-toggle" role="group" aria-label="Dashboard view mode">
                <button
                  type="button"
                  className={`analytics-mode-btn${!showingEmbed ? ' is-active' : ''}`}
                  onClick={() => setViewMode('screenshots')}
                >
                  Screenshots
                </button>
                <button
                  type="button"
                  className={`analytics-mode-btn${showingEmbed ? ' is-active' : ''}`}
                  onClick={() => setViewMode('embed')}
                >
                  <MonitorPlay size={14} aria-hidden="true" />
                  Interactive
                </button>
              </div>
            )}

            {!showingEmbed && activeMedia && (
              <button
                type="button"
                className="analytics-enlarge-btn"
                onClick={() => setLightboxOpen(true)}
                aria-label="Enlarge dashboard screenshot"
              >
                <Maximize2 size={14} aria-hidden="true" />
                <span>Enlarge</span>
              </button>
            )}
          </div>
        </div>

        <div className="analytics-viewport-16x9">
          {showingEmbed ? (
            <iframe
              src={project.dashboardEmbedUrl}
              title={`${project.title} interactive report`}
              className="analytics-embed-iframe"
              loading="lazy"
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-popups"
              allowFullScreen
            />
          ) : activeMedia ? (
            <>
              <img
                src={activeMedia.url}
                alt={activeMedia.caption ? `${project.title} — ${activeMedia.caption}` : `${project.title} dashboard preview`}
                className="analytics-dashboard-img"
                decoding="async"
                onClick={() => setLightboxOpen(true)}
              />
              {mediaEntries.length > 1 && (
                <>
                  <button
                    type="button"
                    className="analytics-slide-arrow analytics-slide-arrow--prev"
                    onClick={() => setScreenshotIdx((safeShotIdx - 1 + mediaEntries.length) % mediaEntries.length)}
                    aria-label="Previous report page"
                  >
                    <ChevronLeft size={20} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="analytics-slide-arrow analytics-slide-arrow--next"
                    onClick={() => setScreenshotIdx((safeShotIdx + 1) % mediaEntries.length)}
                    aria-label="Next report page"
                  >
                    <ChevronRight size={20} aria-hidden="true" />
                  </button>
                </>
              )}
            </>
          ) : (
            <div className="analytics-empty-media" aria-hidden="true">
              <BarChart3 size={36} />
              <span>No dashboard screenshot uploaded yet</span>
            </div>
          )}
        </div>

        {!showingEmbed && mediaEntries.length > 1 && (
          <div className="analytics-pages-strip" role="group" aria-label="Dashboard report pages">
            {mediaEntries.map((entry, idx) => (
              <button
                key={`${entry.url}-${idx}`}
                type="button"
                className={`analytics-page-thumb${idx === safeShotIdx ? ' is-active' : ''}`}
                onClick={() => setScreenshotIdx(idx)}
                aria-pressed={idx === safeShotIdx}
                aria-label={entry.caption ? `View report page: ${entry.caption}` : `View report page ${idx + 1}`}
              >
                <img src={entry.url} alt="" aria-hidden="true" loading="lazy" decoding="async" />
                <span className="analytics-page-label">
                  {entry.caption || `Page ${formatProjectNumber(idx + 1)}`}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* KPI Metrics Strip (Only populated KPIs from Supabase) */}
      {project.keyMetrics.length > 0 && (
        <div className="analytics-kpi-grid" aria-label="Key Performance Indicators">
          {project.keyMetrics.map((metric, idx) => (
            <div key={`kpi-${project.id}-${idx}`} className="analytics-kpi-card">
              <span className="analytics-kpi-value">{metric.value}</span>
              <span className="analytics-kpi-name">{metric.name}</span>
              {metric.description && <p className="analytics-kpi-desc">{metric.description}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Overview, Actions & Tech Stack */}
      <div className="analytics-overview-row">
        <div className="analytics-overview-main">
          {(project.detailedDescription || project.shortSummary) && (
            <p className="projects-featured-description">
              {project.detailedDescription || project.shortSummary}
            </p>
          )}

          {allTech.length > 0 && (
            <div className="analytics-tech-row">
              <span className="projects-detail-label">Tools &amp; Technologies</span>
              <ul className="projects-tech-badges" aria-label="Analytics tools and technologies">
                {allTech.map((tech) => (
                  <li key={`${project.id}-tech-${tech}`} className="projects-tech-badge">
                    {tech}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {(project.dashboardUrl || project.githubUrl || project.caseStudyUrl) && (
          <div className="analytics-actions">
            {project.dashboardUrl && (
              <a
                href={project.dashboardUrl}
                className="projects-cta projects-cta--primary"
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} aria-hidden="true" />
                View Dashboard
              </a>
            )}
            {project.githubUrl && (
              <a
                href={project.githubUrl}
                className={`projects-cta ${project.dashboardUrl ? 'projects-cta--secondary' : 'projects-cta--primary'}`}
                target="_blank"
                rel="noreferrer"
              >
                <i className="bx bxl-github" aria-hidden="true" />
                View GitHub Repository
              </a>
            )}
            {project.caseStudyUrl && (
              <a
                href={project.caseStudyUrl}
                className="projects-cta projects-cta--secondary"
                target="_blank"
                rel="noreferrer"
              >
                <FileText size={15} aria-hidden="true" />
                View Case Study
              </a>
            )}
          </div>
        )}
      </div>

      {/* Business Problem, Objectives, Dataset, Cleaning & Methodology */}
      {hasContextCards && (
        <div className="analytics-detail-grid">
          {(project.businessProblem || project.projectObjectives.length > 0) && (
            <div className="analytics-info-card">
              <h4 className="analytics-card-heading">
                <Target size={15} aria-hidden="true" />
                Business Problem &amp; Objectives
              </h4>
              {project.businessProblem && (
                <p className="analytics-card-text">{project.businessProblem}</p>
              )}
              {project.projectObjectives.length > 0 && (
                <ul className="projects-features-list analytics-card-list">
                  {project.projectObjectives.map((obj, idx) => (
                    <li key={`${project.id}-obj-${idx}`}>
                      <span className="projects-feature-bullet" aria-hidden="true" />
                      <span>{obj}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {(project.datasetInformation || project.dataCleaning || project.methodology) && (
            <div className="analytics-info-card">
              <h4 className="analytics-card-heading">
                <Database size={15} aria-hidden="true" />
                Data Preparation &amp; Methodology
              </h4>
              {project.datasetInformation && (
                <div className="analytics-subblock">
                  <span className="analytics-sublabel">Dataset</span>
                  <p className="analytics-card-text">{project.datasetInformation}</p>
                </div>
              )}
              {project.dataCleaning && (
                <div className="analytics-subblock">
                  <span className="analytics-sublabel">Cleaning &amp; Preparation</span>
                  <p className="analytics-card-text">{project.dataCleaning}</p>
                </div>
              )}
              {project.methodology && (
                <div className="analytics-subblock">
                  <span className="analytics-sublabel">Analysis Methodology</span>
                  <p className="analytics-card-text">{project.methodology}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Key Analytical Findings & Recommendations */}
      {hasInsights && (
        <div className="analytics-detail-grid">
          {project.keyFindings.length > 0 && (
            <div className="analytics-info-card">
              <h4 className="analytics-card-heading">
                <Lightbulb size={15} aria-hidden="true" />
                Key Analytical Findings
              </h4>
              <ul className="analytics-findings-list">
                {project.keyFindings.map((finding, idx) => (
                  <li key={`${project.id}-finding-${idx}`} className="analytics-finding-item">
                    <strong>{finding.title}</strong>
                    {finding.description && <p>{finding.description}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {project.recommendations.length > 0 && (
            <div className="analytics-info-card">
              <h4 className="analytics-card-heading">
                <Sparkles size={15} aria-hidden="true" />
                Business Recommendations
              </h4>
              <ul className="projects-features-list analytics-card-list">
                {project.recommendations.map((rec, idx) => (
                  <li key={`${project.id}-rec-${idx}`}>
                    <span className="projects-feature-bullet" aria-hidden="true" />
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {lightboxOpen && (
        <DashboardLightbox
          entries={mediaEntries}
          activeIndex={safeShotIdx}
          projectTitle={project.title}
          onSelect={setScreenshotIdx}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </article>
  );
}
