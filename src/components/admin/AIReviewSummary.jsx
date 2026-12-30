import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FileCode2,
  HelpCircle,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';

export function EvidenceStatusBadge({ status }) {
  const normalized = String(status || 'NEEDS_REVIEW').toUpperCase();
  if (normalized === 'VERIFIED') {
    return (
      <span className="admin-ev-badge admin-ev-badge--verified">
        <CheckCircle2 size={12} aria-hidden="true" />
        VERIFIED
      </span>
    );
  }
  if (normalized === 'INFERRED') {
    return (
      <span className="admin-ev-badge admin-ev-badge--inferred">
        <HelpCircle size={12} aria-hidden="true" />
        INFERRED
      </span>
    );
  }
  return (
    <span className="admin-ev-badge admin-ev-badge--review">
      <AlertCircle size={12} aria-hidden="true" />
      NEEDS REVIEW
    </span>
  );
}

const TECH_GROUPS = [
  { key: 'frontendTech', label: 'Frontend' },
  { key: 'backendTech', label: 'Backend' },
  { key: 'databaseTech', label: 'Database' },
  { key: 'toolsApis', label: 'Tools & APIs' },
];

export default function AIReviewSummary({
  generated,
  analysisSummary,
  form,
  onToggleFeature,
  onToggleTech,
  onDismiss,
}) {
  const [showFiles, setShowFiles] = useState(false);
  const [showTechEvidence, setShowTechEvidence] = useState(false);

  if (!generated || !analysisSummary) return null;

  const activeFeatures = new Set((form?.keyFeatures || []).map((item) => item.toLowerCase()));
  const needsReviewTotal =
    (analysisSummary.inferredFeaturesCount || 0) + (analysisSummary.needsReviewFeaturesCount || 0);

  return (
    <section className="admin-ai-review" aria-labelledby="ai-review-heading">
      <div className="admin-ai-review-header">
        <div>
          <span className="admin-eyebrow">AI Analysis &amp; Verification Summary</span>
          <h3 id="ai-review-heading">
            <ShieldCheck size={18} aria-hidden="true" />
            Analyzed {analysisSummary.repoFullName}
            {analysisSummary.subpath ? ` / ${analysisSummary.subpath}` : ''}
          </h3>
          <p className="admin-field-hint">
            Branch <code>{analysisSummary.branch}</code> · Model <code>{analysisSummary.modelUsed}</code>
            {analysisSummary.durationMs ? ` · ${(analysisSummary.durationMs / 1000).toFixed(1)}s` : ''}
          </p>
        </div>

        {onDismiss && (
          <button
            type="button"
            className="admin-icon-btn"
            onClick={onDismiss}
            aria-label="Hide AI review summary"
            title="Hide review summary"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Key Metrics Bar */}
      <div className="admin-ai-metrics-grid">
        <div className="admin-ai-metric-card">
          <span className="admin-ai-metric-label">Source Files Inspected</span>
          <strong>
            {analysisSummary.filesInspectedCount}
            <small> / {analysisSummary.totalFilesInScope} in scope</small>
          </strong>
        </div>
        <div className="admin-ai-metric-card">
          <span className="admin-ai-metric-label">Detected Technologies</span>
          <strong>{analysisSummary.detectedTechCount}</strong>
        </div>
        <div className="admin-ai-metric-card admin-ai-metric-card--verified">
          <span className="admin-ai-metric-label">Verified Features</span>
          <strong>{analysisSummary.verifiedFeaturesCount}</strong>
        </div>
        <div className="admin-ai-metric-card admin-ai-metric-card--review">
          <span className="admin-ai-metric-label">Requiring Review</span>
          <strong>{needsReviewTotal}</strong>
        </div>
      </div>

      {/* Warnings & Partial Inspection Disclosure */}
      {analysisSummary.warnings?.length > 0 && (
        <div className="admin-ai-warnings" role="note">
          <strong>Analysis Notes &amp; Scope Disclosure</strong>
          <ul>
            {analysisSummary.warnings.map((warning, idx) => (
              <li key={idx}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Visual vs Code Comparison */}
      {(generated.visualAnalysis?.summary || generated.visualAnalysis?.visualCodeAlignment) && (
        <div className="admin-ai-visual-box">
          <h4>
            <Eye size={15} aria-hidden="true" />
            Screenshot &amp; Code Cross-Check ({analysisSummary.screenshotsAnalyzedCount} analyzed)
          </h4>
          {generated.visualAnalysis.summary && <p>{generated.visualAnalysis.summary}</p>}
          {generated.visualAnalysis.visualCodeAlignment && (
            <p className="admin-field-hint">
              <strong>Code Alignment:</strong> {generated.visualAnalysis.visualCodeAlignment}
            </p>
          )}
        </div>
      )}

      {/* Feature Verification Checklist */}
      {generated.keyFeatures?.length > 0 && (
        <div className="admin-ai-evidence-block">
          <div className="admin-ai-evidence-head">
            <h4>Feature Evidence &amp; Verification</h4>
            <span className="admin-field-hint">
              Only <strong>VERIFIED</strong> features were auto-added to the form. Promote INFERRED or NEEDS REVIEW items only after manual confirmation.
            </span>
          </div>

          <ul className="admin-ai-feature-list">
            {generated.keyFeatures.map((feature, idx) => {
              const inForm = activeFeatures.has(feature.text.toLowerCase());
              return (
                <li key={`${feature.text}-${idx}`} className="admin-ai-feature-item">
                  <div className="admin-ai-feature-main">
                    <div className="admin-ai-feature-top">
                      <EvidenceStatusBadge status={feature.status} />
                      <span className="admin-ai-feature-title">{feature.text}</span>
                    </div>
                    <span className="admin-ai-evidence-note">Evidence: {feature.evidence}</span>
                  </div>

                  <button
                    type="button"
                    className={`admin-mini-btn${inForm ? ' is-in-form' : ''}`}
                    onClick={() => onToggleFeature?.(feature.text, !inForm)}
                  >
                    {inForm ? (
                      <>
                        <X size={13} aria-hidden="true" />
                        Remove
                      </>
                    ) : (
                      <>
                        <Plus size={13} aria-hidden="true" />
                        Add to Form
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Expandable Drawers: Tech Evidence + Inspected Files */}
      <div className="admin-ai-drawers">
        <button
          type="button"
          className="admin-btn admin-btn--ghost admin-btn--sm"
          onClick={() => setShowTechEvidence((prev) => !prev)}
          aria-expanded={showTechEvidence}
        >
          {showTechEvidence ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          Technology Stack Evidence ({analysisSummary.detectedTechCount})
        </button>

        <button
          type="button"
          className="admin-btn admin-btn--ghost admin-btn--sm"
          onClick={() => setShowFiles((prev) => !prev)}
          aria-expanded={showFiles}
        >
          <FileCode2 size={15} aria-hidden="true" />
          {showFiles ? 'Hide' : 'View'} Inspected Files ({analysisSummary.filesInspectedCount})
        </button>
      </div>

      {showTechEvidence && (
        <div className="admin-ai-tech-evidence-grid">
          {TECH_GROUPS.map(({ key, label }) => {
            const list = generated.techStack?.[key] || [];
            if (list.length === 0) return null;
            const formTechSet = new Set((form?.[key] || []).map((item) => item.toLowerCase()));
            return (
              <div key={key} className="admin-ai-tech-group">
                <h5>{label}</h5>
                <ul>
                  {list.map((tech, idx) => {
                    const inForm = formTechSet.has(tech.name.toLowerCase());
                    return (
                      <li key={`${tech.name}-${idx}`}>
                        <div className="admin-ai-tech-row">
                          <EvidenceStatusBadge status={tech.status} />
                          <strong>{tech.name}</strong>
                          <button
                            type="button"
                            className="admin-ai-tech-toggle"
                            onClick={() => onToggleTech?.(key, tech.name, !inForm)}
                          >
                            {inForm ? 'Remove' : '+ Add'}
                          </button>
                        </div>
                        <small>{tech.evidence}</small>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {showFiles && (
        <div className="admin-ai-files-list">
          {analysisSummary.inspectedFiles?.map((filePath) => (
            <code key={filePath}>{filePath}</code>
          ))}
        </div>
      )}
    </section>
  );
}
