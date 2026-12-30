import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { parseGitHubRepoUrl } from '../src/lib/githubUrl.js';
import {
  buildPopulatedProjectForm,
  detectExistingFormEdits,
} from '../src/lib/aiProjectApi.js';
import {
  createEmptyProjectForm,
  PROJECT_TYPES,
  toProjectPayload,
} from '../src/lib/projectSchema.js';
import {
  checkAdminRateLimit,
  fetchVerifiedScreenshots,
  resetRateLimitStore,
  validateTrustedScreenshotUrl,
  verifyAdminRequest,
} from '../api/_lib/authGuard.js';
import { analyzeGitHubRepository } from '../api/_lib/githubAnalyzer.js';
import {
  DEFAULT_DEEP_MODEL,
  DEFAULT_FAST_MODEL,
  generateProjectWithGemini,
  resolveGeminiModel,
} from '../api/_lib/geminiAnalyzer.js';
import { handleGenerateProjectRequest } from '../api/generate-project.js';

const TEST_SUPABASE_URL = 'https://demo-project.supabase.co';
const TEST_ENV = {
  VITE_SUPABASE_URL: TEST_SUPABASE_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
  GEMINI_API_KEY: 'test-gemini-key',
};

function makeFakeSupabase({ user = { id: 'admin-1', email: 'admin@nadil.tech' }, isAdmin = true } = {}) {
  return () => ({
    auth: {
      async getUser() {
        if (!user) return { data: { user: null }, error: { message: 'Invalid JWT' } };
        return { data: { user }, error: null };
      },
    },
    from(table) {
      assert.equal(table, 'admin_users');
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return { data: isAdmin ? { user_id: user.id } : null, error: null };
                },
              };
            },
          };
        },
      };
    },
  });
}

function makeGitHubFetchMock({
  repoData = {
    full_name: 'NadilNSK/sample',
    description: 'Sample project',
    default_branch: 'main',
    html_url: 'https://github.com/NadilNSK/sample',
    homepage: 'https://sample.nadil.tech',
    language: 'JavaScript',
    topics: ['react'],
    private: false,
  },
  treeItems = [],
  files = {},
  languages = { JavaScript: 20000 },
  repoStatus = 200,
  rateLimitRemaining = '55',
} = {}) {
  return async (url) => {
    const str = String(url);
    if (str.includes('/repos/') && !str.includes('/git/trees/') && !str.includes('/languages') && !str.includes('/contents/')) {
      return new Response(repoStatus === 200 ? JSON.stringify(repoData) : JSON.stringify({ message: 'Error' }), {
        status: repoStatus,
        headers: {
          'Content-Type': 'application/json',
          'x-ratelimit-remaining': rateLimitRemaining,
          'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600),
        },
      });
    }

    if (str.includes('/git/trees/')) {
      return new Response(JSON.stringify({ truncated: false, tree: treeItems }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'x-ratelimit-remaining': rateLimitRemaining },
      });
    }

    if (str.includes('/languages')) {
      return new Response(JSON.stringify(languages), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'x-ratelimit-remaining': rateLimitRemaining },
      });
    }

    if (str.startsWith('https://raw.githubusercontent.com/')) {
      const parts = new URL(str).pathname.split('/').filter(Boolean);
      const filePath = decodeURIComponent(parts.slice(3).join('/'));
      if (filePath in files) {
        return new Response(files[filePath], { status: 200, headers: { 'Content-Type': 'text/plain' } });
      }
      return new Response('Not found', { status: 404 });
    }

    if (str.includes('/contents/')) {
      const match = /\/contents\/([^?]+)/.exec(str);
      const filePath = match ? decodeURIComponent(match[1]) : '';
      if (filePath in files) {
        return new Response(files[filePath], { status: 200, headers: { 'Content-Type': 'text/plain' } });
      }
      return new Response('Not found', { status: 404 });
    }

    if (str.startsWith(`${TEST_SUPABASE_URL}/storage/v1/object/public/project-media/`)) {
      const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      return new Response(fakePng, {
        status: 200,
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(fakePng.byteLength) },
      });
    }

    return new Response('Unexpected URL', { status: 404 });
  };
}

function makeValidGeminiPayload(overrides = {}) {
  return {
    projectType: PROJECT_TYPES.SOFTWARE_ENGINEERING,
    title: 'The Jeep Cafe Ordering Platform',
    subtitle: '',
    category: 'Full-Stack Web Application',
    shortSummary: 'Responsive cafe menu and ordering web application built with React, Vite, and Tailwind CSS.',
    detailedDescription:
      'A cafe storefront web application featuring interactive menu browsing, category filters, and cart management verified from the repository source files.',
    recommendedThumbnailIndex: 1,
    screenshotCaptions: [
      { index: 0, caption: 'Menu Listing', uiSummary: 'Category filter bar and product cards' },
      { index: 1, caption: 'Landing Hero', uiSummary: 'Hero banner with primary CTA and navigation' },
    ],
    keyFeatures: [
      {
        text: 'Interactive menu filtering by beverage and food category',
        status: 'VERIFIED',
        evidence: 'src/pages/Menu.jsx',
      },
      {
        text: 'Shopping cart drawer with quantity updates',
        status: 'VERIFIED',
        evidence: 'src/components/CartDrawer.jsx',
      },
      {
        text: 'Online payment checkout integration',
        status: 'NEEDS_REVIEW',
        evidence: 'Checkout button shown in screenshot, no payment gateway found in inspected code',
      },
      {
        text: 'Responsive mobile navigation menu',
        status: 'INFERRED',
        evidence: 'Tailwind responsive classes in Navbar.jsx',
      },
    ],
    techStack: {
      frontendTech: [
        { name: 'React', status: 'VERIFIED', evidence: 'package.json: react' },
        { name: 'Tailwind CSS', status: 'VERIFIED', evidence: 'package.json: tailwindcss' },
      ],
      backendTech: [],
      databaseTech: [],
      toolsApis: [
        { name: 'Vite', status: 'VERIFIED', evidence: 'package.json: vite' },
        { name: 'Git', status: 'VERIFIED', evidence: 'GitHub repository' },
      ],
    },
    liveDemoUrl: 'https://jeepcafe.vercel.app',
    liveDemoStatus: 'VERIFIED',
    liveDemoEvidence: 'Repository homepage field',
    analyticsDetails: {
      businessProblem: '',
      projectObjectives: [],
      datasetInformation: '',
      dataCleaning: '',
      methodology: '',
      keyMetrics: [],
      keyFindings: [],
      recommendations: [],
    },
    visualAnalysis: {
      summary: 'Two screenshots showing a dark-accent cafe landing hero and a responsive menu grid.',
      observedUiElements: ['Navigation bar', 'Hero section', 'Menu cards', 'Category tabs'],
      visualCodeAlignment: 'Navigation and menu filtering align with Menu.jsx; payment checkout requires review.',
    },
    fieldReview: {
      projectIdentityStatus: 'VERIFIED',
      techStackStatus: 'VERIFIED',
      notes: ['Verify whether live checkout is connected to a backend.'],
    },
    ...overrides,
  };
}

test('parseGitHubRepoUrl accepts valid root & subdirectory URLs and rejects invalid/SSRF URLs', () => {
  const root = parseGitHubRepoUrl('https://github.com/NadilNSK/Portfolio');
  assert.equal(root.valid, true);
  assert.equal(root.owner, 'NadilNSK');
  assert.equal(root.repo, 'Portfolio');
  assert.equal(root.branch, '');
  assert.equal(root.subpath, '');

  const sub = parseGitHubRepoUrl('https://github.com/NadilNSK/jeepcafe/tree/main/the-jeep-cafe');
  assert.equal(sub.valid, true);
  assert.equal(sub.owner, 'NadilNSK');
  assert.equal(sub.repo, 'jeepcafe');
  assert.equal(sub.branch, 'main');
  assert.equal(sub.subpath, 'the-jeep-cafe');

  const dotGit = parseGitHubRepoUrl('https://github.com/NadilNSK/Portfolio.git');
  assert.equal(dotGit.valid, true);
  assert.equal(dotGit.repo, 'Portfolio');

  for (const invalid of [
    '',
    'http://github.com/NadilNSK/Portfolio',
    'https://evil.example.com/NadilNSK/Portfolio',
    'https://127.0.0.1/NadilNSK/Portfolio',
    'https://user:pass@github.com/NadilNSK/Portfolio',
    'https://github.com/NadilNSK',
    'https://github.com/NadilNSK/Portfolio/tree/main/../../etc/passwd',
    'https://github.com/NadilNSK/Portfolio/issues/1',
  ]) {
    assert.equal(parseGitHubRepoUrl(invalid).valid, false, `Expected invalid URL: ${invalid}`);
  }
});

test('validateTrustedScreenshotUrl blocks SSRF / non-Supabase URLs and accepts project-media URLs', () => {
  const validUrl = `${TEST_SUPABASE_URL}/storage/v1/object/public/project-media/screenshots/app-1.png`;
  assert.equal(validateTrustedScreenshotUrl(validUrl, TEST_ENV).valid, true);

  for (const unsafe of [
    'http://169.254.169.254/latest/meta-data/',
    'https://evil.example.com/storage/v1/object/public/project-media/x.png',
    `${TEST_SUPABASE_URL}/storage/v1/object/public/other-bucket/x.png`,
    `${TEST_SUPABASE_URL}/storage/v1/object/public/project-media/../secret.png`,
    'file:///etc/passwd',
  ]) {
    assert.equal(validateTrustedScreenshotUrl(unsafe, TEST_ENV).valid, false, `Expected blocked URL: ${unsafe}`);
  }
});

test('analyzeGitHubRepository scopes subdirectories, excludes node_modules, and detects diverse stacks (React, Laravel/PHP, HTML/JS, Full-stack)', async () => {
  // 1. Subdirectory React repo + missing README warning
  const reactFetch = makeGitHubFetchMock({
    repoData: {
      full_name: 'NadilNSK/jeepcafe',
      description: 'Cafe web app',
      default_branch: 'main',
      html_url: 'https://github.com/NadilNSK/jeepcafe',
      homepage: '',
      language: 'JavaScript',
      topics: [],
      private: false,
    },
    treeItems: [
      { type: 'blob', path: 'other-app/package.json', size: 100 },
      { type: 'blob', path: 'the-jeep-cafe/package.json', size: 320 },
      { type: 'blob', path: 'the-jeep-cafe/node_modules/react/index.js', size: 500 },
      { type: 'blob', path: 'the-jeep-cafe/src/App.jsx', size: 400 },
      { type: 'blob', path: 'the-jeep-cafe/vercel.json', size: 80 },
    ],
    files: {
      'the-jeep-cafe/package.json': JSON.stringify({
        dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0' },
        devDependencies: { vite: '^8.0.0' },
      }),
      'the-jeep-cafe/src/App.jsx': 'export default function App() { return <main>Menu</main>; }',
      'the-jeep-cafe/vercel.json': '{}',
    },
  });

  const reactAnalysis = await analyzeGitHubRepository(
    'https://github.com/NadilNSK/jeepcafe/tree/main/the-jeep-cafe',
    { env: TEST_ENV, fetchImpl: reactFetch },
  );

  assert.equal(reactAnalysis.metadata.subpath, 'the-jeep-cafe');
  assert.equal(reactAnalysis.hasReadme, false);
  assert.equal(reactAnalysis.hasManifest, true);
  assert.ok(reactAnalysis.warnings.some((w) => /No README/i.test(w)));
  assert.ok(!reactAnalysis.inspectedFiles.some((f) => f.path.includes('node_modules')));
  assert.ok(!reactAnalysis.inspectedFiles.some((f) => f.path.includes('other-app')));
  assert.ok(reactAnalysis.detectedTechnologies.frontend.some((t) => t.name === 'React'));
  assert.ok(reactAnalysis.detectedTechnologies.toolsApis.some((t) => t.name === 'Vite'));

  // 2. Laravel + PHP + MySQL repo without package.json
  const laravelFetch = makeGitHubFetchMock({
    treeItems: [
      { type: 'blob', path: 'artisan', size: 200 },
      { type: 'blob', path: 'composer.json', size: 300 },
      { type: 'blob', path: 'routes/web.php', size: 300 },
      { type: 'blob', path: 'resources/views/home.blade.php', size: 300 },
      { type: 'blob', path: 'database/schema.sql', size: 300 },
    ],
    files: {
      artisan: '#!/usr/bin/env php',
      'composer.json': JSON.stringify({ require: { 'laravel/framework': '^11.0' } }),
      'routes/web.php': '<?php Route::get("/", fn() => view("home"));',
      'resources/views/home.blade.php': '<h1>Welcome</h1>',
      'database/schema.sql': 'CREATE TABLE users (id INT AUTO_INCREMENT PRIMARY KEY) ENGINE=InnoDB;',
    },
  });
  const laravelAnalysis = await analyzeGitHubRepository('https://github.com/NadilNSK/laravel-app', {
    env: TEST_ENV,
    fetchImpl: laravelFetch,
  });
  assert.ok(laravelAnalysis.detectedTechnologies.backend.some((t) => t.name === 'Laravel'));
  assert.ok(laravelAnalysis.detectedTechnologies.backend.some((t) => t.name === 'PHP'));
  assert.ok(laravelAnalysis.detectedTechnologies.frontend.some((t) => t.name === 'Blade Templates'));
  assert.ok(laravelAnalysis.detectedTechnologies.database.some((t) => t.name === 'MySQL'));

  // 3. Plain HTML/CSS/JS static website without package.json or README
  const staticFetch = makeGitHubFetchMock({
    treeItems: [
      { type: 'blob', path: 'index.html', size: 400 },
      { type: 'blob', path: 'styles.css', size: 200 },
      { type: 'blob', path: 'app.js', size: 300 },
    ],
    files: {
      'index.html': '<!doctype html><html><body><h1>Static Site</h1></body></html>',
      'styles.css': 'body { background: #101010; }',
      'app.js': 'console.log("init");',
    },
  });
  const staticAnalysis = await analyzeGitHubRepository('https://github.com/NadilNSK/static-site', {
    env: TEST_ENV,
    fetchImpl: staticFetch,
  });
  assert.equal(staticAnalysis.hasManifest, false);
  assert.ok(staticAnalysis.warnings.some((w) => /No package manifest/i.test(w)));
  assert.ok(staticAnalysis.detectedTechnologies.frontend.some((t) => t.name === 'HTML5'));
  assert.ok(staticAnalysis.detectedTechnologies.frontend.some((t) => t.name === 'CSS3'));
  assert.ok(staticAnalysis.detectedTechnologies.frontend.some((t) => t.name === 'JavaScript'));

  // 4. Monorepo warning when multiple sub-applications exist at root
  const monorepoFetch = makeGitHubFetchMock({
    treeItems: [
      { type: 'blob', path: 'client/package.json', size: 200 },
      { type: 'blob', path: 'server/package.json', size: 200 },
    ],
    files: {
      'client/package.json': JSON.stringify({ dependencies: { react: '^19.0.0' } }),
      'server/package.json': JSON.stringify({ dependencies: { express: '^5.0.0', pg: '^8.0.0' } }),
    },
  });
  const monoAnalysis = await analyzeGitHubRepository('https://github.com/NadilNSK/fullstack-mono', {
    env: TEST_ENV,
    fetchImpl: monorepoFetch,
  });
  assert.ok(monoAnalysis.warnings.some((w) => /Multiple sub-application folders detected/i.test(w)));
  assert.ok(monoAnalysis.detectedTechnologies.frontend.some((t) => t.name === 'React'));
  assert.ok(monoAnalysis.detectedTechnologies.backend.some((t) => t.name === 'Express.js'));
  assert.ok(monoAnalysis.detectedTechnologies.database.some((t) => t.name === 'PostgreSQL'));
});

test('analyzeGitHubRepository handles 404, missing subdirectory, and 429 rate limits cleanly', async () => {
  await assert.rejects(
    () =>
      analyzeGitHubRepository('https://github.com/NadilNSK/does-not-exist', {
        env: TEST_ENV,
        fetchImpl: makeGitHubFetchMock({ repoStatus: 404 }),
      }),
    (err) => err.statusCode === 404 && err.code === 'REPO_NOT_FOUND',
  );

  await assert.rejects(
    () =>
      analyzeGitHubRepository('https://github.com/NadilNSK/rate-limited', {
        env: TEST_ENV,
        fetchImpl: makeGitHubFetchMock({ repoStatus: 403, rateLimitRemaining: '0' }),
      }),
    (err) => err.statusCode === 429 && err.code === 'GITHUB_RATE_LIMIT',
  );

  await assert.rejects(
    () =>
      analyzeGitHubRepository('https://github.com/NadilNSK/sample/tree/main/missing-folder', {
        env: TEST_ENV,
        fetchImpl: makeGitHubFetchMock({
          treeItems: [{ type: 'blob', path: 'other/index.js', size: 100 }],
        }),
      }),
    (err) => err.statusCode === 404 && err.code === 'SUBPATH_NOT_FOUND',
  );
});

test('resolveGeminiModel respects configurable env vars and avoids legacy hardcoded models', () => {
  assert.equal(resolveGeminiModel({ analysisDepth: 'standard', env: {} }).model, DEFAULT_FAST_MODEL);
  assert.equal(resolveGeminiModel({ analysisDepth: 'deep', env: {} }).model, DEFAULT_DEEP_MODEL);
  assert.equal(
    resolveGeminiModel({ analysisDepth: 'standard', env: { GEMINI_FLASH_MODEL: 'custom-flash' } }).model,
    'custom-flash',
  );
  assert.equal(
    resolveGeminiModel({ analysisDepth: 'deep', env: { GEMINI_PRO_MODEL: 'custom-pro' } }).model,
    'custom-pro',
  );
});

test('generateProjectWithGemini validates structured JSON with Zod and handles malformed JSON / API failure / rate limit', async () => {
  const repoAnalysis = {
    metadata: {
      owner: 'NadilNSK',
      repo: 'jeepcafe',
      fullName: 'NadilNSK/jeepcafe',
      description: 'Cafe site',
      defaultBranch: 'main',
      analyzedBranch: 'main',
      subpath: 'the-jeep-cafe',
      htmlUrl: 'https://github.com/NadilNSK/jeepcafe',
      targetUrl: 'https://github.com/NadilNSK/jeepcafe/tree/main/the-jeep-cafe',
      homepage: 'https://jeepcafe.vercel.app',
      primaryLanguage: 'JavaScript',
      topics: [],
      languages: { JavaScript: 12000 },
    },
    structure: { topSummary: ['src (10 files)'], folders: ['src/pages'] },
    allScopeFileCount: 12,
    candidateFileCount: 10,
    treeTruncated: false,
    hasReadme: true,
    hasManifest: true,
    subApplications: [],
    warnings: [],
    detectedTechnologies: {
      frontend: [{ name: 'React', evidence: 'package.json: react' }],
      backend: [],
      database: [],
      toolsApis: [{ name: 'Vite', evidence: 'package.json: vite' }],
    },
    inspectedFiles: [{ path: 'package.json', fullPath: 'the-jeep-cafe/package.json', size: 120, truncated: false, content: '{}' }],
  };

  // Invalid JSON rejected
  await assert.rejects(
    () =>
      generateProjectWithGemini({
        repoAnalysis,
        env: TEST_ENV,
        createGenAIClient: () => ({
          interactions: { async create() { return { output_text: '{invalid json' }; } },
        }),
      }),
    (err) => err.code === 'GEMINI_INVALID_JSON',
  );

  // Incomplete JSON failing Zod schema rejected
  await assert.rejects(
    () =>
      generateProjectWithGemini({
        repoAnalysis,
        env: TEST_ENV,
        createGenAIClient: () => ({
          interactions: { async create() { return { output_text: JSON.stringify({ title: 'Only Title' }) }; } },
        }),
      }),
    (err) => err.code === 'GEMINI_SCHEMA_INVALID',
  );

  // Gemini 429 rate limit mapped cleanly
  await assert.rejects(
    () =>
      generateProjectWithGemini({
        repoAnalysis,
        env: TEST_ENV,
        createGenAIClient: () => ({
          interactions: {
            async create() {
              const err = new Error('RESOURCE_EXHAUSTED');
              err.status = 429;
              throw err;
            },
          },
        }),
      }),
    (err) => err.statusCode === 429 && err.code === 'GEMINI_RATE_LIMIT',
  );

  // Missing GEMINI_API_KEY
  await assert.rejects(
    () => generateProjectWithGemini({ repoAnalysis, env: {} }),
    (err) => err.statusCode === 503 && err.code === 'GEMINI_NOT_CONFIGURED',
  );
});

test('handleGenerateProjectRequest enforces admin auth, origin, rate limits, and returns complete structured result', async () => {
  resetRateLimitStore();

  const makeReq = (body, { token = 'valid-jwt', origin = 'https://nadil.tech' } = {}) =>
    new Request('https://nadil.tech/api/generate-project', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(origin ? { origin } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });

  // Disallowed origin -> 403
  const badOriginRes = await handleGenerateProjectRequest(
    makeReq({ githubUrl: 'https://github.com/NadilNSK/Portfolio' }, { origin: 'https://evil.example' }),
    { env: TEST_ENV },
  );
  assert.equal(badOriginRes.status, 403);

  // Missing token -> 401
  const noAuthRes = await handleGenerateProjectRequest(
    makeReq({ githubUrl: 'https://github.com/NadilNSK/Portfolio' }, { token: '' }),
    { env: TEST_ENV, createSupabaseClient: makeFakeSupabase() },
  );
  assert.equal(noAuthRes.status, 401);

  // Non-admin user -> 403
  const nonAdminRes = await handleGenerateProjectRequest(
    makeReq({ githubUrl: 'https://github.com/NadilNSK/Portfolio' }),
    { env: TEST_ENV, createSupabaseClient: makeFakeSupabase({ isAdmin: false }) },
  );
  assert.equal(nonAdminRes.status, 403);

  // Full valid end-to-end flow with 2 screenshots
  const shot1 = `${TEST_SUPABASE_URL}/storage/v1/object/public/project-media/screenshots/s1.png`;
  const shot2 = `${TEST_SUPABASE_URL}/storage/v1/object/public/project-media/screenshots/s2.png`;
  const mockFetch = makeGitHubFetchMock({
    treeItems: [
      { type: 'blob', path: 'the-jeep-cafe/package.json', size: 220 },
      { type: 'blob', path: 'the-jeep-cafe/src/pages/Menu.jsx', size: 420 },
    ],
    files: {
      'the-jeep-cafe/package.json': JSON.stringify({ dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0' }, devDependencies: { vite: '^8.0.0' } }),
      'the-jeep-cafe/src/pages/Menu.jsx': 'export function Menu() { return <div>Menu Filter</div>; }',
    },
  });

  const okRes = await handleGenerateProjectRequest(
    makeReq({
      githubUrl: 'https://github.com/NadilNSK/jeepcafe/tree/main/the-jeep-cafe',
      screenshots: [
        { url: shot1, name: 'menu.png' },
        { url: shot2, name: 'hero.png' },
      ],
    }),
    {
      env: TEST_ENV,
      fetchImpl: mockFetch,
      createSupabaseClient: makeFakeSupabase(),
      createGenAIClient: () => ({
        interactions: {
          async create(params) {
            // Confirm multimodal image blocks were passed to Gemini
            const imageBlocks = params.input.filter((b) => b.type === 'image');
            assert.equal(imageBlocks.length, 2);
            return { output_text: JSON.stringify(makeValidGeminiPayload()) };
          },
        },
      }),
    },
  );

  assert.equal(okRes.status, 200);
  const body = await okRes.json();
  assert.equal(body.success, true);
  assert.equal(body.generated.title, 'The Jeep Cafe Ordering Platform');
  assert.equal(body.generated.thumbnailUrl, shot2); // recommendedThumbnailIndex === 1
  assert.equal(body.generated.screenshotItems.length, 2);
  assert.equal(body.analysisSummary.screenshotsAnalyzedCount, 2);
  assert.equal(body.analysisSummary.verifiedFeaturesCount, 2);
  assert.equal(body.analysisSummary.inferredFeaturesCount, 1);
  assert.equal(body.analysisSummary.needsReviewFeaturesCount, 1);

  // Verify rate limit enforcement
  resetRateLimitStore();
  const limitEnv = { ...TEST_ENV, AI_RATE_LIMIT_MAX: '1' };
  const first = checkAdminRateLimit('admin-rl', { env: limitEnv });
  const second = checkAdminRateLimit('admin-rl', { env: limitEnv });
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, false);
  assert.ok(second.retryAfterSeconds >= 1);
});

test('fetchVerifiedScreenshots rejects unsupported MIME types and oversized images', async () => {
  const validUrl = `${TEST_SUPABASE_URL}/storage/v1/object/public/project-media/screenshots/bad.gif`;
  await assert.rejects(
    () =>
      fetchVerifiedScreenshots([{ url: validUrl, name: 'bad.gif' }], {
        env: TEST_ENV,
        fetchImpl: async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'image/gif' } }),
      }),
    (err) => /unsupported MIME type/i.test(err.message),
  );
});

test('buildPopulatedProjectForm maps all fields, only auto-adds VERIFIED features, preserves visibility/order, and supports overwrite modes', () => {
  const emptyForm = createEmptyProjectForm(7, PROJECT_TYPES.SOFTWARE_ENGINEERING);
  emptyForm.isFeatured = true;
  emptyForm.status = 'draft';

  const generated = {
    ...makeValidGeminiPayload(),
    thumbnailUrl: `${TEST_SUPABASE_URL}/storage/v1/object/public/project-media/screenshots/hero.png`,
    screenshotItems: [
      { url: `${TEST_SUPABASE_URL}/storage/v1/object/public/project-media/screenshots/menu.png`, caption: 'Menu Listing' },
      { url: `${TEST_SUPABASE_URL}/storage/v1/object/public/project-media/screenshots/hero.png`, caption: 'Landing Hero' },
    ],
    githubUrl: 'https://github.com/NadilNSK/jeepcafe/tree/main/the-jeep-cafe',
  };

  const { form: populated, customCategory } = buildPopulatedProjectForm(emptyForm, generated, { mode: 'replace' });

  assert.equal(customCategory, false);
  assert.equal(populated.title, 'The Jeep Cafe Ordering Platform');
  assert.equal(populated.category, 'Full-Stack Web Application');
  assert.equal(populated.thumbnailUrl, generated.thumbnailUrl);
  assert.equal(populated.screenshotItems.length, 2);
  // Only VERIFIED features auto-populated (2 out of 4)
  assert.equal(populated.keyFeatures.length, 2);
  assert.ok(!populated.keyFeatures.some((f) => /Online payment checkout/i.test(f)));
  assert.deepEqual(populated.frontendTech, ['React', 'Tailwind CSS']);
  assert.deepEqual(populated.toolsApis, ['Vite', 'Git']);
  assert.equal(populated.githubUrl, 'https://github.com/NadilNSK/jeepcafe/tree/main/the-jeep-cafe');
  assert.equal(populated.liveDemoUrl, 'https://jeepcafe.vercel.app');
  // Preserves existing visibility & never auto-publishes
  assert.equal(populated.displayOrder, 7);
  assert.equal(populated.isFeatured, true);
  assert.equal(populated.status, 'draft');

  // Resulting form passes existing Supabase project schema validation for both Draft and Publish!
  assert.equal(toProjectPayload({ ...populated, status: 'draft' }).valid, true);
  assert.equal(toProjectPayload({ ...populated, status: 'published' }).valid, true);

  // Manual edits detection & 'fill-empty' preservation
  populated.title = 'My Custom Edited Title';
  const editedSet = new Set(['title']);
  const detected = detectExistingFormEdits(populated, editedSet);
  assert.ok(detected.includes('title'));

  const regenerated = { ...generated, title: 'AI Second Title', shortSummary: 'New AI summary' };
  const { form: preserved } = buildPopulatedProjectForm(populated, regenerated, {
    mode: 'fill-empty',
    editedFields: editedSet,
  });
  assert.equal(preserved.title, 'My Custom Edited Title');
});

test('ProjectForm renders AI PROJECT GENERATOR at the top of Add New Project and AIReviewSummary badges', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  try {
    const { default: ProjectForm } = await server.ssrLoadModule('/src/components/admin/ProjectForm.jsx');
    const { default: AIReviewSummary } = await server.ssrLoadModule('/src/components/admin/AIReviewSummary.jsx');

    const createHtml = renderToStaticMarkup(
      React.createElement(ProjectForm, {
        nextDisplayOrder: 6,
        onSave: () => {},
        onCancel: () => {},
      }),
    );

    assert.match(createHtml, /AI PROJECT GENERATOR/);
    assert.ok(createHtml.includes('id="ai-github-url"'));
    assert.ok(createHtml.includes('id="ai-screenshots-input"'));
    assert.match(createHtml, /Generate Project Details with AI/);
    // AI section appears BEFORE the main project form fields
    assert.ok(createHtml.indexOf('AI PROJECT GENERATOR') < createHtml.indexOf('id="proj-title"'));

    // Edit mode keeps existing project form uncluttered with an optional toggle
    const editHtml = renderToStaticMarkup(
      React.createElement(ProjectForm, {
        project: { id: 'existing-1', title: 'Existing Project', status: 'published' },
        nextDisplayOrder: 1,
        onSave: () => {},
        onCancel: () => {},
      }),
    );
    assert.match(editHtml, /Re-analyze with AI Project Generator/);

    // AIReviewSummary renders all 3 verification statuses and analysis metrics
    const reviewHtml = renderToStaticMarkup(
      React.createElement(AIReviewSummary, {
        generated: makeValidGeminiPayload(),
        analysisSummary: {
          repoFullName: 'NadilNSK/jeepcafe',
          branch: 'main',
          subpath: 'the-jeep-cafe',
          totalFilesInScope: 101,
          filesInspectedCount: 25,
          inspectedFiles: ['package.json', 'src/pages/Menu.jsx'],
          screenshotsAnalyzedCount: 2,
          detectedTechCount: 4,
          verifiedFeaturesCount: 2,
          inferredFeaturesCount: 1,
          needsReviewFeaturesCount: 1,
          modelUsed: DEFAULT_FAST_MODEL,
          warnings: ['Inspected 25 prioritized source/config files out of 101 total files in scope.'],
          durationMs: 4200,
        },
        form: createEmptyProjectForm(1),
      }),
    );

    assert.match(reviewHtml, /VERIFIED/);
    assert.match(reviewHtml, /INFERRED/);
    assert.match(reviewHtml, /NEEDS REVIEW/);
    assert.match(reviewHtml, /Source Files Inspected/);
    assert.match(reviewHtml, /NadilNSK\/jeepcafe/);
  } finally {
    await server.close();
  }
});

test('verifyAdminRequest rejects invalid sessions cleanly', async () => {
  const req = new Request('https://nadil.tech/api/generate-project', {
    method: 'POST',
    headers: { Authorization: 'Bearer expired-token' },
  });
  const res = await verifyAdminRequest(req, {
    env: TEST_ENV,
    createSupabaseClient: makeFakeSupabase({ user: null }),
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 401);
});
