import { useMemo, useRef, useState } from 'react';
import { ChartNoAxesCombined, Code2, ShieldAlert, Sparkles } from 'lucide-react';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ANALYTICS_TECH_SUGGESTIONS,
  createEmptyProjectForm,
  getCategoriesForType,
  normalizeProjectType,
  normalizeScreenshotItems,
  PROJECT_TYPES,
  slugifyTitle,
  toProjectPayload,
  validateImageFile,
} from '../../lib/projectSchema';
import { deleteProjectImageByUrl, uploadProjectImage } from '../../lib/projectsApi';
import { buildPopulatedProjectForm, detectExistingFormEdits } from '../../lib/aiProjectApi';
import AIProjectGenerator from './AIProjectGenerator';
import AIReviewSummary, { EvidenceStatusBadge } from './AIReviewSummary';
import TagListEditor from './TagListEditor';
import KeyMetricsEditor from './KeyMetricsEditor';
import FindingsEditor from './FindingsEditor';

function buildInitialState(project, nextDisplayOrder, defaultProjectType) {
  if (!project) return createEmptyProjectForm(nextDisplayOrder, defaultProjectType);
  const projectType = normalizeProjectType(project.projectType);
  const categories = getCategoriesForType(projectType);
  const screenshotItems = normalizeScreenshotItems(project.screenshotItems ?? project.screenshots);

  return {
    projectType,
    title: project.title || '',
    subtitle: project.subtitle || '',
    slug: project.slug || '',
    category: project.category || categories[0],
    shortSummary: project.shortSummary || '',
    detailedDescription: project.detailedDescription || '',
    thumbnailUrl: project.thumbnailUrl || '',
    screenshotItems,
    screenshots: screenshotItems.map((item) => item.url),
    keyFeatures: [...(project.keyFeatures || [])],
    frontendTech: [...(project.frontendTech || [])],
    backendTech: [...(project.backendTech || [])],
    databaseTech: [...(project.databaseTech || [])],
    toolsApis: [...(project.toolsApis || [])],
    githubUrl: project.githubUrl || '',
    liveDemoUrl: project.liveDemoUrl || '',
    businessProblem: project.businessProblem || '',
    projectObjectives: [...(project.projectObjectives || [])],
    datasetInformation: project.datasetInformation || '',
    dataCleaning: project.dataCleaning || '',
    methodology: project.methodology || '',
    keyMetrics: [...(project.keyMetrics || [])],
    keyFindings: [...(project.keyFindings || [])],
    recommendations: [...(project.recommendations || [])],
    dashboardUrl: project.dashboardUrl || '',
    dashboardEmbedUrl: project.dashboardEmbedUrl || '',
    enableDashboardEmbed: Boolean(project.enableDashboardEmbed),
    caseStudyUrl: project.caseStudyUrl || '',
    isFeatured: Boolean(project.isFeatured),
    status: project.status === 'published' ? 'published' : 'draft',
    displayOrder: project.displayOrder ?? nextDisplayOrder,
  };
}

export default function ProjectForm({
  project = null,
  defaultProjectType = PROJECT_TYPES.SOFTWARE_ENGINEERING,
  nextDisplayOrder = 1,
  onSave,
  onCancel,
}) {
  const isEditing = Boolean(project?.id);
  const [form, setForm] = useState(() => buildInitialState(project, nextDisplayOrder, defaultProjectType));
  const [customCategory, setCustomCategory] = useState(() => {
    const initialType = normalizeProjectType(project?.projectType || defaultProjectType);
    const categories = getCategoriesForType(initialType);
    const initialCat = project?.category || categories[0];
    return !categories.includes(initialCat);
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [uploadState, setUploadState] = useState({ busy: false, error: '', message: '' });
  const [savingStatus, setSavingStatus] = useState('');
  const [manuallyEditedFields, setManuallyEditedFields] = useState(() => new Set());
  const [aiResult, setAiResult] = useState(null); // { generated, analysisSummary }
  const [showAiOnEdit, setShowAiOnEdit] = useState(false);

  const thumbInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const sessionUploadsRef = useRef(new Set());
  const removedSavedUrlsRef = useRef(new Set());

  const isAnalytics = form.projectType === PROJECT_TYPES.DATA_ANALYTICS;
  const availableCategories = useMemo(() => getCategoriesForType(form.projectType), [form.projectType]);
  const computedSlug = useMemo(() => slugifyTitle(form.slug || form.title), [form.slug, form.title]);
  const existingEditedFields = useMemo(
    () => detectExistingFormEdits(form, manuallyEditedFields),
    [form, manuallyEditedFields],
  );

  const markFieldEdited = (key) => {
    setManuallyEditedFields((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    markFieldEdited(key);
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleProjectTypeChange = (nextType) => {
    const normalized = normalizeProjectType(nextType);
    if (normalized === form.projectType) return;
    const nextCategories = getCategoriesForType(normalized);
    const currentInNext = nextCategories.includes(form.category);

    setForm((prev) => ({
      ...prev,
      projectType: normalized,
      category: currentInNext ? prev.category : nextCategories[0],
    }));
    markFieldEdited('projectType');
    setCustomCategory(false);
    setFieldErrors({});
  };

  const handleTrackAiUpload = (publicUrl) => {
    if (publicUrl) {
      sessionUploadsRef.current.add(publicUrl);
    }
  };

  const handleReleaseAiUpload = async (urlToRemove) => {
    if (!urlToRemove) return;
    setForm((prev) => {
      const remaining = prev.screenshotItems.filter((item) => item.url !== urlToRemove);
      return {
        ...prev,
        screenshotItems: remaining,
        screenshots: remaining.map((item) => item.url),
        thumbnailUrl: prev.thumbnailUrl === urlToRemove ? (remaining[0]?.url || '') : prev.thumbnailUrl,
      };
    });

    if (sessionUploadsRef.current.has(urlToRemove)) {
      sessionUploadsRef.current.delete(urlToRemove);
      try {
        await deleteProjectImageByUrl(urlToRemove);
      } catch {
        // Ignore storage removal errors if already removed
      }
    }
  };

  const handleApplyAiGenerated = (generated, analysisSummary, { mode = 'replace' } = {}) => {
    const mapped = buildPopulatedProjectForm(form, generated, {
      mode,
      editedFields: manuallyEditedFields,
    });
    setForm(mapped.form);
    setCustomCategory(mapped.customCategory);
    setFieldErrors({});
    setSubmitError('');
    setAiResult({ generated, analysisSummary });
    if (mode === 'replace') {
      setManuallyEditedFields(new Set());
    }
  };

  const handleToggleAiFeature = (featureText, shouldAdd) => {
    const clean = String(featureText || '').trim();
    if (!clean) return;
    const exists = form.keyFeatures.some((item) => item.toLowerCase() === clean.toLowerCase());
    if (shouldAdd && !exists) {
      setField('keyFeatures', [...form.keyFeatures, clean]);
    } else if (!shouldAdd && exists) {
      setField(
        'keyFeatures',
        form.keyFeatures.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
      );
    }
  };

  const handleToggleAiTech = (fieldKey, techName, shouldAdd) => {
    const clean = String(techName || '').trim();
    if (!clean) return;
    const currentList = Array.isArray(form[fieldKey]) ? form[fieldKey] : [];
    const exists = currentList.some((item) => item.toLowerCase() === clean.toLowerCase());
    if (shouldAdd && !exists) {
      setField(fieldKey, [...currentList, clean]);
    } else if (!shouldAdd && exists) {
      setField(
        fieldKey,
        currentList.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
      );
    }
  };

  const handleCategorySelect = (value) => {
    if (value === '__custom__') {
      setCustomCategory(true);
      setField('category', '');
    } else {
      setCustomCategory(false);
      setField('category', value);
    }
  };

  const addQuickAnalyticsTech = (tech) => {
    const exists = form.toolsApis.some((item) => item.toLowerCase() === tech.toLowerCase());
    if (exists) return;
    setField('toolsApis', [...form.toolsApis, tech]);
  };

  const handleThumbnailUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const check = validateImageFile(file);
    if (!check.valid) {
      setUploadState({ busy: false, error: check.error, message: '' });
      return;
    }

    const folder = isAnalytics ? 'analytics-thumbnails' : 'thumbnails';
    setUploadState({ busy: true, error: '', message: 'Uploading thumbnail...' });
    try {
      const { publicUrl } = await uploadProjectImage(file, folder);
      sessionUploadsRef.current.add(publicUrl);
      setForm((prev) => {
        const exists = prev.screenshotItems.some((item) => item.url === publicUrl);
        const nextItems = exists
          ? prev.screenshotItems
          : [{ url: publicUrl, caption: isAnalytics ? 'Overview' : '' }, ...prev.screenshotItems];
        return {
          ...prev,
          thumbnailUrl: publicUrl,
          screenshotItems: nextItems,
          screenshots: nextItems.map((item) => item.url),
        };
      });
      setUploadState({ busy: false, error: '', message: 'Thumbnail uploaded to Supabase Storage.' });
    } catch (err) {
      setUploadState({ busy: false, error: err?.message || 'Thumbnail upload failed.', message: '' });
    }
  };

  const handleScreenshotsUpload = async (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    if (files.length === 0) return;

    for (const file of files) {
      const check = validateImageFile(file);
      if (!check.valid) {
        setUploadState({ busy: false, error: `${file.name}: ${check.error}`, message: '' });
        return;
      }
    }

    const folder = isAnalytics ? 'analytics-dashboards' : 'screenshots';
    setUploadState({
      busy: true,
      error: '',
      message: `Uploading ${files.length} screenshot${files.length > 1 ? 's' : ''}...`,
    });
    try {
      const uploadedItems = [];
      for (const file of files) {
        const { publicUrl } = await uploadProjectImage(file, folder);
        sessionUploadsRef.current.add(publicUrl);
        uploadedItems.push({ url: publicUrl, caption: '' });
      }

      setForm((prev) => {
        const existingUrls = new Set(prev.screenshotItems.map((item) => item.url));
        const merged = [...prev.screenshotItems];
        for (const item of uploadedItems) {
          if (!existingUrls.has(item.url)) {
            existingUrls.add(item.url);
            merged.push(item);
          }
        }
        return {
          ...prev,
          thumbnailUrl: prev.thumbnailUrl || uploadedItems[0]?.url || '',
          screenshotItems: merged,
          screenshots: merged.map((item) => item.url),
        };
      });

      setUploadState({
        busy: false,
        error: '',
        message: `Uploaded ${uploadedItems.length} screenshot${uploadedItems.length > 1 ? 's' : ''}.`,
      });
    } catch (err) {
      setUploadState({ busy: false, error: err?.message || 'Screenshot upload failed.', message: '' });
    }
  };

  const updateScreenshotCaption = (index, caption) => {
    setForm((prev) => {
      const nextItems = prev.screenshotItems.map((item, idx) => (
        idx === index ? { ...item, caption } : item
      ));
      return { ...prev, screenshotItems: nextItems };
    });
  };

  const removeScreenshot = async (urlToRemove) => {
    setForm((prev) => {
      const remaining = prev.screenshotItems.filter((item) => item.url !== urlToRemove);
      return {
        ...prev,
        screenshotItems: remaining,
        screenshots: remaining.map((item) => item.url),
        thumbnailUrl: prev.thumbnailUrl === urlToRemove ? (remaining[0]?.url || '') : prev.thumbnailUrl,
      };
    });

    if (sessionUploadsRef.current.has(urlToRemove)) {
      sessionUploadsRef.current.delete(urlToRemove);
      try {
        await deleteProjectImageByUrl(urlToRemove);
      } catch {
        // Removing URL from form state still succeeds if storage object was already removed
      }
    } else {
      removedSavedUrlsRef.current.add(urlToRemove);
    }
  };

  const handleCancel = async () => {
    const unsavedUploads = [...sessionUploadsRef.current];
    sessionUploadsRef.current.clear();
    removedSavedUrlsRef.current.clear();
    if (unsavedUploads.length > 0) {
      await Promise.allSettled(unsavedUploads.map((url) => deleteProjectImageByUrl(url)));
    }
    onCancel();
  };

  const moveScreenshot = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= form.screenshotItems.length) return;
    setForm((prev) => {
      const next = [...prev.screenshotItems];
      [next[index], next[target]] = [next[target], next[index]];
      return {
        ...prev,
        screenshotItems: next,
        screenshots: next.map((item) => item.url),
      };
    });
  };

  const submitWithStatus = async (targetStatus) => {
    setSubmitError('');
    const candidate = { ...form, status: targetStatus };
    const validation = toProjectPayload(candidate);

    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setSubmitError('Please fix the highlighted fields before saving.');
      return;
    }

    setSavingStatus(targetStatus);
    try {
      await onSave(candidate, project?.id || null);

      const retainedUrls = new Set(
        [
          validation.payload.thumbnail_url,
          ...normalizeScreenshotItems(validation.payload.screenshots).map((item) => item.url),
        ].filter(Boolean)
      );
      const staleUrls = new Set(removedSavedUrlsRef.current);
      if (project?.thumbnailUrl && !retainedUrls.has(project.thumbnailUrl)) {
        staleUrls.add(project.thumbnailUrl);
      }
      for (const oldShot of project?.screenshots || []) {
        if (!retainedUrls.has(oldShot)) staleUrls.add(oldShot);
      }
      for (const uploadedUrl of sessionUploadsRef.current) {
        if (!retainedUrls.has(uploadedUrl)) staleUrls.add(uploadedUrl);
      }
      sessionUploadsRef.current.clear();
      removedSavedUrlsRef.current.clear();

      if (staleUrls.size > 0) {
        await Promise.allSettled([...staleUrls].map((url) => deleteProjectImageByUrl(url)));
      }
    } catch (err) {
      if (err?.fieldErrors) setFieldErrors(err.fieldErrors);
      setSubmitError(err?.message || 'Unable to save project.');
    } finally {
      setSavingStatus('');
    }
  };

  const isBusy = Boolean(savingStatus) || uploadState.busy;

  return (
    <section className="admin-panel admin-form-panel" aria-labelledby="project-form-heading">
      <div className="admin-panel-header">
        <div>
          <span className="admin-eyebrow">{isEditing ? 'Edit Project' : 'Create Project'}</span>
          <h2 id="project-form-heading">{isEditing ? project.title : 'Add New Portfolio Project'}</h2>
        </div>
        <button type="button" className="admin-btn admin-btn--ghost" onClick={handleCancel} disabled={isBusy}>
          <i className="bx bx-arrow-back" aria-hidden="true" />
          Back to List
        </button>
      </div>

      {submitError && (
        <div className="admin-alert admin-alert--error" role="alert">
          <i className="bx bx-error-circle" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      {!isEditing ? (
        <AIProjectGenerator
          projectType={form.projectType}
          initialGithubUrl={form.githubUrl}
          existingEditedFields={existingEditedFields}
          onTrackSessionUpload={handleTrackAiUpload}
          onReleaseSessionUpload={handleReleaseAiUpload}
          onApplyGenerated={handleApplyAiGenerated}
          disabled={isBusy}
        />
      ) : (
        <div className="admin-ai-edit-toggle-bar">
          <button
            type="button"
            className="admin-btn admin-btn--secondary admin-btn--sm"
            onClick={() => setShowAiOnEdit((prev) => !prev)}
            aria-expanded={showAiOnEdit}
          >
            <Sparkles size={15} aria-hidden="true" />
            {showAiOnEdit ? 'Hide AI Project Generator' : 'Re-analyze with AI Project Generator'}
          </button>
          <span className="admin-field-hint">
            Optional: regenerate project details from GitHub &amp; screenshots with overwrite confirmation.
          </span>
        </div>
      )}

      {isEditing && showAiOnEdit && (
        <AIProjectGenerator
          projectType={form.projectType}
          initialGithubUrl={form.githubUrl}
          existingEditedFields={existingEditedFields}
          onTrackSessionUpload={handleTrackAiUpload}
          onReleaseSessionUpload={handleReleaseAiUpload}
          onApplyGenerated={handleApplyAiGenerated}
          disabled={isBusy}
        />
      )}

      {aiResult && (
        <AIReviewSummary
          generated={aiResult.generated}
          analysisSummary={aiResult.analysisSummary}
          form={form}
          onToggleFeature={handleToggleAiFeature}
          onToggleTech={handleToggleAiTech}
          onDismiss={() => setAiResult(null)}
        />
      )}

      <form
        className="admin-project-form"
        onSubmit={(e) => {
          e.preventDefault();
          submitWithStatus(form.status);
        }}
        noValidate
      >
        {/* Project Type Selection */}
        <div className="admin-form-section">
          <h3>Project Type</h3>
          <p className="admin-field-hint">
            Choose whether this entry belongs to Software Engineering or Data Analytics &amp; Business Intelligence.
          </p>
          <div className="admin-type-selector" role="radiogroup" aria-label="Project Type">
            <button
              id="proj-type-software"
              type="button"
              role="radio"
              aria-checked={!isAnalytics}
              className={`admin-type-option${!isAnalytics ? ' is-selected' : ''}`}
              onClick={() => handleProjectTypeChange(PROJECT_TYPES.SOFTWARE_ENGINEERING)}
            >
              <span className="admin-type-option-icon">
                <Code2 size={20} aria-hidden="true" />
              </span>
              <span className="admin-type-option-copy">
                <strong>Software Engineering</strong>
                <small>Full-Stack | Web | Applications</small>
              </span>
            </button>

            <button
              id="proj-type-analytics"
              type="button"
              role="radio"
              aria-checked={isAnalytics}
              className={`admin-type-option${isAnalytics ? ' is-selected' : ''}`}
              onClick={() => handleProjectTypeChange(PROJECT_TYPES.DATA_ANALYTICS)}
            >
              <span className="admin-type-option-icon">
                <ChartNoAxesCombined size={20} aria-hidden="true" />
              </span>
              <span className="admin-type-option-copy">
                <strong>Data Analytics</strong>
                <small>Power BI | SQL | Excel</small>
              </span>
            </button>
          </div>
        </div>

        {/* Section 1: Basic Information */}
        <div className="admin-form-section">
          <div className="admin-section-heading-row">
            <h3>1. {isAnalytics ? 'Basic Information' : 'Project Identity'}</h3>
            {aiResult?.generated?.fieldReview?.projectIdentityStatus && (
              <EvidenceStatusBadge status={aiResult.generated.fieldReview.projectIdentityStatus} />
            )}
          </div>
          <div className="admin-form-grid">
            <div className="admin-field">
              <label htmlFor="proj-title">Project Title *</label>
              <input
                id="proj-title"
                type="text"
                value={form.title}
                onChange={(e) => setField('title', e.target.value)}
                placeholder={isAnalytics ? 'e.g. Executive Sales Performance Dashboard' : 'e.g. Developer Portfolio Website'}
                maxLength={140}
                required
              />
              <span className="admin-field-hint">Slug: <code>{computedSlug}</code></span>
              {fieldErrors.title && <span className="admin-field-error">{fieldErrors.title}</span>}
            </div>

            <div className="admin-field">
              <label htmlFor="proj-category-select">Category *</label>
              <select
                id="proj-category-select"
                value={customCategory ? '__custom__' : form.category}
                onChange={(e) => handleCategorySelect(e.target.value)}
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
                <option value="__custom__">Custom Category...</option>
              </select>
              {customCategory && (
                <input
                  id="proj-category-custom"
                  type="text"
                  className="admin-mt-sm"
                  value={form.category}
                  onChange={(e) => setField('category', e.target.value)}
                  placeholder="Enter custom category"
                  maxLength={80}
                />
              )}
              {fieldErrors.category && <span className="admin-field-error">{fieldErrors.category}</span>}
            </div>
          </div>

          {isAnalytics && (
            <div className="admin-field">
              <label htmlFor="proj-subtitle">Project Subtitle</label>
              <input
                id="proj-subtitle"
                type="text"
                value={form.subtitle}
                onChange={(e) => setField('subtitle', e.target.value)}
                placeholder="e.g. Multi-Region Retail Revenue & Margin Analysis in Power BI"
                maxLength={180}
              />
              {fieldErrors.subtitle && <span className="admin-field-error">{fieldErrors.subtitle}</span>}
            </div>
          )}

          <div className="admin-field">
            <label htmlFor="proj-summary">Short Summary *</label>
            <textarea
              id="proj-summary"
              rows={2}
              value={form.shortSummary}
              onChange={(e) => setField('shortSummary', e.target.value)}
              placeholder="Concise 1–2 sentence overview displayed on cards and previews."
              maxLength={320}
              required
            />
            <span className="admin-field-hint">{form.shortSummary.length} / 320 characters</span>
            {fieldErrors.shortSummary && <span className="admin-field-error">{fieldErrors.shortSummary}</span>}
          </div>

          <div className="admin-field">
            <label htmlFor="proj-details">Detailed Description</label>
            <textarea
              id="proj-details"
              rows={4}
              value={form.detailedDescription}
              onChange={(e) => setField('detailedDescription', e.target.value)}
              placeholder={
                isAnalytics
                  ? 'Summarize the scope, analytical questions answered, and reporting deliverables.'
                  : 'Describe the verified architecture, problem solved, and implemented functionality.'
              }
              maxLength={4000}
            />
            <span className="admin-field-hint">{form.detailedDescription.length} / 4000 characters</span>
            {fieldErrors.detailedDescription && <span className="admin-field-error">{fieldErrors.detailedDescription}</span>}
          </div>

          {isAnalytics && (
            <>
              <div className="admin-field">
                <label htmlFor="proj-business-problem">Business Problem</label>
                <textarea
                  id="proj-business-problem"
                  rows={3}
                  value={form.businessProblem}
                  onChange={(e) => setField('businessProblem', e.target.value)}
                  placeholder="What business challenge or decision gap did this analysis address?"
                  maxLength={2000}
                />
                {fieldErrors.businessProblem && <span className="admin-field-error">{fieldErrors.businessProblem}</span>}
              </div>

              <TagListEditor
                id="proj-objectives"
                label="Project Objectives"
                hint="Add specific analytical objectives one by one."
                items={form.projectObjectives}
                onChange={(next) => setField('projectObjectives', next)}
                placeholder="e.g. Track regional revenue trends and identify underperforming SKUs"
                mode="list"
              />
            </>
          )}
        </div>

        {/* Section 2: Thumbnail & Screenshots (Unified Supabase Storage) */}
        <div className="admin-form-section">
          <h3>2. {isAnalytics ? 'Dashboard Screenshots & Report Pages' : 'Thumbnail & Screenshots'}</h3>
          <p className="admin-field-hint">
            Uploads go directly to Supabase Storage (<code>project-media</code>). Allowed: JPEG, PNG, WebP, AVIF up to 5 MB each.
            {isAnalytics ? ' Use 16:9 high-resolution Power BI / dashboard screenshots and label each report page below.' : ''}
          </p>

          {uploadState.error && (
            <div className="admin-alert admin-alert--error" role="alert">
              <i className="bx bx-error-circle" aria-hidden="true" />
              <span>{uploadState.error}</span>
            </div>
          )}
          {uploadState.message && !uploadState.error && (
            <div className="admin-alert admin-alert--success" role="status">
              <i className={uploadState.busy ? 'bx bx-loader-alt bx-spin' : 'bx bx-check-circle'} aria-hidden="true" />
              <span>{uploadState.message}</span>
            </div>
          )}

          <div className="admin-media-controls">
            <div className="admin-field">
              <label htmlFor="proj-thumb-url">
                {isAnalytics ? 'Main Dashboard Screenshot / Thumbnail URL' : 'Primary Thumbnail URL'}
              </label>
              <div className="admin-tag-input-row">
                <input
                  id="proj-thumb-url"
                  type="text"
                  value={form.thumbnailUrl}
                  onChange={(e) => setField('thumbnailUrl', e.target.value)}
                  placeholder="https://... or /project1.png"
                />
                <input
                  ref={thumbInputRef}
                  type="file"
                  accept={ALLOWED_IMAGE_MIME_TYPES.join(',')}
                  onChange={handleThumbnailUpload}
                  hidden
                />
                <button
                  type="button"
                  className="admin-btn admin-btn--secondary"
                  onClick={() => thumbInputRef.current?.click()}
                  disabled={uploadState.busy}
                >
                  <i className="bx bx-upload" aria-hidden="true" />
                  Upload Thumbnail
                </button>
              </div>
              {fieldErrors.thumbnailUrl && <span className="admin-field-error">{fieldErrors.thumbnailUrl}</span>}
            </div>

            <div className="admin-field">
              <label>{isAnalytics ? 'Additional Report Page Screenshots' : 'Additional Screenshots'}</label>
              <input
                ref={galleryInputRef}
                type="file"
                multiple
                accept={ALLOWED_IMAGE_MIME_TYPES.join(',')}
                onChange={handleScreenshotsUpload}
                hidden
              />
              <button
                type="button"
                className="admin-upload-dropzone"
                onClick={() => galleryInputRef.current?.click()}
                disabled={uploadState.busy}
              >
                <i className="bx bx-images" aria-hidden="true" />
                <span>
                  {isAnalytics
                    ? 'Upload 16:9 Dashboard & Report Page Screenshots (PNG, JPG, WebP, AVIF · Max 5 MB)'
                    : 'Upload One or More Screenshots (PNG, JPG, WebP, AVIF · Max 5 MB)'}
                </span>
              </button>
            </div>
          </div>

          {form.thumbnailUrl && (
            <div className="admin-thumb-preview-wrap">
              <span className="admin-field-hint">Active Thumbnail Preview</span>
              <div className="admin-thumb-preview">
                <img src={form.thumbnailUrl} alt={`${form.title || 'Project'} thumbnail preview`} />
              </div>
            </div>
          )}

          {form.screenshotItems.length > 0 && (
            <div className="admin-screenshot-grid">
              {form.screenshotItems.map((item, index) => {
                const isThumb = item.url === form.thumbnailUrl;
                return (
                  <div key={`${item.url}-${index}`} className={`admin-screenshot-card${isThumb ? ' is-thumbnail' : ''}`}>
                    <img src={item.url} alt={item.caption || `Screenshot ${index + 1}`} loading="lazy" />
                    {isAnalytics && (
                      <div className="admin-screenshot-caption-wrap">
                        <input
                          type="text"
                          value={item.caption || ''}
                          onChange={(e) => updateScreenshotCaption(index, e.target.value)}
                          placeholder="Report page label (e.g. Executive Overview)"
                          aria-label={`Screenshot ${index + 1} report page label`}
                          maxLength={120}
                        />
                      </div>
                    )}
                    <div className="admin-screenshot-actions">
                      <button
                        type="button"
                        className="admin-mini-btn"
                        onClick={() => setField('thumbnailUrl', item.url)}
                        disabled={isThumb}
                      >
                        {isThumb ? 'Thumbnail' : 'Set Thumbnail'}
                      </button>
                      <div className="admin-screenshot-arrows">
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => moveScreenshot(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move screenshot ${index + 1} left`}
                        >
                          <i className="bx bx-chevron-left" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => moveScreenshot(index, 1)}
                          disabled={index === form.screenshotItems.length - 1}
                          aria-label={`Move screenshot ${index + 1} right`}
                        >
                          <i className="bx bx-chevron-right" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn admin-icon-btn--danger"
                          onClick={() => removeScreenshot(item.url)}
                          aria-label={`Remove screenshot ${index + 1}`}
                        >
                          <i className="bx bx-trash" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Section 3 & 4: Conditional SE vs Data Analytics Sections */}
        {isAnalytics ? (
          <>
            <div className="admin-form-section">
              <h3>3. Data Analysis Details</h3>
              <div className="admin-form-grid">
                <div className="admin-field">
                  <label htmlFor="proj-dataset-info">Dataset Information</label>
                  <textarea
                    id="proj-dataset-info"
                    rows={3}
                    value={form.datasetInformation}
                    onChange={(e) => setField('datasetInformation', e.target.value)}
                    placeholder="Source, row count, timeframe, granularity, and key tables."
                    maxLength={2000}
                  />
                  {fieldErrors.datasetInformation && (
                    <span className="admin-field-error">{fieldErrors.datasetInformation}</span>
                  )}
                </div>

                <div className="admin-field">
                  <label htmlFor="proj-data-cleaning">Data Cleaning &amp; Preparation</label>
                  <textarea
                    id="proj-data-cleaning"
                    rows={3}
                    value={form.dataCleaning}
                    onChange={(e) => setField('dataCleaning', e.target.value)}
                    placeholder="Power Query transformations, SQL joins, deduplication, schema modeling..."
                    maxLength={2000}
                  />
                  {fieldErrors.dataCleaning && <span className="admin-field-error">{fieldErrors.dataCleaning}</span>}
                </div>
              </div>

              <div className="admin-field">
                <label htmlFor="proj-methodology">Analysis Methodology</label>
                <textarea
                  id="proj-methodology"
                  rows={3}
                  value={form.methodology}
                  onChange={(e) => setField('methodology', e.target.value)}
                  placeholder="Star-schema data modeling, DAX measures, cohort/segmentation methods..."
                  maxLength={2000}
                />
                {fieldErrors.methodology && <span className="admin-field-error">{fieldErrors.methodology}</span>}
              </div>
            </div>

            <div className="admin-form-section">
              <h3>4. Key Performance Indicators (KPIs)</h3>
              <KeyMetricsEditor
                items={form.keyMetrics}
                onChange={(next) => setField('keyMetrics', next)}
              />
            </div>

            <div className="admin-form-section">
              <h3>5. Analytical Findings &amp; Business Recommendations</h3>
              <FindingsEditor
                items={form.keyFindings}
                onChange={(next) => setField('keyFindings', next)}
              />

              <TagListEditor
                id="proj-recommendations"
                label="Business Recommendations"
                hint="Add actionable recommendations derived from your findings (optional)."
                items={form.recommendations}
                onChange={(next) => setField('recommendations', next)}
                placeholder="e.g. Reallocate promotional spend toward high-retention product lines"
                mode="list"
              />
            </div>

            <div className="admin-form-section">
              <h3>6. Tools &amp; Technologies</h3>
              <div className="admin-quick-chips" aria-label="Quick analytics tool suggestions">
                {ANALYTICS_TECH_SUGGESTIONS.map((tech) => {
                  const active = form.toolsApis.some((item) => item.toLowerCase() === tech.toLowerCase());
                  return (
                    <button
                      key={tech}
                      type="button"
                      className={`admin-quick-chip${active ? ' is-added' : ''}`}
                      onClick={() => addQuickAnalyticsTech(tech)}
                      disabled={active}
                    >
                      + {tech}
                    </button>
                  );
                })}
              </div>
              <div className="admin-form-grid">
                <TagListEditor
                  id="proj-tech-tools"
                  label="Analytics Tools & Languages"
                  items={form.toolsApis}
                  onChange={(next) => setField('toolsApis', next)}
                  placeholder="Power BI, DAX, Power Query, Excel, Python..."
                />
                <TagListEditor
                  id="proj-tech-database"
                  label="Databases & Query Engines (Optional)"
                  items={form.databaseTech}
                  onChange={(next) => setField('databaseTech', next)}
                  placeholder="SQL Server, PostgreSQL, MySQL, BigQuery..."
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="admin-form-section">
              <div className="admin-section-heading-row">
                <h3>3. Key Implemented Features</h3>
                {aiResult && (
                  <EvidenceStatusBadge
                    status={
                      aiResult.analysisSummary.verifiedFeaturesCount > 0 ? 'VERIFIED' : 'NEEDS_REVIEW'
                    }
                  />
                )}
              </div>
              <TagListEditor
                id="proj-features"
                label="Key Features"
                hint="Add each verified implemented feature and press Enter or click Add."
                items={form.keyFeatures}
                onChange={(next) => setField('keyFeatures', next)}
                placeholder="e.g. Interactive radial Skills CPU visualization"
                mode="list"
              />
            </div>

            <div className="admin-form-section">
              <div className="admin-section-heading-row">
                <h3>4. Technology Stack</h3>
                {aiResult?.generated?.fieldReview?.techStackStatus && (
                  <EvidenceStatusBadge status={aiResult.generated.fieldReview.techStackStatus} />
                )}
              </div>
              <p className="admin-field-hint">Type technologies separated by commas or press Enter after each one.</p>
              <div className="admin-form-grid">
                <TagListEditor
                  id="proj-tech-frontend"
                  label="Frontend Technologies"
                  items={form.frontendTech}
                  onChange={(next) => setField('frontendTech', next)}
                  placeholder="React, Vite, Tailwind CSS..."
                />
                <TagListEditor
                  id="proj-tech-backend"
                  label="Backend Technologies"
                  items={form.backendTech}
                  onChange={(next) => setField('backendTech', next)}
                  placeholder="Node.js, Express, Java..."
                />
                <TagListEditor
                  id="proj-tech-database"
                  label="Database Technologies"
                  items={form.databaseTech}
                  onChange={(next) => setField('databaseTech', next)}
                  placeholder="PostgreSQL, Supabase, MongoDB..."
                />
                <TagListEditor
                  id="proj-tech-tools"
                  label="Development Tools & APIs"
                  items={form.toolsApis}
                  onChange={(next) => setField('toolsApis', next)}
                  placeholder="Supabase Auth, FormSubmit API, Git..."
                />
              </div>
            </div>
          </>
        )}

        {/* Final Section: Links, Optional Public Embed, & Visibility */}
        <div className="admin-form-section">
          <div className="admin-section-heading-row">
            <h3>{isAnalytics ? '7. Links, Optional Public Embed & Visibility' : '5. Links & Visibility'}</h3>
            {aiResult?.generated?.liveDemoStatus && aiResult.generated.liveDemoStatus !== 'NONE' && (
              <EvidenceStatusBadge status={aiResult.generated.liveDemoStatus} />
            )}
          </div>
          <div className="admin-form-grid">
            <div className="admin-field">
              <label htmlFor="proj-github">GitHub Repository URL</label>
              <input
                id="proj-github"
                type="url"
                value={form.githubUrl}
                onChange={(e) => setField('githubUrl', e.target.value)}
                placeholder="https://github.com/username/repository"
              />
              {fieldErrors.githubUrl && <span className="admin-field-error">{fieldErrors.githubUrl}</span>}
            </div>

            {isAnalytics ? (
              <div className="admin-field">
                <label htmlFor="proj-dashboard-url">Power BI / External Dashboard URL</label>
                <input
                  id="proj-dashboard-url"
                  type="url"
                  value={form.dashboardUrl}
                  onChange={(e) => setField('dashboardUrl', e.target.value)}
                  placeholder="https://app.powerbi.com/view?r=..."
                />
                {fieldErrors.dashboardUrl && <span className="admin-field-error">{fieldErrors.dashboardUrl}</span>}
              </div>
            ) : (
              <div className="admin-field">
                <label htmlFor="proj-demo">Live Demo URL (Optional)</label>
                <input
                  id="proj-demo"
                  type="url"
                  value={form.liveDemoUrl}
                  onChange={(e) => setField('liveDemoUrl', e.target.value)}
                  placeholder="Leave blank if no live deployment exists"
                />
                {fieldErrors.liveDemoUrl && <span className="admin-field-error">{fieldErrors.liveDemoUrl}</span>}
              </div>
            )}

            {isAnalytics && (
              <>
                <div className="admin-field">
                  <label htmlFor="proj-case-study-url">Case Study / Documentation URL (Optional)</label>
                  <input
                    id="proj-case-study-url"
                    type="url"
                    value={form.caseStudyUrl}
                    onChange={(e) => setField('caseStudyUrl', e.target.value)}
                    placeholder="https://..."
                  />
                  {fieldErrors.caseStudyUrl && <span className="admin-field-error">{fieldErrors.caseStudyUrl}</span>}
                </div>

                <div className="admin-field">
                  <label htmlFor="proj-embed-url">Public Power BI Embed URL (Optional)</label>
                  <input
                    id="proj-embed-url"
                    type="url"
                    value={form.dashboardEmbedUrl}
                    onChange={(e) => setField('dashboardEmbedUrl', e.target.value)}
                    placeholder="https://app.powerbi.com/view?r=..."
                  />
                  <span className="admin-field-hint">
                    Only paste an explicitly public Publish-to-Web HTTPS URL. Never embed private or confidential reports.
                  </span>
                  {fieldErrors.dashboardEmbedUrl && (
                    <span className="admin-field-error">{fieldErrors.dashboardEmbedUrl}</span>
                  )}
                </div>

                <div className="admin-field admin-toggle-field admin-embed-guard-box">
                  <label htmlFor="proj-enable-embed">Interactive Embed Display</label>
                  <label className="admin-switch">
                    <input
                      id="proj-enable-embed"
                      type="checkbox"
                      checked={form.enableDashboardEmbed}
                      onChange={(e) => setField('enableDashboardEmbed', e.target.checked)}
                    />
                    <span className="admin-switch-track" aria-hidden="true" />
                    <span>
                      {form.enableDashboardEmbed
                        ? 'Public Interactive Embed Enabled'
                        : 'Screenshots Only (Default & Recommended)'}
                    </span>
                  </label>
                  <span className="admin-field-hint admin-embed-warning">
                    <ShieldAlert size={14} aria-hidden="true" />
                    Keep disabled unless this report contains strictly public, non-sensitive data.
                  </span>
                </div>
              </>
            )}

            <div className="admin-field">
              <label htmlFor="proj-order">Display Order</label>
              <input
                id="proj-order"
                type="number"
                min={0}
                step={1}
                value={form.displayOrder}
                onChange={(e) => setField('displayOrder', Number(e.target.value))}
              />
              <span className="admin-field-hint">Lower numbers appear first on the public showcase.</span>
            </div>

            <div className="admin-field admin-toggle-field">
              <label htmlFor="proj-featured">Featured Highlight</label>
              <label className="admin-switch">
                <input
                  id="proj-featured"
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={(e) => setField('isFeatured', e.target.checked)}
                />
                <span className="admin-switch-track" aria-hidden="true" />
                <span>{form.isFeatured ? 'Featured Project' : 'Standard Project'}</span>
              </label>
            </div>
          </div>
        </div>

        <div className="admin-form-footer">
          <button type="button" className="admin-btn admin-btn--ghost" onClick={handleCancel} disabled={isBusy}>
            Cancel
          </button>
          <div className="admin-form-footer-actions">
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={() => submitWithStatus('draft')}
              disabled={isBusy}
            >
              <i className="bx bx-file" aria-hidden="true" />
              {savingStatus === 'draft' ? 'Saving Draft...' : 'Save as Draft'}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => submitWithStatus('published')}
              disabled={isBusy}
            >
              <i className="bx bx-globe" aria-hidden="true" />
              {savingStatus === 'published' ? 'Publishing...' : 'Publish Project'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
