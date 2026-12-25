export const PROJECT_TYPES = {
  SOFTWARE_ENGINEERING: 'software_engineering',
  DATA_ANALYTICS: 'data_analytics',
};

export const PROJECT_TYPE_LIST = [
  {
    id: PROJECT_TYPES.SOFTWARE_ENGINEERING,
    title: 'Software Engineering',
    subtitle: 'Full-Stack | Web | Applications',
    shortLabel: 'Software Engineering',
  },
  {
    id: PROJECT_TYPES.DATA_ANALYTICS,
    title: 'Data Analytics',
    subtitle: 'Power BI | SQL | Excel',
    shortLabel: 'Data Analytics',
  },
];

export const SOFTWARE_CATEGORIES = [
  'Full-Stack Web Application',
  'Frontend Web Application',
  'Web Portfolio',
  'EdTech Platform',
  'Smart Systems & AI Prototype',
  'Architecture & Web Design',
  'Mobile Application',
  'Developer Tool & API',
];

export const ANALYTICS_CATEGORIES = [
  'Power BI Dashboard',
  'Business Intelligence',
  'SQL Data Analysis',
  'Excel Data Analysis',
  'Exploratory Data Analysis (EDA)',
  'Python Data Analysis',
  'Data Analytics',
];

export const ANALYTICS_TECH_SUGGESTIONS = [
  'Power BI',
  'DAX',
  'Power Query',
  'SQL',
  'Excel',
  'Python',
  'Pandas',
  'PostgreSQL',
  'Data Modeling',
];

// Preserved alias for backwards compatibility with existing imports.
export const PROJECT_CATEGORIES = SOFTWARE_CATEGORIES;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
];

export const ALLOWED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'avif'];

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_EMBED_HOSTS = new Set([
  'app.powerbi.com',
  'app.fabric.microsoft.com',
  'public.tableau.com',
  'lookerstudio.google.com',
]);

export function normalizeProjectType(value) {
  const cleaned = String(value || '').trim().toLowerCase();
  return cleaned === PROJECT_TYPES.DATA_ANALYTICS
    ? PROJECT_TYPES.DATA_ANALYTICS
    : PROJECT_TYPES.SOFTWARE_ENGINEERING;
}

export function getCategoriesForType(projectType) {
  return normalizeProjectType(projectType) === PROJECT_TYPES.DATA_ANALYTICS
    ? ANALYTICS_CATEGORIES
    : SOFTWARE_CATEGORIES;
}

export function slugifyTitle(title) {
  const base = String(title || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return base || 'project';
}

export function normalizeStringList(value) {
  const rawList = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[\n,]/)
      : [];

  const seen = new Set();
  const result = [];
  for (const entry of rawList) {
    const cleaned = String(entry ?? '').trim();
    if (!cleaned) continue;
    const dedupeKey = cleaned.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(cleaned);
  }
  return result;
}

export function normalizeSafeUrl(value, { allowRelative = false } = {}) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return { valid: true, value: '' };

  if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (/[\s<>'"]/.test(trimmed)) {
      return { valid: false, value: trimmed, error: 'Relative asset path contains invalid characters.' };
    }
    return { valid: true, value: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, value: trimmed, error: 'URL must start with https:// or http://.' };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, value: trimmed, error: 'Enter a valid URL starting with https://.' };
  }
}

export function normalizeEmbedUrl(value) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return { valid: true, value: '' };

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, value: trimmed, error: 'Embed URL must use https://.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_EMBED_HOSTS.has(host)) {
      return {
        valid: false,
        value: trimmed,
        error: 'Embed URL must be a public HTTPS BI embed link (e.g. app.powerbi.com, app.fabric.microsoft.com, public.tableau.com, or lookerstudio.google.com).',
      };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, value: trimmed, error: 'Enter a valid HTTPS public embed URL.' };
  }
}

export function isAllowedPublicEmbedUrl(url) {
  const check = normalizeEmbedUrl(url);
  return Boolean(check.valid && check.value);
}

export function validateImageFile(file) {
  if (!file || typeof file !== 'object') {
    return { valid: false, error: 'Please select an image file.' };
  }

  const size = Number(file.size || 0);
  if (!Number.isFinite(size) || size <= 0) {
    return { valid: false, error: 'The selected image file is empty.' };
  }
  if (size > MAX_IMAGE_SIZE_BYTES) {
    const maxMb = (MAX_IMAGE_SIZE_BYTES / (1024 * 1024)).toFixed(0);
    return { valid: false, error: `Image exceeds the ${maxMb} MB maximum file size.` };
  }

  const mime = String(file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mime)) {
    return {
      valid: false,
      error: 'Unsupported image type. Allowed formats: JPEG, PNG, WebP, or AVIF.',
    };
  }

  const fileName = String(file.name || '');
  const ext = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : '';
  if (ext && !ALLOWED_IMAGE_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      error: 'Unsupported file extension. Allowed: .jpg, .jpeg, .png, .webp, .avif.',
    };
  }

  return { valid: true, error: '' };
}

export function normalizeScreenshotItems(value) {
  const raw = Array.isArray(value) ? value : [];
  const seen = new Set();
  const items = [];

  for (const entry of raw) {
    const candidateUrl = typeof entry === 'string' ? entry : entry?.url;
    const checked = normalizeSafeUrl(candidateUrl, { allowRelative: true });
    if (!checked.valid || !checked.value) continue;
    if (seen.has(checked.value)) continue;
    seen.add(checked.value);

    const caption = typeof entry === 'object' && entry !== null
      ? String(entry.caption ?? entry.title ?? '').trim().slice(0, 120)
      : '';
    items.push({ url: checked.value, caption });
  }

  return items;
}

export function normalizeScreenshots(value) {
  return normalizeScreenshotItems(value).map((item) => item.url);
}

export function serializeScreenshotItems(value) {
  return normalizeScreenshotItems(value).map((item) => (
    item.caption ? { url: item.url, caption: item.caption } : item.url
  ));
}

export function normalizeKeyMetrics(value) {
  if (!Array.isArray(value)) return [];
  const result = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name ?? item.label ?? '').trim().slice(0, 90);
    const metricValue = String(item.value ?? '').trim().slice(0, 60);
    const description = String(item.description ?? '').trim().slice(0, 220);
    if (!name && !metricValue) continue;
    result.push({ name, value: metricValue, description });
  }
  return result;
}

export function normalizeKeyFindings(value) {
  if (!Array.isArray(value)) return [];
  const result = [];
  for (const item of value) {
    if (typeof item === 'string') {
      const text = item.trim();
      if (!text) continue;
      result.push({ title: text.slice(0, 140), description: '' });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const title = String(item.title ?? '').trim().slice(0, 140);
    const description = String(item.description ?? '').trim().slice(0, 600);
    if (!title && !description) continue;
    result.push({ title, description });
  }
  return result;
}

export function normalizeProjectRecord(row) {
  if (!row || typeof row !== 'object') return null;

  const projectType = normalizeProjectType(row.project_type ?? row.projectType);
  const thumbnailCheck = normalizeSafeUrl(row.thumbnail_url ?? row.thumbnailUrl ?? row.image ?? '', {
    allowRelative: true,
  });
  const githubCheck = normalizeSafeUrl(row.github_url ?? row.githubUrl ?? row.link ?? '');
  const liveCheck = normalizeSafeUrl(row.live_demo_url ?? row.liveDemoUrl ?? '');
  const dashboardCheck = normalizeSafeUrl(row.dashboard_url ?? row.dashboardUrl ?? '');
  const embedCheck = normalizeEmbedUrl(row.dashboard_embed_url ?? row.dashboardEmbedUrl ?? '');
  const caseStudyCheck = normalizeSafeUrl(row.case_study_url ?? row.caseStudyUrl ?? '');

  const screenshotItems = normalizeScreenshotItems(row.screenshots ?? row.screenshotItems);
  const screenshots = screenshotItems.map((item) => item.url);
  const thumbnailUrl = thumbnailCheck.valid ? thumbnailCheck.value : '';
  const statusRaw = String(row.status || 'published').toLowerCase();
  const status = statusRaw === 'draft' ? 'draft' : 'published';
  const orderNum = Number(row.display_order ?? row.displayOrder ?? 0);
  const dashboardEmbedUrl = embedCheck.valid ? embedCheck.value : '';
  const enableDashboardEmbed = Boolean(
    (row.enable_dashboard_embed ?? row.enableDashboardEmbed ?? false) && dashboardEmbedUrl
  );

  return {
    id: String(row.id ?? row.slug ?? ''),
    slug: String(row.slug || slugifyTitle(row.title)),
    projectType,
    title: String(row.title || '').trim(),
    subtitle: String(row.subtitle || '').trim(),
    category: String(row.category || (projectType === PROJECT_TYPES.DATA_ANALYTICS ? ANALYTICS_CATEGORIES[0] : 'Web Application')).trim(),
    shortSummary: String(row.short_summary ?? row.shortSummary ?? row.description ?? '').trim(),
    detailedDescription: String(
      row.detailed_description ?? row.detailedDescription ?? row.short_summary ?? row.shortSummary ?? row.description ?? ''
    ).trim(),
    thumbnailUrl,
    screenshots,
    screenshotItems,
    keyFeatures: normalizeStringList(row.key_features ?? row.keyFeatures),
    frontendTech: normalizeStringList(row.frontend_tech ?? row.frontendTech),
    backendTech: normalizeStringList(row.backend_tech ?? row.backendTech),
    databaseTech: normalizeStringList(row.database_tech ?? row.databaseTech),
    toolsApis: normalizeStringList(row.tools_apis ?? row.toolsApis),
    githubUrl: githubCheck.valid ? githubCheck.value : '',
    liveDemoUrl: liveCheck.valid ? liveCheck.value : '',
    businessProblem: String(row.business_problem ?? row.businessProblem ?? '').trim(),
    projectObjectives: normalizeStringList(row.project_objectives ?? row.projectObjectives),
    datasetInformation: String(row.dataset_information ?? row.datasetInformation ?? '').trim(),
    dataCleaning: String(row.data_cleaning ?? row.dataCleaning ?? '').trim(),
    methodology: String(row.methodology ?? '').trim(),
    keyMetrics: normalizeKeyMetrics(row.key_metrics ?? row.keyMetrics),
    keyFindings: normalizeKeyFindings(row.key_findings ?? row.keyFindings),
    recommendations: normalizeStringList(row.recommendations),
    dashboardUrl: dashboardCheck.valid ? dashboardCheck.value : '',
    dashboardEmbedUrl,
    enableDashboardEmbed,
    caseStudyUrl: caseStudyCheck.valid ? caseStudyCheck.value : '',
    isFeatured: Boolean(row.is_featured ?? row.isFeatured ?? false),
    status,
    displayOrder: Number.isFinite(orderNum) ? Math.trunc(orderNum) : 0,
    createdAt: row.created_at ?? row.createdAt ?? null,
    updatedAt: row.updated_at ?? row.updatedAt ?? null,
  };
}

export function createEmptyProjectForm(nextOrder = 1, projectType = PROJECT_TYPES.SOFTWARE_ENGINEERING) {
  const normalizedType = normalizeProjectType(projectType);
  const categories = getCategoriesForType(normalizedType);

  return {
    projectType: normalizedType,
    title: '',
    subtitle: '',
    slug: '',
    category: categories[0],
    shortSummary: '',
    detailedDescription: '',
    thumbnailUrl: '',
    screenshotItems: [],
    screenshots: [],
    keyFeatures: [],
    frontendTech: [],
    backendTech: [],
    databaseTech: [],
    toolsApis: [],
    githubUrl: '',
    liveDemoUrl: '',
    businessProblem: '',
    projectObjectives: [],
    datasetInformation: '',
    dataCleaning: '',
    methodology: '',
    keyMetrics: [],
    keyFindings: [],
    recommendations: [],
    dashboardUrl: '',
    dashboardEmbedUrl: '',
    enableDashboardEmbed: false,
    caseStudyUrl: '',
    isFeatured: false,
    status: 'draft',
    displayOrder: nextOrder,
  };
}

export function toProjectPayload(form) {
  const errors = {};
  const projectType = normalizeProjectType(form?.projectType ?? form?.project_type);
  const title = String(form?.title || '').trim();
  const subtitle = String(form?.subtitle || '').trim();
  const category = String(form?.category || '').trim();
  const shortSummary = String(form?.shortSummary ?? form?.short_summary ?? '').trim();
  const detailedDescription = String(form?.detailedDescription ?? form?.detailed_description ?? '').trim();
  const businessProblem = String(form?.businessProblem ?? form?.business_problem ?? '').trim();
  const datasetInformation = String(form?.datasetInformation ?? form?.dataset_information ?? '').trim();
  const dataCleaning = String(form?.dataCleaning ?? form?.data_cleaning ?? '').trim();
  const methodology = String(form?.methodology ?? '').trim();

  if (!title) {
    errors.title = 'Project title is required.';
  } else if (title.length > 140) {
    errors.title = 'Project title must be 140 characters or fewer.';
  }

  if (subtitle.length > 180) {
    errors.subtitle = 'Project subtitle must be 180 characters or fewer.';
  }

  if (!category) {
    errors.category = 'Select or enter a project category.';
  } else if (category.length > 80) {
    errors.category = 'Category must be 80 characters or fewer.';
  }

  if (!shortSummary) {
    errors.shortSummary = 'Short summary is required.';
  } else if (shortSummary.length > 320) {
    errors.shortSummary = 'Short summary must be 320 characters or fewer.';
  }

  if (detailedDescription.length > 4000) {
    errors.detailedDescription = 'Detailed description must be 4000 characters or fewer.';
  }
  if (businessProblem.length > 2000) {
    errors.businessProblem = 'Business problem must be 2000 characters or fewer.';
  }
  if (datasetInformation.length > 2000) {
    errors.datasetInformation = 'Dataset information must be 2000 characters or fewer.';
  }
  if (dataCleaning.length > 2000) {
    errors.dataCleaning = 'Data cleaning details must be 2000 characters or fewer.';
  }
  if (methodology.length > 2000) {
    errors.methodology = 'Methodology must be 2000 characters or fewer.';
  }

  const thumbnailCheck = normalizeSafeUrl(form?.thumbnailUrl ?? form?.thumbnail_url ?? '', {
    allowRelative: true,
  });
  if (!thumbnailCheck.valid) {
    errors.thumbnailUrl = thumbnailCheck.error;
  }

  const githubCheck = normalizeSafeUrl(form?.githubUrl ?? form?.github_url ?? '');
  if (!githubCheck.valid) {
    errors.githubUrl = githubCheck.error;
  }

  const liveCheck = normalizeSafeUrl(form?.liveDemoUrl ?? form?.live_demo_url ?? '');
  if (!liveCheck.valid) {
    errors.liveDemoUrl = liveCheck.error;
  }

  const dashboardCheck = normalizeSafeUrl(form?.dashboardUrl ?? form?.dashboard_url ?? '');
  if (!dashboardCheck.valid) {
    errors.dashboardUrl = dashboardCheck.error;
  }

  const embedCheck = normalizeEmbedUrl(form?.dashboardEmbedUrl ?? form?.dashboard_embed_url ?? '');
  if (!embedCheck.valid) {
    errors.dashboardEmbedUrl = embedCheck.error;
  }

  const enableDashboardEmbed = Boolean(form?.enableDashboardEmbed ?? form?.enable_dashboard_embed ?? false);
  if (enableDashboardEmbed && !embedCheck.value && !errors.dashboardEmbedUrl) {
    errors.dashboardEmbedUrl = 'Provide a valid public HTTPS embed URL before enabling embedded view.';
  }

  const caseStudyCheck = normalizeSafeUrl(form?.caseStudyUrl ?? form?.case_study_url ?? '');
  if (!caseStudyCheck.valid) {
    errors.caseStudyUrl = caseStudyCheck.error;
  }

  const rawStatus = String(form?.status || 'draft').toLowerCase();
  const status = rawStatus === 'published' ? 'published' : 'draft';

  const orderRaw = Number(form?.displayOrder ?? form?.display_order ?? 0);
  const displayOrder = Number.isFinite(orderRaw) ? Math.max(0, Math.trunc(orderRaw)) : 0;

  const rawScreenshots = form?.screenshotItems ?? form?.screenshots;
  const serializedScreenshots = serializeScreenshotItems(rawScreenshots);
  const firstShotUrl = normalizeScreenshotItems(rawScreenshots)[0]?.url || '';
  const thumbnailUrl = thumbnailCheck.value || firstShotUrl || '';
  const slug = slugifyTitle(form?.slug || title);

  const payload = {
    slug,
    project_type: projectType,
    title,
    subtitle,
    category,
    short_summary: shortSummary,
    detailed_description: detailedDescription || shortSummary,
    thumbnail_url: thumbnailUrl,
    screenshots: serializedScreenshots,
    key_features: normalizeStringList(form?.keyFeatures ?? form?.key_features),
    frontend_tech: normalizeStringList(form?.frontendTech ?? form?.frontend_tech),
    backend_tech: normalizeStringList(form?.backendTech ?? form?.backend_tech),
    database_tech: normalizeStringList(form?.databaseTech ?? form?.database_tech),
    tools_apis: normalizeStringList(form?.toolsApis ?? form?.tools_apis),
    github_url: githubCheck.value,
    live_demo_url: liveCheck.value,
    business_problem: businessProblem,
    project_objectives: normalizeStringList(form?.projectObjectives ?? form?.project_objectives),
    dataset_information: datasetInformation,
    data_cleaning: dataCleaning,
    methodology,
    key_metrics: normalizeKeyMetrics(form?.keyMetrics ?? form?.key_metrics),
    key_findings: normalizeKeyFindings(form?.keyFindings ?? form?.key_findings),
    recommendations: normalizeStringList(form?.recommendations),
    dashboard_url: dashboardCheck.value,
    dashboard_embed_url: embedCheck.value,
    enable_dashboard_embed: Boolean(enableDashboardEmbed && embedCheck.value),
    case_study_url: caseStudyCheck.value,
    is_featured: Boolean(form?.isFeatured ?? form?.is_featured ?? false),
    status,
    display_order: displayOrder,
  };

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload,
  };
}

export function sortProjects(projects) {
  return [...(projects || [])].sort((a, b) => {
    const orderDiff = (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    const dateA = a.createdAt ? Date.parse(a.createdAt) : 0;
    const dateB = b.createdAt ? Date.parse(b.createdAt) : 0;
    if (dateA !== dateB) return dateA - dateB;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
}

export function filterPublishedProjects(projects, projectType = null) {
  const targetType = projectType ? normalizeProjectType(projectType) : null;
  return sortProjects(
    (projects || []).filter((project) => {
      if (!project || project.status !== 'published') return false;
      if (targetType && normalizeProjectType(project.projectType) !== targetType) return false;
      return true;
    })
  );
}

export function getProjectMediaEntries(project) {
  if (!project) return [];
  const entries = [];
  const seen = new Set();

  const rawItems = Array.isArray(project.screenshotItems) && project.screenshotItems.length > 0
    ? project.screenshotItems
    : normalizeScreenshotItems(project.screenshots);

  const byUrl = new Map(rawItems.map((item) => [item.url, item.caption || '']));

  if (project.thumbnailUrl && !seen.has(project.thumbnailUrl)) {
    seen.add(project.thumbnailUrl);
    entries.push({
      url: project.thumbnailUrl,
      caption: byUrl.get(project.thumbnailUrl) || '',
    });
  }

  for (const item of rawItems) {
    if (!item?.url || seen.has(item.url)) continue;
    seen.add(item.url);
    entries.push({ url: item.url, caption: item.caption || '' });
  }

  return entries;
}

export function getProjectMediaGallery(project) {
  return getProjectMediaEntries(project).map((entry) => entry.url);
}

export function getGroupedTechnologies(project) {
  if (!project) return [];
  const groups = [
    { key: 'frontend', label: 'Frontend', items: project.frontendTech || [] },
    { key: 'backend', label: 'Backend', items: project.backendTech || [] },
    { key: 'database', label: 'Database', items: project.databaseTech || [] },
    { key: 'tools', label: 'Tools & APIs', items: project.toolsApis || [] },
  ];
  return groups.filter((group) => group.items.length > 0);
}

export function getAllProjectTechnologies(project) {
  if (!project) return [];
  return normalizeStringList([
    ...(project.frontendTech || []),
    ...(project.backendTech || []),
    ...(project.databaseTech || []),
    ...(project.toolsApis || []),
  ]);
}

export function computeDashboardStats(projects) {
  const list = projects || [];
  let published = 0;
  let drafts = 0;
  let featured = 0;
  let softwareEngineering = 0;
  let dataAnalytics = 0;

  for (const project of list) {
    if (project.status === 'published') published += 1;
    else drafts += 1;
    if (project.isFeatured) featured += 1;
    if (normalizeProjectType(project.projectType) === PROJECT_TYPES.DATA_ANALYTICS) {
      dataAnalytics += 1;
    } else {
      softwareEngineering += 1;
    }
  }

  return {
    total: list.length,
    published,
    drafts,
    featured,
    softwareEngineering,
    dataAnalytics,
  };
}
