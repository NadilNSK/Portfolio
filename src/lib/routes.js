export function normalizePathname(pathname) {
  const raw = String(pathname || '/').split('?')[0].split('#')[0].trim();
  if (!raw || raw === '/') return '/';
  const withLeadingSlash = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeadingSlash.replace(/\/+$/, '') || '/';
}

export function isAdminRoute(pathname) {
  const normalized = normalizePathname(pathname).toLowerCase();
  return normalized === '/admin' || normalized.startsWith('/admin/');
}

export function isProjectsBaseRoute(pathname) {
  return normalizePathname(pathname).toLowerCase() === '/projects';
}

export function getProjectSlugFromPath(pathname) {
  const normalized = normalizePathname(pathname);
  const match = normalized.match(/^\/projects\/([^/]+)$/i);
  if (!match) return null;
  let decoded = match[1];
  try {
    decoded = decodeURIComponent(match[1]);
  } catch {
    // Keep raw segment if percent-encoding is malformed
  }
  const slug = decoded.trim().toLowerCase();
  return slug || null;
}

export function isProjectRoute(pathname) {
  return Boolean(getProjectSlugFromPath(pathname));
}

export function buildProjectPath(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return '/projects';
  return `/projects/${encodeURIComponent(normalized)}`;
}

export function findProjectBySlug(projectsByType, slug) {
  const target = String(slug || '').trim().toLowerCase();
  if (!target || !projectsByType || typeof projectsByType !== 'object') return null;

  for (const [category, list] of Object.entries(projectsByType)) {
    if (!Array.isArray(list)) continue;
    const index = list.findIndex(
      (project) => String(project?.slug || '').trim().toLowerCase() === target
    );
    if (index !== -1) {
      return {
        category,
        index,
        project: list[index],
      };
    }
  }
  return null;
}
