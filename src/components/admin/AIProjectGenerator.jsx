import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderGit2,
  ImagePlus,
  Loader2,
  RefreshCw,
  Replace,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { parseGitHubRepoUrl } from '../../lib/githubUrl';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  validateImageFile,
} from '../../lib/projectSchema';
import { uploadProjectImage } from '../../lib/projectsApi';
import {
  FIELD_DISPLAY_LABELS,
  requestAiProjectGeneration,
} from '../../lib/aiProjectApi';

const MAX_AI_SCREENSHOTS = 8;

const PROGRESS_STAGES = [
  'Validating repository URL and administrator session...',
  'Fetching GitHub repository structure, manifests, and prioritized source files...',
  'Analyzing screenshots and source code with Google Gemini AI...',
  'Validating structured output and preparing project fields...',
];

export default function AIProjectGenerator({
  projectType,
  initialGithubUrl = '',
  existingEditedFields = [],
  onTrackSessionUpload,
  onReleaseSessionUpload,
  onApplyGenerated,
  disabled = false,
}) {
  const [githubUrl, setGithubUrl] = useState(initialGithubUrl);
  const [analysisDepth, setAnalysisDepth] = useState('standard'); // 'standard' | 'deep'
  const [screenshots, setScreenshots] = useState([]); // [{ id, url, name, sizeBytes }]
  const [uploadProgress, setUploadProgress] = useState({
    busy: false,
    current: 0,
    total: 0,
    error: '',
    message: '',
  });
  const [genState, setGenState] = useState({
    busy: false,
    stageIndex: 0,
    error: '',
    successMessage: '',
  });
  const [pendingConfirmation, setPendingConfirmation] = useState(null); // { generated, analysisSummary, editedFields }
  const [replacingSlotId, setReplacingSlotId] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef(null);
  const replaceInputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const stageTimerRef = useRef(null);

  const parsedRepo = useMemo(() => {
    if (!githubUrl.trim()) return null;
    return parseGitHubRepoUrl(githubUrl);
  }, [githubUrl]);

  useEffect(() => () => {
    if (stageTimerRef.current) clearInterval(stageTimerRef.current);
    if (abortControllerRef.current) abortControllerRef.current.abort();
  }, []);

  const uploadFiles = async (fileList) => {
    const files = [...(fileList || [])];
    if (files.length === 0) return;

    if (screenshots.length + files.length > MAX_AI_SCREENSHOTS) {
      setUploadProgress({
        busy: false,
        current: 0,
        total: 0,
        error: `You can upload up to ${MAX_AI_SCREENSHOTS} screenshots for AI analysis.`,
        message: '',
      });
      return;
    }

    for (const file of files) {
      const check = validateImageFile(file);
      if (!check.valid) {
        setUploadProgress({
          busy: false,
          current: 0,
          total: 0,
          error: `${file.name}: ${check.error}`,
          message: '',
        });
        return;
      }
    }

    const folder = projectType === 'data_analytics' ? 'analytics-dashboards' : 'screenshots';
    setUploadProgress({
      busy: true,
      current: 0,
      total: files.length,
      error: '',
      message: `Uploading 1 of ${files.length} screenshot${files.length > 1 ? 's' : ''} to Supabase Storage...`,
    });

    const uploaded = [];
    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setUploadProgress({
          busy: true,
          current: i,
          total: files.length,
          error: '',
          message: `Uploading ${i + 1} of ${files.length}: ${file.name}...`,
        });

        const { publicUrl } = await uploadProjectImage(file, folder);
        onTrackSessionUpload?.(publicUrl);
        uploaded.push({
          id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          url: publicUrl,
          name: file.name,
          sizeBytes: file.size,
        });
      }

      setScreenshots((prev) => [...prev, ...uploaded]);
      setUploadProgress({
        busy: false,
        current: files.length,
        total: files.length,
        error: '',
        message: `Uploaded ${uploaded.length} screenshot${uploaded.length > 1 ? 's' : ''} to Supabase Storage.`,
      });
    } catch (err) {
      if (uploaded.length > 0) {
        setScreenshots((prev) => [...prev, ...uploaded]);
      }
      setUploadProgress({
        busy: false,
        current: uploaded.length,
        total: files.length,
        error: err?.message || 'Screenshot upload failed. Previously uploaded screenshots were kept.',
        message: '',
      });
    }
  };

  const handleFileSelect = (event) => {
    const files = event.target.files;
    event.target.value = '';
    uploadFiles(files);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled || uploadProgress.busy || genState.busy) return;
    uploadFiles(event.dataTransfer?.files);
  };

  const triggerReplace = (slotId) => {
    setReplacingSlotId(slotId);
    replaceInputRef.current?.click();
  };

  const handleReplaceFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    const slotId = replacingSlotId;
    setReplacingSlotId('');
    if (!file || !slotId) return;

    const check = validateImageFile(file);
    if (!check.valid) {
      setUploadProgress({ busy: false, current: 0, total: 0, error: check.error, message: '' });
      return;
    }

    const existingSlot = screenshots.find((item) => item.id === slotId);
    if (!existingSlot) return;

    const folder = projectType === 'data_analytics' ? 'analytics-dashboards' : 'screenshots';
    setUploadProgress({
      busy: true,
      current: 0,
      total: 1,
      error: '',
      message: `Replacing ${existingSlot.name}...`,
    });

    try {
      const { publicUrl } = await uploadProjectImage(file, folder);
      onTrackSessionUpload?.(publicUrl);

      setScreenshots((prev) =>
        prev.map((item) =>
          item.id === slotId
            ? { ...item, url: publicUrl, name: file.name, sizeBytes: file.size }
            : item,
        ),
      );

      await onReleaseSessionUpload?.(existingSlot.url);

      setUploadProgress({
        busy: false,
        current: 1,
        total: 1,
        error: '',
        message: `Replaced screenshot with ${file.name}.`,
      });
    } catch (err) {
      setUploadProgress({
        busy: false,
        current: 0,
        total: 1,
        error: err?.message || 'Unable to replace screenshot.',
        message: '',
      });
    }
  };

  const handleRemoveScreenshot = async (shot) => {
    setScreenshots((prev) => prev.filter((item) => item.id !== shot.id));
    await onReleaseSessionUpload?.(shot.url);
  };

  const handleCancelGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (stageTimerRef.current) {
      clearInterval(stageTimerRef.current);
      stageTimerRef.current = null;
    }
    setGenState({ busy: false, stageIndex: 0, error: '', successMessage: '' });
  };

  const handleGenerate = async () => {
    const check = parseGitHubRepoUrl(githubUrl);
    if (!check.valid) {
      setGenState({ busy: false, stageIndex: 0, error: check.error, successMessage: '' });
      return;
    }

    setPendingConfirmation(null);
    setGenState({ busy: true, stageIndex: 0, error: '', successMessage: '' });

    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (stageTimerRef.current) clearInterval(stageTimerRef.current);
    stageTimerRef.current = setInterval(() => {
      setGenState((prev) => {
        if (!prev.busy) return prev;
        return {
          ...prev,
          stageIndex: Math.min(PROGRESS_STAGES.length - 1, prev.stageIndex + 1),
        };
      });
    }, 3800);

    try {
      const response = await requestAiProjectGeneration({
        githubUrl: check.canonicalUrl,
        screenshots,
        analysisDepth,
        projectTypeHint: projectType,
        signal: controller.signal,
      });

      if (stageTimerRef.current) {
        clearInterval(stageTimerRef.current);
        stageTimerRef.current = null;
      }
      abortControllerRef.current = null;

      if (existingEditedFields.length > 0) {
        setPendingConfirmation({
          generated: response.generated,
          analysisSummary: response.analysisSummary,
          editedFields: existingEditedFields,
        });
        setGenState({
          busy: false,
          stageIndex: PROGRESS_STAGES.length - 1,
          error: '',
          successMessage: 'AI analysis complete. Choose how to apply the generated details below.',
        });
      } else {
        onApplyGenerated?.(response.generated, response.analysisSummary, { mode: 'replace' });
        setGenState({
          busy: false,
          stageIndex: PROGRESS_STAGES.length - 1,
          error: '',
          successMessage: `Generated details for "${response.generated.title}" and populated the form below. Review before saving or publishing.`,
        });
      }
    } catch (err) {
      if (stageTimerRef.current) {
        clearInterval(stageTimerRef.current);
        stageTimerRef.current = null;
      }
      abortControllerRef.current = null;

      if (err?.code === 'ABORTED') {
        setGenState({ busy: false, stageIndex: 0, error: '', successMessage: '' });
        return;
      }

      setGenState({
        busy: false,
        stageIndex: 0,
        error: err?.message || 'AI project analysis failed. Your uploaded screenshots and form edits were preserved.',
        successMessage: '',
      });
    }
  };

  const applyPendingWithMode = (mode) => {
    if (!pendingConfirmation) return;
    onApplyGenerated?.(pendingConfirmation.generated, pendingConfirmation.analysisSummary, { mode });
    const title = pendingConfirmation.generated.title;
    setPendingConfirmation(null);
    setGenState({
      busy: false,
      stageIndex: PROGRESS_STAGES.length - 1,
      error: '',
      successMessage:
        mode === 'fill-empty'
          ? `Applied AI details for "${title}" into empty fields while keeping your manual edits.`
          : `Replaced form fields with AI-generated details for "${title}". Review before saving or publishing.`,
    });
  };

  const isLocked = disabled || uploadProgress.busy || genState.busy;
  const uploadPct = uploadProgress.total > 0
    ? Math.round((uploadProgress.current / uploadProgress.total) * 100)
    : 0;

  return (
    <section className="admin-ai-section" aria-labelledby="ai-generator-heading">
      <div className="admin-ai-header">
        <div>
          <span className="admin-ai-badge">
            <Sparkles size={13} aria-hidden="true" />
            Google Gemini Multimodal Analysis
          </span>
          <h3 id="ai-generator-heading">AI PROJECT GENERATOR</h3>
          <p className="admin-field-hint">
            Paste a public GitHub repository (or subdirectory) URL and upload project screenshots. Gemini inspects real
            source code and UI visuals to auto-populate the form below without auto-publishing.
          </p>
        </div>

        <div className="admin-ai-depth-toggle" role="group" aria-label="AI analysis depth">
          <button
            type="button"
            className={`admin-ai-depth-btn${analysisDepth === 'standard' ? ' is-active' : ''}`}
            onClick={() => setAnalysisDepth('standard')}
            disabled={isLocked}
          >
            Standard
          </button>
          <button
            type="button"
            className={`admin-ai-depth-btn${analysisDepth === 'deep' ? ' is-active' : ''}`}
            onClick={() => setAnalysisDepth('deep')}
            disabled={isLocked}
            title="Uses a higher-reasoning Gemini model for complex full-stack or multi-module repositories"
          >
            Deep Reasoning
          </button>
        </div>
      </div>

      {/* A. GitHub Repository URL */}
      <div className="admin-field">
        <label htmlFor="ai-github-url">GitHub Repository URL *</label>
        <div className="admin-ai-url-wrap">
          <FolderGit2 size={18} className="admin-ai-url-icon" aria-hidden="true" />
          <input
            id="ai-github-url"
            type="url"
            value={githubUrl}
            onChange={(e) => {
              setGithubUrl(e.target.value);
              if (genState.error) setGenState((prev) => ({ ...prev, error: '' }));
            }}
            placeholder="https://github.com/NadilNSK/jeepcafe/tree/main/the-jeep-cafe"
            disabled={isLocked}
          />
        </div>

        {parsedRepo && parsedRepo.valid && (
          <div className="admin-ai-parsed-repo" aria-live="polite">
            <span className="admin-ai-repo-chip">
              <strong>{parsedRepo.owner}/{parsedRepo.repo}</strong>
            </span>
            {parsedRepo.branch && (
              <span className="admin-ai-repo-chip admin-ai-repo-chip--muted">
                branch: <code>{parsedRepo.branch}</code>
              </span>
            )}
            {parsedRepo.subpath && (
              <span className="admin-ai-repo-chip admin-ai-repo-chip--accent">
                subdir: <code>/{parsedRepo.subpath}</code>
              </span>
            )}
          </div>
        )}

        {parsedRepo && !parsedRepo.valid && (
          <span className="admin-field-error">{parsedRepo.error}</span>
        )}
      </div>

      {/* B. Project Screenshots Upload */}
      <div className="admin-field">
        <div className="admin-ai-label-row">
          <label htmlFor="ai-screenshots-input">Project Screenshots (Optional · Up to {MAX_AI_SCREENSHOTS} Images)</label>
          <span className="admin-field-hint">{screenshots.length} / {MAX_AI_SCREENSHOTS} uploaded</span>
        </div>

        <input
          id="ai-screenshots-input"
          ref={fileInputRef}
          type="file"
          multiple
          accept={ALLOWED_IMAGE_MIME_TYPES.join(',')}
          onChange={handleFileSelect}
          hidden
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept={ALLOWED_IMAGE_MIME_TYPES.join(',')}
          onChange={handleReplaceFile}
          hidden
        />

        <div
          className={`admin-upload-dropzone admin-ai-dropzone${isDragging ? ' is-dragging' : ''}`}
          role="button"
          tabIndex={0}
          aria-disabled={isLocked || screenshots.length >= MAX_AI_SCREENSHOTS}
          onClick={() => {
            if (!isLocked && screenshots.length < MAX_AI_SCREENSHOTS) {
              fileInputRef.current?.click();
            }
          }}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !isLocked && screenshots.length < MAX_AI_SCREENSHOTS) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isLocked) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <ImagePlus size={22} aria-hidden="true" />
          <span>
            Drop project screenshots here or click to upload (PNG, JPG, JPEG, WebP · Max 5 MB each)
          </span>
        </div>

        {uploadProgress.busy && (
          <div className="admin-ai-progress-box" role="status" aria-live="polite">
            <div className="admin-ai-progress-head">
              <Loader2 size={16} className="admin-spin" aria-hidden="true" />
              <span>{uploadProgress.message}</span>
              <span>{uploadPct}%</span>
            </div>
            <div className="admin-ai-progress-track">
              <div className="admin-ai-progress-fill" style={{ width: `${Math.max(12, uploadPct)}%` }} />
            </div>
          </div>
        )}

        {uploadProgress.error && (
          <div className="admin-alert admin-alert--error" role="alert">
            <i className="bx bx-error-circle" aria-hidden="true" />
            <span>{uploadProgress.error}</span>
          </div>
        )}

        {uploadProgress.message && !uploadProgress.busy && !uploadProgress.error && (
          <span className="admin-field-hint admin-ai-upload-ok">
            <CheckCircle2 size={14} aria-hidden="true" />
            {uploadProgress.message}
          </span>
        )}

        {screenshots.length > 0 && (
          <div className="admin-ai-shot-grid">
            {screenshots.map((shot, idx) => (
              <div key={shot.id} className="admin-ai-shot-card">
                <div className="admin-ai-shot-thumb">
                  <img src={shot.url} alt={shot.name || `Screenshot ${idx + 1}`} loading="lazy" />
                  <span className="admin-ai-shot-num">#{idx + 1}</span>
                </div>
                <div className="admin-ai-shot-footer">
                  <span className="admin-ai-shot-name" title={shot.name}>
                    {shot.name || `Screenshot ${idx + 1}`}
                  </span>
                  <div className="admin-ai-shot-actions">
                    <button
                      type="button"
                      className="admin-mini-btn"
                      onClick={() => triggerReplace(shot.id)}
                      disabled={isLocked}
                      title="Replace image"
                    >
                      <Replace size={13} aria-hidden="true" />
                      Replace
                    </button>
                    <button
                      type="button"
                      className="admin-icon-btn admin-icon-btn--danger admin-icon-btn--xs"
                      onClick={() => handleRemoveScreenshot(shot)}
                      disabled={isLocked}
                      aria-label={`Remove ${shot.name || `screenshot ${idx + 1}`}`}
                      title="Remove image"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* C. Generate Action & Live Progress */}
      <div className="admin-ai-actions-row">
        <button
          id="ai-generate-btn"
          type="button"
          className="admin-btn admin-btn--primary"
          onClick={handleGenerate}
          disabled={isLocked || !githubUrl.trim()}
        >
          {genState.busy ? (
            <>
              <Loader2 size={17} className="admin-spin" aria-hidden="true" />
              Analyzing Repository &amp; Screenshots...
            </>
          ) : (
            <>
              <Sparkles size={17} aria-hidden="true" />
              Generate Project Details with AI
            </>
          )}
        </button>

        {genState.busy && (
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            onClick={handleCancelGeneration}
          >
            <X size={16} aria-hidden="true" />
            Cancel Analysis
          </button>
        )}

        {!genState.busy && genState.error && (
          <button
            type="button"
            className="admin-btn admin-btn--secondary"
            onClick={handleGenerate}
            disabled={isLocked}
          >
            <RefreshCw size={15} aria-hidden="true" />
            Retry Analysis
          </button>
        )}
      </div>

      {genState.busy && (
        <div className="admin-ai-stage-box" role="status" aria-live="polite">
          <div className="admin-ai-stage-list">
            {PROGRESS_STAGES.map((label, idx) => {
              const stateClass =
                idx < genState.stageIndex
                  ? 'is-done'
                  : idx === genState.stageIndex
                    ? 'is-active'
                    : '';
              return (
                <div key={label} className={`admin-ai-stage-item ${stateClass}`}>
                  {idx < genState.stageIndex ? (
                    <CheckCircle2 size={15} aria-hidden="true" />
                  ) : idx === genState.stageIndex ? (
                    <Loader2 size={15} className="admin-spin" aria-hidden="true" />
                  ) : (
                    <span className="admin-ai-stage-dot" aria-hidden="true" />
                  )}
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {genState.error && (
        <div className="admin-alert admin-alert--error" role="alert">
          <i className="bx bx-error-circle" aria-hidden="true" />
          <span>{genState.error}</span>
        </div>
      )}

      {genState.successMessage && !genState.error && !pendingConfirmation && (
        <div className="admin-alert admin-alert--success" role="status">
          <i className="bx bx-check-circle" aria-hidden="true" />
          <span>{genState.successMessage}</span>
        </div>
      )}

      {/* Overwrite Protection Confirmation */}
      {pendingConfirmation && (
        <div className="admin-ai-confirm-card" role="alertdialog" aria-labelledby="ai-overwrite-heading">
          <div className="admin-ai-confirm-head">
            <AlertTriangle size={18} aria-hidden="true" />
            <div>
              <h4 id="ai-overwrite-heading">Existing form fields will be overwritten</h4>
              <p className="admin-field-hint">
                You already have values or manual edits in:{' '}
                <strong>
                  {pendingConfirmation.editedFields
                    .map((key) => FIELD_DISPLAY_LABELS[key] || key)
                    .join(', ')}
                </strong>
                . Choose how to apply the newly generated details for &ldquo;{pendingConfirmation.generated.title}&rdquo;.
              </p>
            </div>
          </div>
          <div className="admin-ai-confirm-actions">
            <button
              type="button"
              className="admin-btn admin-btn--primary admin-btn--sm"
              onClick={() => applyPendingWithMode('replace')}
            >
              Replace All Fields
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--secondary admin-btn--sm"
              onClick={() => applyPendingWithMode('fill-empty')}
            >
              Only Fill Empty Fields
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--ghost admin-btn--sm"
              onClick={() => setPendingConfirmation(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
