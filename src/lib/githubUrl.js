const GITHUB_HOSTS = new Set(['github.com', 'www.github.com']);
const OWNER_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_REGEX = /^[A-Za-z0-9_.-]{1,100}$/;

function sanitizeSubpath(rawSubpath) {
  const cleaned = String(rawSubpath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .trim();

  if (!cleaned) return '';

  const segments = cleaned.split('/').filter(Boolean);
  for (const segment of segments) {
    if (segment === '.' || segment === '..' || segment.includes('\0')) {
      return null;
    }
  }

  return segments.join('/');
}

/**
 * Strictly parses and validates a public GitHub repository URL, including
 * optional branch and subdirectory paths (e.g. /tree/main/the-jeep-cafe).
 */
export function parseGitHubRepoUrl(rawInput) {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a GitHub repository URL.' };
  }

  if (trimmed.length > 500 || /[\s<>'"`]/.test(trimmed)) {
    return { valid: false, error: 'GitHub URL contains invalid characters or exceeds maximum length.' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Enter a valid GitHub URL starting with https://github.com/owner/repo.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'GitHub repository URL must use https://.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'GitHub repository URL must not contain embedded credentials.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!GITHUB_HOSTS.has(host)) {
    return {
      valid: false,
      error: 'Only public https://github.com repository URLs are supported.',
    };
  }

  const rawSegments = parsed.pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return null;
      }
    });

  if (rawSegments.some((segment) => segment === null || segment === '.' || segment === '..')) {
    return { valid: false, error: 'GitHub repository path contains invalid segments.' };
  }

  if (rawSegments.length < 2) {
    return {
      valid: false,
      error: 'Include both repository owner and repository name (e.g. https://github.com/owner/repo).',
    };
  }

  const owner = rawSegments[0];
  let repo = rawSegments[1];
  if (repo.endsWith('.git')) {
    repo = repo.slice(0, -4);
  }

  if (!OWNER_REGEX.test(owner)) {
    return { valid: false, error: 'Invalid GitHub repository owner name.' };
  }

  if (!REPO_REGEX.test(repo) || repo === '.' || repo === '..') {
    return { valid: false, error: 'Invalid GitHub repository name.' };
  }

  let branch = '';
  let subpath = '';
  let refTailSegments = [];

  if (rawSegments.length > 2) {
    const mode = rawSegments[2].toLowerCase();
    if (mode === 'tree' || mode === 'blob') {
      if (rawSegments.length < 4) {
        return {
          valid: false,
          error: 'GitHub /tree/ URL is missing the branch name.',
        };
      }
      branch = rawSegments[3];
      refTailSegments = rawSegments.slice(3);
      if (rawSegments.length > 4) {
        const candidateSubpath = sanitizeSubpath(rawSegments.slice(4).join('/'));
        if (candidateSubpath === null) {
          return { valid: false, error: 'Invalid subdirectory path in GitHub URL.' };
        }
        // If someone pasted a /blob/ link to a specific file, scope to its parent folder
        if (mode === 'blob') {
          const parts = candidateSubpath.split('/');
          parts.pop();
          subpath = parts.join('/');
        } else {
          subpath = candidateSubpath;
        }
      }
    } else {
      return {
        valid: false,
        error: 'Unsupported GitHub URL path. Use https://github.com/owner/repo or https://github.com/owner/repo/tree/branch/subfolder.',
      };
    }
  }

  const repoUrl = `https://github.com/${owner}/${repo}`;
  const canonicalUrl = branch
    ? subpath
      ? `${repoUrl}/tree/${encodeURIComponent(branch)}/${subpath.split('/').map(encodeURIComponent).join('/')}`
      : `${repoUrl}/tree/${encodeURIComponent(branch)}`
    : repoUrl;

  return {
    valid: true,
    error: '',
    owner,
    repo,
    branch,
    subpath,
    refTailSegments,
    repoUrl,
    canonicalUrl,
  };
}
