import { getSupabaseClient } from './supabase.js';
import {
  getCategoriesForType,
  normalizeKeyFindings,
  normalizeKeyMetrics,
  normalizeProjectType,
  normalizeScreenshotItems,
  normalizeStringList,
  PROJECT_TYPES,
} from './projectSchema.js';

export const AI_GENERATE_ENDPOINT = '/api/generate-project';

export const FIELD_DISPLAY_LABELS = {
  projectType: 'Project Type',
  title: 'Project Title',
  subtitle: 'Project Subtitle',
  category: 'Category',
  shortSummary: 'Short Summary',
  detailedDescription: 'Detailed Description',
  thumbnailUrl: 'Primary Thumbnail',
  screenshotItems: 'Screenshots',
  keyFeatures: 'Key Implemented Features',
  frontendTech: 'Frontend Technologies',
  backendTech: 'Backend Technologies',
  databaseTech: 'Database Technologies',
  toolsApis: 'Development Tools & APIs',
  githubUrl: 'GitHub Repository URL',
  liveDemoUrl: 'Live Demo URL',
  businessProblem: 'Business Problem',
  projectObjectives: 'Project Objectives',
  datasetInformation: 'Dataset Information',
  dataCleaning: 'Data Cleaning & Preparation',
  methodology: 'Methodology',
  keyMetrics: 'Key Metrics',
  keyFindings: 'Key Findings',
  recommendations: 'Recommendations',
};

export async function requestAiProjectGeneration({
  githubUrl,
  screenshots = [],
  analysisDepth = 'standard',
  projectTypeHint = '',
  signal,
  fetchImpl = fetch,
  supabaseClient = null,
}) {
  const supabase = supabaseClient || getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase is not configured. Sign in as an administrator before using AI generation.');
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token || '';
  if (sessionError || !accessToken) {
    throw new Error('Your administrator session has expired. Please sign in again to use the AI Project Generator.');
  }

  let response;
  try {
    response = await fetchImpl(AI_GENERATE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
      body: JSON.stringify({
        githubUrl: String(githubUrl || '').trim(),
        screenshots: (screenshots || []).map((item) => ({
          url: item.url,
          name: item.name || '',
        })),
        analysisDepth,
        projectTypeHint,
      }),
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      const abortErr = new Error('AI analysis was cancelled.');
      abortErr.code = 'ABORTED';
      throw abortErr;
    }
    const netErr = new Error('Network interruption while contacting the AI generator service. Check your connection and retry.');
    netErr.code = 'NETWORK_ERROR';
    throw netErr;
  }

  let result;
  try {
    result = await response.json();
  } catch {
    const parseErr = new Error('The AI generator service returned an unexpected response. Please try again.');
    parseErr.status = response.status;
    throw parseErr;
  }

  if (!response.ok || result?.success !== true) {
    const apiErr = new Error(result?.error || `AI project analysis failed (HTTP ${response.status}).`);
    apiErr.status = response.status;
    apiErr.code = result?.code || 'AI_GENERATION_FAILED';
    throw apiErr;
  }

  return result;
}

function isFieldEmpty(value) {
  if (Array.isArray(value)) return value.length === 0;
  return String(value ?? '').trim().length === 0;
}

/**
 * Checks whether the current form already contains meaningful user-entered data
 * or tracked manual edits that would be overwritten by AI auto-population.
 */
export function detectExistingFormEdits(form, manuallyEditedFields = new Set()) {
  const editedList = [];
  const candidates = [
    'title',
    'shortSummary',
    'detailedDescription',
    'keyFeatures',
    'frontendTech',
    'backendTech',
    'databaseTech',
    'toolsApis',
    'githubUrl',
    'liveDemoUrl',
    'businessProblem',
    'datasetInformation',
    'methodology',
  ];

  for (const key of candidates) {
    const tracked = manuallyEditedFields.has(key);
    const hasContent = !isFieldEmpty(form?.[key]);
    if (tracked || hasContent) {
      editedList.push(key);
    }
  }

  if (manuallyEditedFields.has('category')) {
    editedList.push('category');
  }
  if (manuallyEditedFields.has('projectType')) {
    editedList.push('projectType');
  }

  return [...new Set(editedList)];
}

/**
 * Maps validated Gemini output onto the existing ProjectForm state shape.
 * - Populates ONLY VERIFIED features into form.keyFeatures by default.
 * - Excludes NEEDS_REVIEW technologies from automatic tech stack population.
 * - Preserves displayOrder, isFeatured, and status (never auto-publishes).
 * - Respects overwrite mode: 'replace' vs 'fill-empty'.
 */
export function buildPopulatedProjectForm(
  currentForm,
  generated,
  {
    mode = 'replace',
    editedFields = new Set(),
  } = {},
) {
  const fillOnlyEmpty = mode === 'fill-empty';

  const nextProjectType = fillOnlyEmpty && editedFields.has('projectType')
    ? normalizeProjectType(currentForm.projectType)
    : normalizeProjectType(generated.projectType);

  const validCategories = getCategoriesForType(nextProjectType);
  const generatedCategory = String(generated.category || '').trim() || validCategories[0];

  // Only VERIFIED features are automatically added as confirmed implemented functionality.
  const verifiedFeatures = normalizeStringList(
    (generated.keyFeatures || [])
      .filter((feature) => feature.status === 'VERIFIED')
      .map((feature) => feature.text),
  );

  const pickSupportedTech = (list) =>
    normalizeStringList(
      (list || [])
        .filter((item) => item.status !== 'NEEDS_REVIEW')
        .map((item) => item.name),
    );

  const generatedScreenshots = normalizeScreenshotItems(generated.screenshotItems || []);
  const existingScreenshots = normalizeScreenshotItems(currentForm.screenshotItems ?? currentForm.screenshots);

  const mergedScreenshots = (() => {
    if (generatedScreenshots.length === 0) return existingScreenshots;
    if (!fillOnlyEmpty) {
      // Keep generated screenshots (with AI captions) first, plus any extra form-only screenshots
      const seen = new Set(generatedScreenshots.map((item) => item.url));
      const extra = existingScreenshots.filter((item) => !seen.has(item.url));
      return [...generatedScreenshots, ...extra];
    }
    const seen = new Set(existingScreenshots.map((item) => item.url));
    const additions = generatedScreenshots.filter((item) => !seen.has(item.url));
    return [...existingScreenshots, ...additions];
  })();

  const pickField = (key, generatedValue) => {
    if (!fillOnlyEmpty) return generatedValue;
    if (editedFields.has(key) || !isFieldEmpty(currentForm[key])) {
      return currentForm[key];
    }
    return generatedValue;
  };

  const nextThumbnail = (() => {
    const candidateThumb = generated.thumbnailUrl || mergedScreenshots[0]?.url || '';
    if (!fillOnlyEmpty) return candidateThumb || currentForm.thumbnailUrl || '';
    return currentForm.thumbnailUrl || candidateThumb;
  })();

  const analytics = generated.analyticsDetails || {};
  const isAnalytics = nextProjectType === PROJECT_TYPES.DATA_ANALYTICS;

  const nextForm = {
    ...currentForm,
    projectType: nextProjectType,
    title: pickField('title', generated.title || ''),
    subtitle: isAnalytics ? pickField('subtitle', generated.subtitle || '') : currentForm.subtitle,
    category: fillOnlyEmpty && editedFields.has('category') ? currentForm.category : generatedCategory,
    shortSummary: pickField('shortSummary', generated.shortSummary || ''),
    detailedDescription: pickField('detailedDescription', generated.detailedDescription || ''),
    thumbnailUrl: nextThumbnail,
    screenshotItems: mergedScreenshots,
    screenshots: mergedScreenshots.map((item) => item.url),
    keyFeatures: pickField('keyFeatures', verifiedFeatures),
    frontendTech: pickField('frontendTech', pickSupportedTech(generated.techStack?.frontendTech)),
    backendTech: pickField('backendTech', pickSupportedTech(generated.techStack?.backendTech)),
    databaseTech: pickField('databaseTech', pickSupportedTech(generated.techStack?.databaseTech)),
    toolsApis: pickField('toolsApis', pickSupportedTech(generated.techStack?.toolsApis)),
    githubUrl: pickField('githubUrl', generated.githubUrl || ''),
    liveDemoUrl: pickField('liveDemoUrl', generated.liveDemoUrl || ''),
    businessProblem: isAnalytics ? pickField('businessProblem', analytics.businessProblem || '') : currentForm.businessProblem,
    projectObjectives: isAnalytics
      ? pickField('projectObjectives', normalizeStringList(analytics.projectObjectives))
      : currentForm.projectObjectives,
    datasetInformation: isAnalytics
      ? pickField('datasetInformation', analytics.datasetInformation || '')
      : currentForm.datasetInformation,
    dataCleaning: isAnalytics ? pickField('dataCleaning', analytics.dataCleaning || '') : currentForm.dataCleaning,
    methodology: isAnalytics ? pickField('methodology', analytics.methodology || '') : currentForm.methodology,
    keyMetrics: isAnalytics ? pickField('keyMetrics', normalizeKeyMetrics(analytics.keyMetrics)) : currentForm.keyMetrics,
    keyFindings: isAnalytics ? pickField('keyFindings', normalizeKeyFindings(analytics.keyFindings)) : currentForm.keyFindings,
    recommendations: isAnalytics
      ? pickField('recommendations', normalizeStringList(analytics.recommendations))
      : currentForm.recommendations,
    // Always preserve visibility, display order, featured state, and publication status
    displayOrder: currentForm.displayOrder,
    isFeatured: currentForm.isFeatured,
    status: currentForm.status,
  };

  const nextCategoryIsCustom = !validCategories.includes(nextForm.category);

  return {
    form: nextForm,
    customCategory: nextCategoryIsCustom,
  };
}
