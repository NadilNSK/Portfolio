import { parseGitHubRepoUrl } from '../../src/lib/githubUrl.js';

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com';
const MAX_INSPECTED_FILES = 26;
const MAX_FILE_CHARS = 11_000;
const MAX_TOTAL_CONTENT_CHARS = 115_000;
const MAX_BLOB_SIZE_BYTES = 220_000;
const FETCH_CONCURRENCY = 6;
const REQUEST_TIMEOUT_MS = 15_000;

const IGNORED_DIRECTORY_SEGMENTS = new Set([
  'node_modules',
  'vendor',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.output',
  '.git',
  '.github',
  '.vscode',
  '.idea',
  'coverage',
  '__pycache__',
  '.pytest_cache',
  '.venv',
  'venv',
  'env',
  'target',
  'bin',
  'obj',
  '.cache',
  '.turbo',
  'out',
  'tmp',
  '.tmp',
  'pods',
  '.gradle',
  'storage/framework',
]);

const IGNORED_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'bmp', 'tiff', 'svg',
  'mp4', 'webm', 'mov', 'avi', 'mp3', 'wav', 'ogg', 'flac',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pbix',
  'zip', 'tar', 'gz', 'rar', '7z', 'jar', 'war', 'whl',
  'woff', 'woff2', 'ttf', 'otf', 'eot',
  'exe', 'dll', 'so', 'dylib', 'bin', 'pyc', 'pyo', 'class', 'o', 'a',
  'sqlite', 'sqlite3', 'db', 'map', 'glb', 'gltf', 'fbx', 'obj', 'psd', 'fig',
]);

const LOCKFILE_NAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'composer.lock',
  'poetry.lock',
  'cargo.lock',
  'pubspec.lock',
  'gemfile.lock',
]);

const MANIFEST_NAMES = new Set([
  'package.json',
  'composer.json',
  'requirements.txt',
  'pyproject.toml',
  'pubspec.yaml',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'go.mod',
  'cargo.toml',
  'gemfile',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'vercel.json',
  'netlify.toml',
  'supabase/config.toml',
  'supabase/config.jsonc',
  '.env.example',
]);

export class GitHubAnalysisError extends Error {
  constructor(message, { statusCode = 502, code = 'GITHUB_ERROR', details = null } = {}) {
    super(message);
    this.name = 'GitHubAnalysisError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function getFileExtension(path) {
  const base = path.split('/').pop() || '';
  if (!base.includes('.')) return '';
  return base.split('.').pop().toLowerCase();
}

function getBaseName(path) {
  return (path.split('/').pop() || '').toLowerCase();
}

function isIgnoredPath(relativePath) {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalized.toLowerCase().split('/');
  for (const segment of segments.slice(0, -1)) {
    if (IGNORED_DIRECTORY_SEGMENTS.has(segment)) return true;
  }

  const base = segments[segments.length - 1] || '';
  if (base.endsWith('.min.js') || base.endsWith('.min.css') || base.endsWith('.bundle.js')) {
    return true;
  }
  if (LOCKFILE_NAMES.has(base)) return true;

  const ext = getFileExtension(base);
  if (ext && IGNORED_EXTENSIONS.has(ext)) return true;

  return false;
}

function sanitizeUntrustedText(content, maxChars = MAX_FILE_CHARS) {
  let text = String(content ?? '').replace(/\0/g, '');

  // Redact obvious secret assignments inside .env.example or config snippets
  text = text.replace(
    /((?:API_KEY|SECRET|TOKEN|PASSWORD|PRIVATE_KEY)[A-Z0-9_]*\s*[:=]\s*["']?)([A-Za-z0-9_/+=-]{24,})(["']?)/gi,
    '$1[REDACTED]$3',
  );

  let truncated = false;
  if (text.length > maxChars) {
    text = `${text.slice(0, maxChars)}\n... [truncated at ${maxChars} characters]`;
    truncated = true;
  }

  return { text, truncated };
}

function encodeGitHubPath(filePath) {
  return filePath
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function githubFetchJson(endpoint, { env = process.env, fetchImpl = fetch, raw = false } = {}) {
  const headers = {
    Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
    'User-Agent': 'Nadil-Portfolio-AI-Project-Generator',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const token = String(env.GITHUB_TOKEN || '').trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response;
  try {
    response = await fetchImpl(`${GITHUB_API_BASE}${endpoint}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    const isAbort = err?.name === 'AbortError';
    throw new GitHubAnalysisError(
      isAbort
        ? 'GitHub API request timed out. Please try again.'
        : 'Unable to reach GitHub API. Check network connectivity and try again.',
      { statusCode: 504, code: 'GITHUB_NETWORK_ERROR' },
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const remaining = response.headers.get('x-ratelimit-remaining');
  const resetHeader = response.headers.get('x-ratelimit-reset');

  if (response.status === 403 || response.status === 429) {
    if (remaining === '0' || response.status === 429) {
      const resetTime = resetHeader ? new Date(Number(resetHeader) * 1000).toISOString() : '';
      const resetHint = resetTime ? ` Limit resets at ${resetTime}.` : '';
      const tokenHint = token
        ? ''
        : ' Add a server-side GITHUB_TOKEN environment variable to increase the GitHub API rate limit.';
      throw new GitHubAnalysisError(
        `GitHub API rate limit exceeded.${resetHint}${tokenHint}`,
        { statusCode: 429, code: 'GITHUB_RATE_LIMIT', details: { resetTime } },
      );
    }

    throw new GitHubAnalysisError(
      'GitHub denied access to this repository. Ensure the repository is public or configure a GITHUB_TOKEN with read access.',
      { statusCode: 403, code: 'GITHUB_FORBIDDEN' },
    );
  }

  if (response.status === 404) {
    return { notFound: true, status: 404, data: null };
  }

  if (!response.ok) {
    throw new GitHubAnalysisError(
      `GitHub API returned an unexpected error (HTTP ${response.status}).`,
      { statusCode: 502, code: 'GITHUB_HTTP_ERROR' },
    );
  }

  const data = raw ? await response.text() : await response.json();
  return {
    notFound: false,
    status: response.status,
    data,
    rateLimitRemaining: remaining !== null ? Number(remaining) : null,
  };
}

/**
 * Scores files so manifests, READMEs, schemas, entrypoints, routes, and core
 * application files are prioritized over peripheral or style assets.
 */
function scoreFileForInspection(relativePath) {
  const lower = relativePath.toLowerCase();
  const base = getBaseName(lower);
  const depth = lower.split('/').length - 1;

  if (base === 'readme.md' || base === 'readme.txt' || base === 'readme') return 1000 - depth * 15;
  if (MANIFEST_NAMES.has(base) || MANIFEST_NAMES.has(lower)) return 950 - depth * 15;
  if (/^(vite|next|nuxt|astro|svelte|tailwind|postcss|tsconfig|jsconfig|webpack|vercel|netlify)\..+$/i.test(base)) {
    return 860 - depth * 10;
  }
  if (base === 'schema.prisma' || base === 'schema.sql' || /migrations?\/.+\.(sql|php|py|ts|js)$/.test(lower)) {
    return 830 - depth * 10;
  }
  if (/(^|\/)(routes?|router|api|controllers?|models?|services?|lib|store|hooks?)\//.test(lower)) {
    return 760 - depth * 15;
  }
  if (
    /^(app|main|index|server|program|manage|artisan|layout|page)\.(jsx?|tsx?|php|py|dart|java|cs|go|rs|html)$/.test(base)
  ) {
    return 790 - depth * 20;
  }
  if (/(^|\/)(pages?|views?|screens?|components?|resources\/views|templates?)\//.test(lower)) {
    return 680 - depth * 15;
  }
  if (/\.(sql|graphql|gql|prisma|proto)$/.test(lower)) return 700 - depth * 15;
  if (/\.(tsx?|jsx?|vue|svelte|php|py|dart|java|kt|go|rs|rb|cs)$/.test(lower)) return 620 - depth * 15;
  if (/\.(html|htm|md|yml|yaml|toml|json)$/.test(lower)) return 520 - depth * 15;
  if (/\.(css|scss|sass|less)$/.test(lower)) return 320 - depth * 15;
  return 200 - depth * 15;
}

function summarizeDirectoryStructure(relativePaths) {
  const topEntries = new Map();
  const keyFolders = new Set();

  for (const rel of relativePaths) {
    const parts = rel.split('/');
    const top = parts[0];
    topEntries.set(top, (topEntries.get(top) || 0) + 1);
    if (parts.length > 1) {
      keyFolders.add(parts.slice(0, Math.min(2, parts.length - 1)).join('/'));
    }
  }

  const topSummary = [...topEntries.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(([name, count]) => `${name} (${count} file${count === 1 ? '' : 's'})`);

  return {
    topSummary,
    folders: [...keyFolders].sort().slice(0, 50),
  };
}

function detectSubApplications(allScopeBlobPaths) {
  const manifestParents = new Set();
  for (const rel of allScopeBlobPaths) {
    const lower = rel.toLowerCase();
    const base = getBaseName(lower);
    if (base === 'package.json' || base === 'composer.json' || base === 'requirements.txt' || base === 'pubspec.yaml') {
      const parts = rel.split('/');
      if (parts.length >= 2) {
        manifestParents.add(parts.slice(0, -1).join('/'));
      }
    }
  }
  return [...manifestParents].sort();
}

function addEvidenceTech(bucketMap, name, evidence) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return;
  const key = cleanName.toLowerCase();
  if (!bucketMap.has(key)) {
    bucketMap.set(key, { name: cleanName, evidence: new Set([evidence]) });
  } else {
    bucketMap.get(key).evidence.add(evidence);
  }
}

function extractTechFromPackageJson(pkg, filePath, buckets) {
  const deps = {
    ...(pkg?.dependencies || {}),
    ...(pkg?.devDependencies || {}),
  };

  const depNames = Object.keys(deps);
  const has = (name) => depNames.includes(name);
  const hasPrefix = (prefix) => depNames.some((dep) => dep.startsWith(prefix));

  const frontendMatchers = [
    ['react', 'React'],
    ['next', 'Next.js'],
    ['vue', 'Vue.js'],
    ['nuxt', 'Nuxt'],
    ['svelte', 'Svelte'],
    ['@angular/core', 'Angular'],
    ['astro', 'Astro'],
    ['tailwindcss', 'Tailwind CSS'],
    ['bootstrap', 'Bootstrap'],
    ['@mui/material', 'Material UI'],
    ['@chakra-ui/react', 'Chakra UI'],
    ['framer-motion', 'Framer Motion'],
    ['three', 'Three.js'],
    ['lucide-react', 'Lucide Icons'],
    ['recharts', 'Recharts'],
    ['chart.js', 'Chart.js'],
    ['redux', 'Redux'],
    ['@reduxjs/toolkit', 'Redux Toolkit'],
    ['zustand', 'Zustand'],
    ['react-router-dom', 'React Router'],
    ['@tanstack/react-query', 'TanStack Query'],
    ['typescript', 'TypeScript'],
  ];

  for (const [dep, label] of frontendMatchers) {
    if (has(dep)) addEvidenceTech(buckets.frontend, label, `${filePath}: ${dep}`);
  }

  const backendMatchers = [
    ['express', 'Express.js'],
    ['fastify', 'Fastify'],
    ['koa', 'Koa'],
    ['@nestjs/core', 'NestJS'],
    ['hono', 'Hono'],
    ['socket.io', 'Socket.IO'],
    ['graphql', 'GraphQL'],
    ['@apollo/server', 'Apollo Server'],
    ['jsonwebtoken', 'JWT Authentication'],
    ['passport', 'Passport.js'],
    ['bcrypt', 'bcrypt'],
    ['bcryptjs', 'bcrypt'],
    ['multer', 'Multer'],
    ['cors', 'CORS'],
  ];

  for (const [dep, label] of backendMatchers) {
    if (has(dep)) {
      addEvidenceTech(buckets.backend, label, `${filePath}: ${dep}`);
      addEvidenceTech(buckets.backend, 'Node.js', `${filePath}: ${dep}`);
    }
  }

  const databaseMatchers = [
    ['@supabase/supabase-js', 'Supabase'],
    ['pg', 'PostgreSQL'],
    ['postgres', 'PostgreSQL'],
    ['mysql', 'MySQL'],
    ['mysql2', 'MySQL'],
    ['mongodb', 'MongoDB'],
    ['mongoose', 'MongoDB'],
    ['prisma', 'Prisma'],
    ['@prisma/client', 'Prisma'],
    ['drizzle-orm', 'Drizzle ORM'],
    ['sequelize', 'Sequelize'],
    ['typeorm', 'TypeORM'],
    ['redis', 'Redis'],
    ['ioredis', 'Redis'],
    ['sqlite3', 'SQLite'],
    ['better-sqlite3', 'SQLite'],
    ['firebase', 'Firebase'],
    ['firebase-admin', 'Firebase'],
  ];

  for (const [dep, label] of databaseMatchers) {
    if (has(dep)) addEvidenceTech(buckets.database, label, `${filePath}: ${dep}`);
  }

  const toolsMatchers = [
    ['vite', 'Vite'],
    ['webpack', 'Webpack'],
    ['zod', 'Zod'],
    ['axios', 'Axios'],
    ['stripe', 'Stripe API'],
    ['resend', 'Resend'],
    ['nodemailer', 'Nodemailer'],
    ['@google/genai', 'Google Gemini API'],
    ['@google/generative-ai', 'Google Gemini API'],
    ['openai', 'OpenAI API'],
    ['vitest', 'Vitest'],
    ['jest', 'Jest'],
    ['playwright', 'Playwright'],
    ['eslint', 'ESLint'],
    ['oxlint', 'Oxlint'],
    ['prettier', 'Prettier'],
    ['@vercel/analytics', 'Vercel'],
    ['@vercel/functions', 'Vercel Functions'],
  ];

  for (const [dep, label] of toolsMatchers) {
    if (has(dep)) addEvidenceTech(buckets.toolsApis, label, `${filePath}: ${dep}`);
  }

  if (hasPrefix('@radix-ui/')) {
    addEvidenceTech(buckets.frontend, 'Radix UI', `${filePath}: @radix-ui/*`);
  }
}

function extractTechFromComposerJson(composer, filePath, buckets) {
  const deps = {
    ...(composer?.require || {}),
    ...(composer?.['require-dev'] || {}),
  };
  addEvidenceTech(buckets.backend, 'PHP', filePath);
  for (const dep of Object.keys(deps)) {
    const lower = dep.toLowerCase();
    if (lower === 'laravel/framework') addEvidenceTech(buckets.backend, 'Laravel', `${filePath}: ${dep}`);
    else if (lower.startsWith('symfony/')) addEvidenceTech(buckets.backend, 'Symfony', `${filePath}: ${dep}`);
    else if (lower === 'livewire/livewire') addEvidenceTech(buckets.frontend, 'Livewire', `${filePath}: ${dep}`);
    else if (lower === 'inertiajs/inertia-laravel') addEvidenceTech(buckets.frontend, 'Inertia.js', `${filePath}: ${dep}`);
    else if (lower === 'laravel/sanctum') addEvidenceTech(buckets.backend, 'Laravel Sanctum', `${filePath}: ${dep}`);
    else if (lower === 'stripe/stripe-php') addEvidenceTech(buckets.toolsApis, 'Stripe API', `${filePath}: ${dep}`);
  }
}

function extractTechFromRequirements(text, filePath, buckets) {
  addEvidenceTech(buckets.backend, 'Python', filePath);
  const lower = text.toLowerCase();
  const lines = lower.split(/\r?\n/).map((line) => line.split(/[=<>!~;[\s]/)[0].trim()).filter(Boolean);
  const set = new Set(lines);

  if (set.has('django')) addEvidenceTech(buckets.backend, 'Django', `${filePath}: django`);
  if (set.has('flask')) addEvidenceTech(buckets.backend, 'Flask', `${filePath}: flask`);
  if (set.has('fastapi')) addEvidenceTech(buckets.backend, 'FastAPI', `${filePath}: fastapi`);
  if (set.has('streamlit')) addEvidenceTech(buckets.frontend, 'Streamlit', `${filePath}: streamlit`);
  if (set.has('pandas')) addEvidenceTech(buckets.toolsApis, 'Pandas', `${filePath}: pandas`);
  if (set.has('numpy')) addEvidenceTech(buckets.toolsApis, 'NumPy', `${filePath}: numpy`);
  if (set.has('scikit-learn')) addEvidenceTech(buckets.toolsApis, 'scikit-learn', `${filePath}: scikit-learn`);
  if (set.has('sqlalchemy')) addEvidenceTech(buckets.database, 'SQLAlchemy', `${filePath}: sqlalchemy`);
  if (set.has('psycopg2') || set.has('psycopg2-binary') || set.has('psycopg')) {
    addEvidenceTech(buckets.database, 'PostgreSQL', `${filePath}: psycopg`);
  }
  if (set.has('pymongo')) addEvidenceTech(buckets.database, 'MongoDB', `${filePath}: pymongo`);
  if (set.has('mysql-connector-python') || set.has('pymysql')) {
    addEvidenceTech(buckets.database, 'MySQL', `${filePath}: mysql`);
  }
}

function detectTechnologiesDeterministically({ allScopePaths, inspectedFiles, repoMetadata }) {
  const buckets = {
    frontend: new Map(),
    backend: new Map(),
    database: new Map(),
    toolsApis: new Map(),
  };

  addEvidenceTech(buckets.toolsApis, 'Git', 'GitHub repository');
  addEvidenceTech(buckets.toolsApis, 'GitHub', repoMetadata.htmlUrl);

  let hasHtml = false;
  let hasCss = false;
  let hasJs = false;
  let hasTs = false;
  let hasPhp = false;
  let hasPython = false;
  let hasSql = false;
  let hasDart = false;
  let hasJava = false;
  let hasBlade = false;

  for (const rel of allScopePaths) {
    const lower = rel.toLowerCase();
    const base = getBaseName(lower);
    if (base === 'dockerfile' || base.startsWith('docker-compose')) {
      addEvidenceTech(buckets.toolsApis, 'Docker', rel);
    } else if (base === 'vercel.json') {
      addEvidenceTech(buckets.toolsApis, 'Vercel', rel);
    } else if (base === 'netlify.toml') {
      addEvidenceTech(buckets.toolsApis, 'Netlify', rel);
    } else if (base === 'package-lock.json') {
      addEvidenceTech(buckets.toolsApis, 'npm', rel);
    } else if (base === 'yarn.lock') {
      addEvidenceTech(buckets.toolsApis, 'Yarn', rel);
    } else if (base === 'pnpm-lock.yaml') {
      addEvidenceTech(buckets.toolsApis, 'pnpm', rel);
    } else if (base === 'artisan') {
      addEvidenceTech(buckets.backend, 'Laravel', rel);
    } else if (lower.includes('supabase/')) {
      addEvidenceTech(buckets.database, 'Supabase', rel);
    } else if (lower.endsWith('.pbix')) {
      addEvidenceTech(buckets.toolsApis, 'Power BI', rel);
    } else if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) {
      addEvidenceTech(buckets.toolsApis, 'Excel', rel);
    } else if (lower.endsWith('.ipynb')) {
      addEvidenceTech(buckets.toolsApis, 'Jupyter Notebook', rel);
      hasPython = true;
    }

    if (lower.endsWith('.blade.php')) hasBlade = true;
    if (lower.endsWith('.html') || lower.endsWith('.htm')) hasHtml = true;
    if (lower.endsWith('.css') || lower.endsWith('.scss')) hasCss = true;
    if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) hasJs = true;
    if (lower.endsWith('.ts') || lower.endsWith('.tsx')) hasTs = true;
    if (lower.endsWith('.php')) hasPhp = true;
    if (lower.endsWith('.py')) hasPython = true;
    if (lower.endsWith('.sql')) hasSql = true;
    if (lower.endsWith('.dart')) hasDart = true;
    if (lower.endsWith('.java')) hasJava = true;
  }

  for (const file of inspectedFiles) {
    const base = getBaseName(file.relativePath);
    if (base === 'package.json') {
      try {
        const parsed = JSON.parse(file.rawContent);
        extractTechFromPackageJson(parsed, file.relativePath, buckets);
      } catch {
        // Ignore malformed JSON in untrusted repo
      }
    } else if (base === 'composer.json') {
      try {
        const parsed = JSON.parse(file.rawContent);
        extractTechFromComposerJson(parsed, file.relativePath, buckets);
      } catch {
        // Ignore malformed JSON
      }
    } else if (base === 'requirements.txt') {
      extractTechFromRequirements(file.rawContent, file.relativePath, buckets);
    } else if (base === 'pubspec.yaml') {
      addEvidenceTech(buckets.frontend, 'Flutter', file.relativePath);
      addEvidenceTech(buckets.frontend, 'Dart', file.relativePath);
    } else if (base.endsWith('.sql') || file.relativePath.toLowerCase().includes('schema.sql')) {
      const content = file.rawContent.toLowerCase();
      if (content.includes('timestamptz') || content.includes('jsonb') || content.includes('plpgsql')) {
        addEvidenceTech(buckets.database, 'PostgreSQL', file.relativePath);
      } else if (content.includes('auto_increment') || content.includes('engine=innodb')) {
        addEvidenceTech(buckets.database, 'MySQL', file.relativePath);
      }
    } else if (file.relativePath.toLowerCase().endsWith('.php')) {
      const content = file.rawContent.toLowerCase();
      if (content.includes('mysqli') || content.includes('pdo(') && content.includes('mysql:')) {
        addEvidenceTech(buckets.database, 'MySQL', file.relativePath);
      }
    }
  }

  if (hasHtml) addEvidenceTech(buckets.frontend, 'HTML5', 'HTML source files');
  if (hasCss) addEvidenceTech(buckets.frontend, 'CSS3', 'CSS stylesheets');
  if (hasJs && !hasTs) addEvidenceTech(buckets.frontend, 'JavaScript', 'JavaScript source files');
  if (hasTs) addEvidenceTech(buckets.frontend, 'TypeScript', 'TypeScript source files');
  if (hasBlade) addEvidenceTech(buckets.frontend, 'Blade Templates', 'Laravel Blade views');
  if (hasPhp) addEvidenceTech(buckets.backend, 'PHP', 'PHP source files');
  if (hasPython) addEvidenceTech(buckets.backend, 'Python', 'Python source files');
  if (hasSql && buckets.database.size === 0) addEvidenceTech(buckets.database, 'SQL', 'SQL files');
  if (hasDart) addEvidenceTech(buckets.frontend, 'Dart', 'Dart source files');
  if (hasJava) addEvidenceTech(buckets.backend, 'Java', 'Java source files');

  const serialize = (map) =>
    [...map.values()].map((item) => ({
      name: item.name,
      evidence: [...item.evidence].slice(0, 3).join('; '),
    }));

  return {
    frontend: serialize(buckets.frontend),
    backend: serialize(buckets.backend),
    database: serialize(buckets.database),
    toolsApis: serialize(buckets.toolsApis),
  };
}

async function fetchPublicRawFile(owner, repo, branch, fullPath, { fetchImpl = fetch } = {}) {
  const url = `${GITHUB_RAW_BASE}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeGitHubPath(branch)}/${encodeGitHubPath(fullPath)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Nadil-Portfolio-AI-Project-Generator',
      },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchFilesWithConcurrency(tasks, concurrency = FETCH_CONCURRENCY) {
  const results = new Array(tasks.length);
  let cursor = 0;

  async function worker() {
    while (cursor < tasks.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await tasks[idx]();
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Fetches repository metadata, recursive tree (scoped to subdirectory when provided),
 * prioritized source/manifest/README files, and deterministic tech evidence from GitHub REST API.
 */
export async function analyzeGitHubRepository(rawUrl, { env = process.env, fetchImpl = fetch } = {}) {
  const parsed = parseGitHubRepoUrl(rawUrl);
  if (!parsed.valid) {
    throw new GitHubAnalysisError(parsed.error, { statusCode: 400, code: 'INVALID_GITHUB_URL' });
  }

  const { owner, repo } = parsed;
  const repoRes = await githubFetchJson(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
    env,
    fetchImpl,
  });

  if (repoRes.notFound) {
    throw new GitHubAnalysisError(
      `Repository "${owner}/${repo}" was not found or is private. Make sure the URL is correct and the repository is publicly accessible.`,
      { statusCode: 404, code: 'REPO_NOT_FOUND' },
    );
  }

  const repoData = repoRes.data;
  const defaultBranch = String(repoData.default_branch || 'main');
  let activeBranch = parsed.branch || defaultBranch;
  let activeSubpath = parsed.subpath || '';
  const warnings = [];

  // Fetch recursive git tree for the target branch; if a branch name contained slashes,
  // try progressively longer branch prefixes from refTailSegments.
  let treeRes = await githubFetchJson(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(activeBranch)}?recursive=1`,
    { env, fetchImpl },
  );

  if (treeRes.notFound && parsed.refTailSegments.length > 1) {
    for (let split = 2; split <= parsed.refTailSegments.length; split += 1) {
      const candidateBranch = parsed.refTailSegments.slice(0, split).join('/');
      const candidateSubpath = parsed.refTailSegments.slice(split).join('/');
      const attempt = await githubFetchJson(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(candidateBranch)}?recursive=1`,
        { env, fetchImpl },
      );
      if (!attempt.notFound) {
        treeRes = attempt;
        activeBranch = candidateBranch;
        activeSubpath = candidateSubpath;
        break;
      }
    }
  }

  if (treeRes.notFound) {
    throw new GitHubAnalysisError(
      `Branch "${activeBranch}" could not be found in "${owner}/${repo}".`,
      { statusCode: 404, code: 'BRANCH_NOT_FOUND' },
    );
  }

  const treeTruncated = Boolean(treeRes.data?.truncated);
  if (treeTruncated) {
    warnings.push('This is a very large repository; GitHub truncated the recursive file tree, so analysis reflects a prioritized subset.');
  }

  const allTreeItems = Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [];
  const allBlobs = allTreeItems.filter((item) => item && item.type === 'blob' && typeof item.path === 'string');

  const subpathPrefix = activeSubpath ? `${activeSubpath}/` : '';
  let scopedBlobs = allBlobs;
  if (activeSubpath) {
    scopedBlobs = allBlobs.filter((item) => item.path.startsWith(subpathPrefix));
    if (scopedBlobs.length === 0) {
      throw new GitHubAnalysisError(
        `Subdirectory "${activeSubpath}" was not found on branch "${activeBranch}" of "${owner}/${repo}".`,
        { statusCode: 404, code: 'SUBPATH_NOT_FOUND' },
      );
    }
  }

  const toRelativePath = (fullPath) => (subpathPrefix ? fullPath.slice(subpathPrefix.length) : fullPath);
  const allScopePaths = scopedBlobs.map((item) => toRelativePath(item.path));
  const candidateBlobs = scopedBlobs
    .map((item) => ({
      fullPath: item.path,
      relativePath: toRelativePath(item.path),
      size: Number(item.size || 0),
    }))
    .filter((item) => !isIgnoredPath(item.relativePath) && item.size <= MAX_BLOB_SIZE_BYTES);

  if (candidateBlobs.length === 0 && allScopePaths.length === 0) {
    throw new GitHubAnalysisError(
      'The target repository directory does not contain any analyzable source or documentation files.',
      { statusCode: 422, code: 'EMPTY_REPOSITORY' },
    );
  }

  // Score and select the most informative files within budget
  const rankedCandidates = [...candidateBlobs].sort((a, b) => {
    const scoreDiff = scoreFileForInspection(b.relativePath) - scoreFileForInspection(a.relativePath);
    if (scoreDiff !== 0) return scoreDiff;
    return a.relativePath.localeCompare(b.relativePath);
  });

  const selectedToFetch = rankedCandidates.slice(0, MAX_INSPECTED_FILES);

  // If analyzing a subdirectory without its own README, also include root README for context
  const hasScopedReadme = selectedToFetch.some((item) => getBaseName(item.relativePath).startsWith('readme'));
  if (activeSubpath && !hasScopedReadme) {
    const rootReadme = allBlobs.find((item) => /^readme(\.md|\.txt)?$/i.test(item.path));
    if (rootReadme && Number(rootReadme.size || 0) <= MAX_BLOB_SIZE_BYTES) {
      selectedToFetch.push({
        fullPath: rootReadme.path,
        relativePath: `../${rootReadme.path}`,
        size: Number(rootReadme.size || 0),
      });
    }
  }

  // Fetch languages metadata (skip if unauthenticated quota is nearly exhausted) + prioritized files in parallel
  const shouldFetchLanguages = treeRes.rateLimitRemaining === null || treeRes.rateLimitRemaining > 4;
  const languagesPromise = shouldFetchLanguages
    ? githubFetchJson(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`,
        { env, fetchImpl },
      ).catch(() => ({ notFound: true, data: {} }))
    : Promise.resolve({ notFound: true, data: {} });

  const isPrivateRepo = Boolean(repoData.private);
  const fetchedRaw = await fetchFilesWithConcurrency(
    selectedToFetch.map((file) => async () => {
      try {
        // For public repos, raw.githubusercontent.com avoids consuming the 60/hr REST API quota per file
        if (!isPrivateRepo) {
          const rawText = await fetchPublicRawFile(owner, repo, activeBranch, file.fullPath, { fetchImpl });
          if (typeof rawText === 'string') {
            return {
              fullPath: file.fullPath,
              relativePath: file.relativePath,
              size: file.size,
              rawContent: rawText,
            };
          }
        }

        const res = await githubFetchJson(
          `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodeGitHubPath(file.fullPath)}?ref=${encodeURIComponent(activeBranch)}`,
          { env, fetchImpl, raw: true },
        );
        if (res.notFound || typeof res.data !== 'string') return null;
        return {
          fullPath: file.fullPath,
          relativePath: file.relativePath,
          size: file.size,
          rawContent: res.data,
        };
      } catch (err) {
        if (err instanceof GitHubAnalysisError && err.code === 'GITHUB_RATE_LIMIT') {
          throw err;
        }
        return null;
      }
    }),
  );

  const languagesRes = await languagesPromise;
  const languages = languagesRes && !languagesRes.notFound && languagesRes.data ? languagesRes.data : {};

  // Apply total character budget
  const inspectedFiles = [];
  let totalChars = 0;
  for (const item of fetchedRaw) {
    if (!item) continue;
    const remainingBudget = MAX_TOTAL_CONTENT_CHARS - totalChars;
    if (remainingBudget < 500) break;

    const perFileLimit = Math.min(MAX_FILE_CHARS, remainingBudget);
    const { text, truncated } = sanitizeUntrustedText(item.rawContent, perFileLimit);
    totalChars += text.length;
    inspectedFiles.push({
      fullPath: item.fullPath,
      relativePath: item.relativePath,
      size: item.size,
      rawContent: item.rawContent,
      sanitizedContent: text,
      truncated,
    });
  }

  const hasReadme = inspectedFiles.some((f) => getBaseName(f.relativePath).startsWith('readme'));
  const hasManifest = allScopePaths.some((p) => MANIFEST_NAMES.has(getBaseName(p)));
  const subApplications = activeSubpath ? [] : detectSubApplications(allScopePaths);

  if (!hasReadme) {
    warnings.push('No README file was found in the target scope; project description relies on source code and screenshots.');
  }
  if (!hasManifest) {
    warnings.push('No package manifest (e.g. package.json, composer.json, requirements.txt) was found; technologies were detected from source files.');
  }
  if (subApplications.length >= 2) {
    warnings.push(
      `Multiple sub-application folders detected (${subApplications.slice(0, 4).join(', ')}). If you want to document a single app, paste its /tree/${activeBranch}/<subfolder> URL.`,
    );
  }
  if (allScopePaths.length > inspectedFiles.length) {
    warnings.push(
      `Inspected ${inspectedFiles.length} prioritized source/config files out of ${allScopePaths.length} total files in scope.`,
    );
  }

  const repoMetadata = {
    owner,
    repo,
    fullName: String(repoData.full_name || `${owner}/${repo}`),
    description: String(repoData.description || '').trim(),
    defaultBranch,
    analyzedBranch: activeBranch,
    subpath: activeSubpath,
    htmlUrl: String(repoData.html_url || parsed.repoUrl),
    targetUrl: parsed.canonicalUrl,
    homepage: String(repoData.homepage || '').trim(),
    primaryLanguage: String(repoData.language || '').trim(),
    topics: Array.isArray(repoData.topics) ? repoData.topics.map(String) : [],
    languages,
  };

  const detectedTechnologies = detectTechnologiesDeterministically({
    allScopePaths,
    inspectedFiles,
    repoMetadata,
  });

  const structure = summarizeDirectoryStructure(allScopePaths);

  return {
    metadata: repoMetadata,
    structure,
    allScopeFileCount: allScopePaths.length,
    candidateFileCount: candidateBlobs.length,
    treeTruncated,
    hasReadme,
    hasManifest,
    subApplications,
    warnings,
    detectedTechnologies,
    inspectedFiles: inspectedFiles.map((file) => ({
      path: file.relativePath,
      fullPath: file.fullPath,
      size: file.size,
      truncated: file.truncated,
      content: file.sanitizedContent,
    })),
  };
}
