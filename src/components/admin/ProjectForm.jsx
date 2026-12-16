import { useMemo, useRef, useState } from 'react';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  createEmptyProjectForm,
  PROJECT_CATEGORIES,
  slugifyTitle,
  toProjectPayload,
  validateImageFile,
} from '../../lib/projectSchema';
import { deleteProjectImageByUrl, uploadProjectImage } from '../../lib/projectsApi';
import TagListEditor from './TagListEditor';

function buildInitialState(project, nextDisplayOrder) {
  if (!project) return createEmptyProjectForm(nextDisplayOrder);
  return {
    title: project.title || '',
    slug: project.slug || '',
    category: project.category || PROJECT_CATEGORIES[0],
    shortSummary: project.shortSummary || '',
    detailedDescription: project.detailedDescription || '',
    thumbnailUrl: project.thumbnailUrl || '',
    screenshots: [...(project.screenshots || [])],
    keyFeatures: [...(project.keyFeatures || [])],
    frontendTech: [...(project.frontendTech || [])],
    backendTech: [...(project.backendTech || [])],
    databaseTech: [...(project.databaseTech || [])],
    toolsApis: [...(project.toolsApis || [])],
    githubUrl: project.githubUrl || '',
    liveDemoUrl: project.liveDemoUrl || '',
    isFeatured: Boolean(project.isFeatured),
    status: project.status === 'published' ? 'published' : 'draft',
    displayOrder: project.displayOrder ?? nextDisplayOrder,
  };
}

export default function ProjectForm({
  project = null,
  nextDisplayOrder = 1,
  onSave,
  onCancel,
}) {
  const isEditing = Boolean(project?.id);
  const [form, setForm] = useState(() => buildInitialState(project, nextDisplayOrder));
  const [customCategory, setCustomCategory] = useState(() => {
    const initialCat = project?.category || PROJECT_CATEGORIES[0];
    return !PROJECT_CATEGORIES.includes(initialCat);
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [uploadState, setUploadState] = useState({ busy: false, error: '', message: '' });
  const [savingStatus, setSavingStatus] = useState('');

  const thumbInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const sessionUploadsRef = useRef(new Set());
  const removedSavedUrlsRef = useRef(new Set());

  const computedSlug = useMemo(() => slugifyTitle(form.slug || form.title), [form.slug, form.title]);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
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

  const handleThumbnailUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const check = validateImageFile(file);
    if (!check.valid) {
      setUploadState({ busy: false, error: check.error, message: '' });
      return;
    }

    setUploadState({ busy: true, error: '', message: 'Uploading thumbnail...' });
    try {
      const { publicUrl } = await uploadProjectImage(file, 'thumbnails');
      sessionUploadsRef.current.add(publicUrl);
      setForm((prev) => ({
        ...prev,
        thumbnailUrl: publicUrl,
        screenshots: prev.screenshots.includes(publicUrl) ? prev.screenshots : [publicUrl, ...prev.screenshots],
      }));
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

    setUploadState({ busy: true, error: '', message: `Uploading ${files.length} screenshot${files.length > 1 ? 's' : ''}...` });
    try {
      const uploadedUrls = [];
      for (const file of files) {
        const { publicUrl } = await uploadProjectImage(file, 'screenshots');
        sessionUploadsRef.current.add(publicUrl);
        uploadedUrls.push(publicUrl);
      }

      setForm((prev) => {
        const merged = [...prev.screenshots];
        for (const url of uploadedUrls) {
          if (!merged.includes(url)) merged.push(url);
        }
        return {
          ...prev,
          thumbnailUrl: prev.thumbnailUrl || uploadedUrls[0] || '',
          screenshots: merged,
        };
      });

      setUploadState({
        busy: false,
        error: '',
        message: `Uploaded ${uploadedUrls.length} screenshot${uploadedUrls.length > 1 ? 's' : ''}.`,
      });
    } catch (err) {
      setUploadState({ busy: false, error: err?.message || 'Screenshot upload failed.', message: '' });
    }
  };

  const removeScreenshot = async (urlToRemove) => {
    setForm((prev) => {
      const remaining = prev.screenshots.filter((url) => url !== urlToRemove);
      return {
        ...prev,
        screenshots: remaining,
        thumbnailUrl: prev.thumbnailUrl === urlToRemove ? (remaining[0] || '') : prev.thumbnailUrl,
      };
    });

    if (sessionUploadsRef.current.has(urlToRemove)) {
      sessionUploadsRef.current.delete(urlToRemove);
      try {
        await deleteProjectImageByUrl(urlToRemove);
      } catch {
        // Removing the URL from the form still succeeds if storage cleanup fails
      }
    } else {
      // Defer storage deletion for previously saved media until the form is saved
      // so cancelling an edit never breaks live project images.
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
    if (target < 0 || target >= form.screenshots.length) return;
    setForm((prev) => {
      const next = [...prev.screenshots];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, screenshots: next };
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
        [validation.payload.thumbnail_url, ...(validation.payload.screenshots || [])].filter(Boolean)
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

      <form
        className="admin-project-form"
        onSubmit={(e) => {
          e.preventDefault();
          submitWithStatus(form.status);
        }}
        noValidate
      >
        <div className="admin-form-section">
          <h3>1. Project Identity</h3>
          <div className="admin-form-grid">
            <div className="admin-field">
              <label htmlFor="proj-title">Project Title *</label>
              <input
                id="proj-title"
                type="text"
                value={form.title}
                onChange={(e) => setField('title', e.target.value)}
                placeholder="e.g. Developer Portfolio Website"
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
                {PROJECT_CATEGORIES.map((cat) => (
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

          <div className="admin-field">
            <label htmlFor="proj-summary">Short Summary *</label>
            <textarea
              id="proj-summary"
              rows={2}
              value={form.shortSummary}
              onChange={(e) => setField('shortSummary', e.target.value)}
              placeholder="Concise 1–2 sentence overview displayed on carousel cards and previews."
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
              placeholder="Describe the verified architecture, problem solved, and implemented functionality."
              maxLength={4000}
            />
            <span className="admin-field-hint">{form.detailedDescription.length} / 4000 characters</span>
            {fieldErrors.detailedDescription && <span className="admin-field-error">{fieldErrors.detailedDescription}</span>}
          </div>
        </div>

        <div className="admin-form-section">
          <h3>2. Thumbnail & Screenshots</h3>
          <p className="admin-field-hint">
            Uploads go directly to Supabase Storage (<code>project-media</code>). Allowed: JPEG, PNG, WebP, AVIF up to 5 MB each.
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
              <label htmlFor="proj-thumb-url">Primary Thumbnail URL</label>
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
              <label>Additional Screenshots</label>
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
                <span>Upload One or More Screenshots (PNG, JPG, WebP, AVIF · Max 5 MB)</span>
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

          {form.screenshots.length > 0 && (
            <div className="admin-screenshot-grid">
              {form.screenshots.map((url, index) => {
                const isThumb = url === form.thumbnailUrl;
                return (
                  <div key={`${url}-${index}`} className={`admin-screenshot-card${isThumb ? ' is-thumbnail' : ''}`}>
                    <img src={url} alt={`Screenshot ${index + 1}`} loading="lazy" />
                    <div className="admin-screenshot-actions">
                      <button
                        type="button"
                        className="admin-mini-btn"
                        onClick={() => setField('thumbnailUrl', url)}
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
                          disabled={index === form.screenshots.length - 1}
                          aria-label={`Move screenshot ${index + 1} right`}
                        >
                          <i className="bx bx-chevron-right" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn admin-icon-btn--danger"
                          onClick={() => removeScreenshot(url)}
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

        <div className="admin-form-section">
          <h3>3. Key Implemented Features</h3>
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
          <h3>4. Technology Stack</h3>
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

        <div className="admin-form-section">
          <h3>5. Links & Visibility</h3>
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
