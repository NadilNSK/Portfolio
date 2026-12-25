import { useEffect, useState } from 'react';
import { BarChart3, Code2, ExternalLink, FileText, X } from 'lucide-react';
import {
  getAllProjectTechnologies,
  getProjectMediaEntries,
  PROJECT_TYPES,
} from '../../lib/projectSchema';

export default function ProjectPreviewModal({ project, onClose }) {
  const [shotIdx, setShotIdx] = useState(0);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!project) return null;

  const isAnalytics = project.projectType === PROJECT_TYPES.DATA_ANALYTICS;
  const media = getProjectMediaEntries(project);
  const currentMedia = media[shotIdx] || media[0] || null;
  const allTech = getAllProjectTechnologies(project);

  return (
    <div
      className="admin-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-preview-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="admin-modal-card">
        <div className="admin-modal-header">
          <div>
            <span className={`admin-type-pill admin-type-pill--${project.projectType}`}>
              {isAnalytics ? <BarChart3 size={13} aria-hidden="true" /> : <Code2 size={13} aria-hidden="true" />}
              {isAnalytics ? 'Data Analytics' : 'Software Engineering'}
            </span>
            <h2 id="admin-preview-heading">{project.title}</h2>
            {project.subtitle && <p className="admin-preview-subtitle">{project.subtitle}</p>}
          </div>
          <button
            type="button"
            className="admin-icon-btn"
            onClick={onClose}
            aria-label="Close preview"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="admin-modal-body">
          {currentMedia && (
            <div className="admin-preview-media-wrap">
              <div className={`admin-preview-viewport${isAnalytics ? ' is-analytics' : ''}`}>
                <img src={currentMedia.url} alt={`${project.title} screenshot`} />
                {currentMedia.caption && (
                  <span className="admin-preview-caption">{currentMedia.caption}</span>
                )}
              </div>
              {media.length > 1 && (
                <div className="admin-preview-thumbs">
                  {media.map((entry, idx) => (
                    <button
                      key={`${entry.url}-${idx}`}
                      type="button"
                      className={`admin-preview-thumb${idx === shotIdx ? ' is-active' : ''}`}
                      onClick={() => setShotIdx(idx)}
                    >
                      <img src={entry.url} alt={entry.caption || `Page ${idx + 1}`} />
                      {entry.caption && <span>{entry.caption}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {isAnalytics && project.keyMetrics.length > 0 && (
            <div className="admin-preview-kpis">
              {project.keyMetrics.map((metric, idx) => (
                <div key={`prev-kpi-${idx}`} className="admin-preview-kpi-card">
                  <strong>{metric.value}</strong>
                  <span>{metric.name}</span>
                  {metric.description && <small>{metric.description}</small>}
                </div>
              ))}
            </div>
          )}

          <p className="admin-preview-description">
            {project.detailedDescription || project.shortSummary}
          </p>

          {isAnalytics ? (
            <div className="admin-preview-sections">
              {project.businessProblem && (
                <div className="admin-preview-block">
                  <h3>Business Problem</h3>
                  <p>{project.businessProblem}</p>
                </div>
              )}
              {project.projectObjectives.length > 0 && (
                <div className="admin-preview-block">
                  <h3>Objectives</h3>
                  <ul>
                    {project.projectObjectives.map((obj, idx) => (
                      <li key={`obj-${idx}`}>{obj}</li>
                    ))}
                  </ul>
                </div>
              )}
              {project.datasetInformation && (
                <div className="admin-preview-block">
                  <h3>Dataset Information</h3>
                  <p>{project.datasetInformation}</p>
                </div>
              )}
              {project.dataCleaning && (
                <div className="admin-preview-block">
                  <h3>Data Cleaning & Preparation</h3>
                  <p>{project.dataCleaning}</p>
                </div>
              )}
              {project.methodology && (
                <div className="admin-preview-block">
                  <h3>Analysis Methodology</h3>
                  <p>{project.methodology}</p>
                </div>
              )}
              {project.keyFindings.length > 0 && (
                <div className="admin-preview-block">
                  <h3>Key Analytical Findings</h3>
                  <ul>
                    {project.keyFindings.map((finding, idx) => (
                      <li key={`f-${idx}`}>
                        <strong>{finding.title}</strong>
                        {finding.description ? ` — ${finding.description}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {project.recommendations.length > 0 && (
                <div className="admin-preview-block">
                  <h3>Business Recommendations</h3>
                  <ul>
                    {project.recommendations.map((rec, idx) => (
                      <li key={`r-${idx}`}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            project.keyFeatures.length > 0 && (
              <div className="admin-preview-block">
                <h3>Key Implemented Features</h3>
                <ul>
                  {project.keyFeatures.map((feat, idx) => (
                    <li key={`feat-${idx}`}>{feat}</li>
                  ))}
                </ul>
              </div>
            )
          )}

          {allTech.length > 0 && (
            <div className="admin-preview-block">
              <h3>Tools & Technologies</h3>
              <div className="admin-tag-list">
                {allTech.map((tech) => (
                  <span key={tech} className="admin-tag-chip">{tech}</span>
                ))}
              </div>
            </div>
          )}

          <div className="admin-preview-links">
            {isAnalytics && project.dashboardUrl && (
              <a href={project.dashboardUrl} target="_blank" rel="noreferrer" className="admin-btn admin-btn--primary admin-btn--sm">
                <ExternalLink size={15} aria-hidden="true" />
                View Dashboard
              </a>
            )}
            {!isAnalytics && project.liveDemoUrl && (
              <a href={project.liveDemoUrl} target="_blank" rel="noreferrer" className="admin-btn admin-btn--primary admin-btn--sm">
                <ExternalLink size={15} aria-hidden="true" />
                Live Demo
              </a>
            )}
            {project.githubUrl && (
              <a href={project.githubUrl} target="_blank" rel="noreferrer" className="admin-btn admin-btn--secondary admin-btn--sm">
                <i className="bx bxl-github" aria-hidden="true" />
                GitHub Repository
              </a>
            )}
            {isAnalytics && project.caseStudyUrl && (
              <a href={project.caseStudyUrl} target="_blank" rel="noreferrer" className="admin-btn admin-btn--ghost admin-btn--sm">
                <FileText size={15} aria-hidden="true" />
                Case Study
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
