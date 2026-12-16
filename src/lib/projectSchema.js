export const PROJECT_CATEGORIES = [
  'Full-Stack Web Application',
  'Frontend Web Application',
  'Web Portfolio',
  'EdTech Platform',
  'Smart Systems & AI Prototype',
  'Architecture & Web Design',
  'Mobile Application',
  'Developer Tool & API',
];

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
];

export const ALLOWED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'avif'];

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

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

export function normalizeScreenshots(value) {
  const raw = Array.isArray(value) ? value : [];
  const seen = new Set();
  const urls = [];
  for (const item of raw) {
    const candidate = typeof item === 'string' ? item : item?.url;
    const checked = normalizeSafeUrl(candidate, { allowRelative: true });
    if (!checked.valid || !checked.value) continue;
    if (seen.has(checked.value)) continue;
    seen.add(checked.value);
    urls.push(checked.value);
  }
  return urls;
}

export function normalizeProjectRecord(row) {
  if (!row || typeof row !== 'object') return null;

  const thumbnailCheck = normalizeSafeUrl(row.thumbnail_url ?? row.thumbnailUrl ?? row.image ?? '', {
    allowRelative: true,
  });
  const githubCheck = normalizeSafeUrl(row.github_url ?? row.githubUrl ?? row.link ?? '');
  const liveCheck = normalizeSafeUrl(row.live_demo_url ?? row.liveDemoUrl ?? '');

  const screenshots = normalizeScreenshots(row.screenshots);
  const thumbnailUrl = thumbnailCheck.valid ? thumbnailCheck.value : '';
  const statusRaw = String(row.status || 'published').toLowerCase();
  const status = statusRaw === 'draft' ? 'draft' : 'published';
  const orderNum = Number(row.display_order ?? row.displayOrder ?? 0);

  return {
    id: String(row.id ?? row.slug ?? ''),
    slug: String(row.slug || slugifyTitle(row.title)),
    title: String(row.title || '').trim(),
    category: String(row.category || 'Web Application').trim(),
    shortSummary: String(row.short_summary ?? row.shortSummary ?? row.description ?? '').trim(),
    detailedDescription: String(
      row.detailed_description ?? row.detailedDescription ?? row.short_summary ?? row.shortSummary ?? row.description ?? ''
    ).trim(),
    thumbnailUrl,
    screenshots,
    keyFeatures: normalizeStringList(row.key_features ?? row.keyFeatures),
    frontendTech: normalizeStringList(row.frontend_tech ?? row.frontendTech),
    backendTech: normalizeStringList(row.backend_tech ?? row.backendTech),
    databaseTech: normalizeStringList(row.database_tech ?? row.databaseTech),
    toolsApis: normalizeStringList(row.tools_apis ?? row.toolsApis),
    githubUrl: githubCheck.valid ? githubCheck.value : '',
    liveDemoUrl: liveCheck.valid ? liveCheck.value : '',
    isFeatured: Boolean(row.is_featured ?? row.isFeatured ?? false),
    status,
    displayOrder: Number.isFinite(orderNum) ? Math.trunc(orderNum) : 0,
    createdAt: row.created_at ?? row.createdAt ?? null,
    updatedAt: row.updated_at ?? row.updatedAt ?? null,
  };
}

export function createEmptyProjectForm(nextOrder = 1) {
  return {
    title: '',
    slug: '',
    category: PROJECT_CATEGORIES[0],
    shortSummary: '',
    detailedDescription: '',
    thumbnailUrl: '',
    screenshots: [],
    keyFeatures: [],
    frontendTech: [],
    backendTech: [],
    databaseTech: [],
    toolsApis: [],
    githubUrl: '',
    liveDemoUrl: '',
    isFeatured: false,
    status: 'draft',
    displayOrder: nextOrder,
  };
}

export function toProjectPayload(form) {
  const errors = {};
  const title = String(form?.title || '').trim();
  const category = String(form?.category || '').trim();
  const shortSummary = String(form?.shortSummary ?? form?.short_summary ?? '').trim();
  const detailedDescription = String(form?.detailedDescription ?? form?.detailed_description ?? '').trim();

  if (!title) {
    errors.title = 'Project title is required.';
  } else if (title.length > 140) {
    errors.title = 'Project title must be 140 characters or fewer.';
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

  const rawStatus = String(form?.status || 'draft').toLowerCase();
  const status = rawStatus === 'published' ? 'published' : 'draft';

  const orderRaw = Number(form?.displayOrder ?? form?.display_order ?? 0);
  const displayOrder = Number.isFinite(orderRaw) ? Math.max(0, Math.trunc(orderRaw)) : 0;

  const screenshots = normalizeScreenshots(form?.screenshots);
  const thumbnailUrl = thumbnailCheck.value || screenshots[0] || '';
  const slug = slugifyTitle(form?.slug || title);

  const payload = {
    slug,
    title,
    category,
    short_summary: shortSummary,
    detailed_description: detailedDescription || shortSummary,
    thumbnail_url: thumbnailUrl,
    screenshots,
    key_features: normalizeStringList(form?.keyFeatures ?? form?.key_features),
    frontend_tech: normalizeStringList(form?.frontendTech ?? form?.frontend_tech),
    backend_tech: normalizeStringList(form?.backendTech ?? form?.backend_tech),
    database_tech: normalizeStringList(form?.databaseTech ?? form?.database_tech),
    tools_apis: normalizeStringList(form?.toolsApis ?? form?.tools_apis),
    github_url: githubCheck.value,
    live_demo_url: liveCheck.value,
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

export function filterPublishedProjects(projects) {
  return sortProjects((projects || []).filter((project) => project && project.status === 'published'));
}

export function getProjectMediaGallery(project) {
  if (!project) return [];
  const items = [];
  const seen = new Set();
  for (const url of [project.thumbnailUrl, ...(project.screenshots || [])]) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    items.push(url);
  }
  return items;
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

  for (const project of list) {
    if (project.status === 'published') published += 1;
    else drafts += 1;
    if (project.isFeatured) featured += 1;
  }

  return {
    total: list.length,
    published,
    drafts,
    featured,
  };
}
