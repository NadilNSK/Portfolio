import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  computeDashboardStats,
  filterPublishedProjects,
  getAllProjectTechnologies,
  getGroupedTechnologies,
  getProjectMediaEntries,
  getProjectMediaGallery,
  isAllowedPublicEmbedUrl,
  MAX_IMAGE_SIZE_BYTES,
  normalizeEmbedUrl,
  normalizeProjectRecord,
  normalizeSafeUrl,
  PROJECT_TYPES,
  slugifyTitle,
  toProjectPayload,
  validateImageFile,
} from '../src/lib/projectSchema.js';
import {
  createProject,
  deleteProject,
  extractStoragePathFromPublicUrl,
  fetchPublishedProjectCounts,
  fetchPublishedProjects,
  fetchPublishedProjectsByType,
  patchProject,
  swapProjectDisplayOrder,
  updateProject,
  uploadProjectImage,
} from '../src/lib/projectsApi.js';
import { signInAdmin, signOutAdmin, verifyAdminSession } from '../src/lib/adminAuth.js';
import { isUnsafeSecretKey } from '../src/lib/supabase.js';
import { initialProjectsData } from '../src/data/initialProjects.js';

function createMockSupabase({ rows = [], user = null, isAdmin = false, duplicateFirstInsert = false } = {}) {
  const state = {
    rows: [...rows],
    user,
    isAdmin,
    signedOut: false,
    uploadedPaths: [],
    lastFilter: null,
    insertCount: 0,
  };

  const client = {
    state,
    auth: {
      async getSession() {
        return { data: { session: state.user ? { user: state.user } : null }, error: null };
      },
      async signInWithPassword({ email, password }) {
        if (password !== 'secret-pass') {
          return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
        }
        state.user = { id: 'uid-1', email };
        return { data: { user: state.user, session: { user: state.user } }, error: null };
      },
      async signOut() {
        state.user = null;
        state.signedOut = true;
        return { error: null };
      },
    },
    async rpc(name) {
      if (name === 'is_admin') {
        return { data: state.isAdmin, error: null };
      }
      return { data: null, error: { message: 'Unknown RPC' } };
    },
    from(table) {
      if (table === 'admin_users') {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return {
                      data: state.isAdmin && state.user ? { user_id: state.user.id } : null,
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      }
      assert.equal(table, 'projects');
      const query = {
        filters: [],
        orders: [],
        select() {
          return query;
        },
        eq(col, val) {
          query.filters.push([col, val]);
          state.lastFilter = [col, val];
          return query;
        },
        order(col, opts = {}) {
          query.orders.push([col, opts.ascending !== false]);
          return query;
        },
        async then(resolve) {
          let result = [...state.rows];
          for (const [col, val] of query.filters) {
            result = result.filter((row) => row[col] === val);
          }
          result.sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
          resolve({ data: result, error: null });
        },
        insert(items) {
          return {
            select() {
              return {
                async single() {
                  state.insertCount += 1;
                  if (duplicateFirstInsert && state.insertCount === 1) {
                    return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
                  }
                  const created = {
                    id: `proj-${state.rows.length + 1}`,
                    created_at: '2026-12-16T00:00:00Z',
                    updated_at: '2026-12-16T00:00:00Z',
                    ...items[0],
                  };
                  state.rows.push(created);
                  return { data: created, error: null };
                },
              };
            },
          };
        },
        update(patch) {
          return {
            eq(col, val) {
              return {
                select() {
                  return {
                    async single() {
                      const idx = state.rows.findIndex((row) => row[col] === val);
                      if (idx === -1) return { data: null, error: { message: 'Not found' } };
                      state.rows[idx] = { ...state.rows[idx], ...patch };
                      return { data: state.rows[idx], error: null };
                    },
                  };
                },
              };
            },
          };
        },
        delete() {
          return {
            async eq(col, val) {
              state.rows = state.rows.filter((row) => row[col] !== val);
              return { error: null };
            },
          };
        },
      };
      return query;
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, 'project-media');
        return {
          async upload(filePath) {
            state.uploadedPaths.push(filePath);
            return { data: { path: filePath }, error: null };
          },
          getPublicUrl(filePath) {
            return { data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/project-media/${filePath}` } };
          },
          async remove(paths) {
            state.uploadedPaths = state.uploadedPaths.filter((p) => !paths.includes(p));
            return { error: null };
          },
        };
      },
    },
  };

  return client;
}

test('URL validation rejects unsafe schemes and accepts safe external/local media paths', () => {
  assert.equal(normalizeSafeUrl('javascript:alert(1)').valid, false);
  assert.equal(normalizeSafeUrl('data:text/html,<script>').valid, false);
  assert.equal(normalizeSafeUrl('//evil.example/a.png', { allowRelative: true }).valid, false);
  assert.equal(normalizeSafeUrl('https://github.com/NadilNSK/Portfolio').valid, true);
  assert.equal(normalizeSafeUrl('/project1.png', { allowRelative: true }).valid, true);
  assert.equal(normalizeSafeUrl('').valid, true);
});

test('image validation enforces MIME type, extension, non-empty size, and 5MB limit', () => {
  assert.equal(validateImageFile({ name: 'shot.png', type: 'image/png', size: 120000 }).valid, true);
  assert.equal(validateImageFile({ name: 'shot.webp', type: 'image/webp', size: 250000 }).valid, true);
  assert.equal(validateImageFile({ name: 'payload.svg', type: 'image/svg+xml', size: 1024 }).valid, false);
  assert.equal(validateImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 1024 }).valid, false);
  assert.equal(validateImageFile({ name: 'empty.png', type: 'image/png', size: 0 }).valid, false);
  assert.equal(validateImageFile({ name: 'huge.png', type: 'image/png', size: MAX_IMAGE_SIZE_BYTES + 1 }).valid, false);
});

test('toProjectPayload validates fields and normalizes lists cleanly', () => {
  const bad = toProjectPayload({ title: '', category: '', shortSummary: '', githubUrl: 'javascript:bad' });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.title);
  assert.ok(bad.errors.category);
  assert.ok(bad.errors.shortSummary);
  assert.ok(bad.errors.githubUrl);

  const ok = toProjectPayload({
    title: 'Portfolio Website',
    category: 'Web Portfolio',
    shortSummary: 'Interactive portfolio built with React and Vite.',
    detailedDescription: 'Detailed overview of the portfolio.',
    thumbnailUrl: '/project1.png',
    screenshots: ['/project1.png', 'https://example.com/shot2.webp'],
    keyFeatures: ['3D WebGL Portrait', ' 3D WebGL Portrait ', 'Radial Skills Network'],
    frontendTech: ['React', 'Vite', 'react'],
    backendTech: [],
    databaseTech: ['PostgreSQL'],
    toolsApis: ['Supabase'],
    githubUrl: 'https://github.com/NadilNSK/Portfolio',
    liveDemoUrl: 'https://portfolio-nadil3.vercel.app',
    isFeatured: true,
    status: 'published',
    displayOrder: 1,
  });

  assert.equal(ok.valid, true);
  assert.equal(ok.payload.slug, slugifyTitle('Portfolio Website'));
  assert.deepEqual(ok.payload.key_features, ['3D WebGL Portrait', 'Radial Skills Network']);
  assert.deepEqual(ok.payload.frontend_tech, ['React', 'Vite']);
  assert.equal(ok.payload.live_demo_url, 'https://portfolio-nadil3.vercel.app/');
  assert.equal(ok.payload.status, 'published');
});

test('fetchPublishedProjects filters out drafts and preserves display order', async () => {
  const client = createMockSupabase({
    rows: [
      { id: '2', slug: 'second', title: 'Second', category: 'Web', short_summary: 'S2', status: 'published', display_order: 2 },
      { id: '3', slug: 'secret', title: 'Secret Draft', category: 'Web', short_summary: 'Draft', status: 'draft', display_order: 0 },
      { id: '1', slug: 'first', title: 'First', category: 'Web', short_summary: 'S1', status: 'published', display_order: 1 },
    ],
  });

  const published = await fetchPublishedProjects(client);
  assert.deepEqual(client.state.lastFilter, ['status', 'published']);
  assert.deepEqual(published.map((p) => p.slug), ['first', 'second']);
  assert.equal(published.some((p) => p.status === 'draft'), false);

  const stats = computeDashboardStats(client.state.rows.map(normalizeProjectRecord));
  assert.deepEqual(stats, {
    total: 3,
    published: 2,
    drafts: 1,
    featured: 0,
    softwareEngineering: 3,
    dataAnalytics: 0,
  });
});

test('Data Analytics schema validation, embed guard, and category filtering work via unified backend', async () => {
  // Public embed URL security validation
  assert.equal(normalizeEmbedUrl('https://app.powerbi.com/view?r=abc123').valid, true);
  assert.equal(isAllowedPublicEmbedUrl('https://app.powerbi.com/view?r=abc123'), true);
  assert.equal(normalizeEmbedUrl('http://app.powerbi.com/view?r=abc123').valid, false);
  assert.equal(normalizeEmbedUrl('https://evil.example/embed').valid, false);
  assert.equal(normalizeEmbedUrl('javascript:alert(1)').valid, false);

  // Enabling embed without URL must fail validation
  const invalidEmbed = toProjectPayload({
    projectType: PROJECT_TYPES.DATA_ANALYTICS,
    title: 'Sales BI Dashboard',
    category: 'Power BI Dashboard',
    shortSummary: 'Executive sales analysis.',
    enableDashboardEmbed: true,
    dashboardEmbedUrl: '',
  });
  assert.equal(invalidEmbed.valid, false);
  assert.ok(invalidEmbed.errors.dashboardEmbedUrl);

  // Valid Data Analytics project payload with KPIs, findings, captioned screenshots
  const validAnalytics = toProjectPayload({
    projectType: PROJECT_TYPES.DATA_ANALYTICS,
    title: 'Retail Revenue Analytics',
    subtitle: 'Power BI Executive Dashboard',
    category: 'Power BI Dashboard',
    shortSummary: 'Multi-region sales and profit margin analysis in Power BI.',
    detailedDescription: 'End-to-end star-schema Power BI model tracking regional margins.',
    thumbnailUrl: 'https://example.supabase.co/storage/v1/object/public/project-media/analytics-thumbnails/exec.png',
    screenshotItems: [
      { url: 'https://example.supabase.co/storage/v1/object/public/project-media/analytics-thumbnails/exec.png', caption: 'Executive Overview' },
      { url: 'https://example.supabase.co/storage/v1/object/public/project-media/analytics-dashboards/sales.png', caption: 'Sales Performance' },
    ],
    businessProblem: 'Regional managers lacked visibility into SKU-level margin erosion.',
    projectObjectives: ['Identify top revenue segments', 'Quantify discount impact on margin'],
    datasetInformation: '450k retail transactions across 4 regions (2022-2025).',
    dataCleaning: 'Normalized dates, removed duplicate order lines in Power Query.',
    methodology: 'Star schema with DAX time-intelligence measures.',
    keyMetrics: [
      { name: 'Gross Margin', value: '34.2%', description: 'Up 2.1% YoY' },
      { name: 'Orders Analyzed', value: '450K', description: '' },
    ],
    keyFindings: [
      { title: 'Discount Erosion', description: 'Discounts above 20% drove negative contribution margin.' },
    ],
    recommendations: ['Cap ad-hoc category discounts at 15%'],
    toolsApis: ['Power BI', 'DAX', 'Power Query', 'SQL'],
    databaseTech: ['PostgreSQL'],
    githubUrl: 'https://github.com/NadilNSK/retail-bi',
    dashboardUrl: 'https://app.powerbi.com/view?r=public-demo',
    dashboardEmbedUrl: 'https://app.powerbi.com/view?r=public-demo',
    enableDashboardEmbed: false,
    caseStudyUrl: 'https://nadil.tech/case-study',
    status: 'published',
    displayOrder: 1,
  });

  assert.equal(validAnalytics.valid, true);
  assert.equal(validAnalytics.payload.project_type, 'data_analytics');
  assert.equal(validAnalytics.payload.enable_dashboard_embed, false);
  assert.equal(validAnalytics.payload.key_metrics.length, 2);
  assert.equal(validAnalytics.payload.key_findings.length, 1);
  assert.deepEqual(validAnalytics.payload.screenshots[0], {
    url: 'https://example.supabase.co/storage/v1/object/public/project-media/analytics-thumbnails/exec.png',
    caption: 'Executive Overview',
  });

  // Unified client handles both categories, counts, and draft hiding
  const client = createMockSupabase({
    rows: [
      { id: 'se-1', slug: 'se-app', project_type: 'software_engineering', title: 'SE App', category: 'Web', short_summary: 'SE', status: 'published', display_order: 1 },
      { id: 'da-1', slug: 'da-pub', project_type: 'data_analytics', ...validAnalytics.payload },
      { id: 'da-2', slug: 'da-draft', project_type: 'data_analytics', title: 'Draft BI', category: 'Power BI Dashboard', short_summary: 'Hidden', status: 'draft', display_order: 2 },
    ],
  });

  const seOnly = await fetchPublishedProjectsByType(PROJECT_TYPES.SOFTWARE_ENGINEERING, client);
  const daOnly = await fetchPublishedProjectsByType(PROJECT_TYPES.DATA_ANALYTICS, client);
  const counts = await fetchPublishedProjectCounts(client);

  assert.deepEqual(seOnly.map((p) => p.slug), ['se-app']);
  assert.deepEqual(daOnly.map((p) => p.slug), ['retail-revenue-analytics']);
  assert.equal(daOnly[0].enableDashboardEmbed, false);
  assert.equal(getProjectMediaEntries(daOnly[0]).length, 2);
  assert.equal(getProjectMediaEntries(daOnly[0])[1].caption, 'Sales Performance');
  assert.deepEqual(counts, { software_engineering: 1, data_analytics: 1, total: 2 });

  // Non-destructive migration check
  const migSql = await fs.readFile(
    path.resolve('supabase/migrations/20261225150500_add_data_analytics_projects.sql'),
    'utf8'
  );
  assert.match(migSql, /add column if not exists project_type/i);
  assert.match(migSql, /default 'software_engineering'/i);
  assert.match(migSql, /add column if not exists key_metrics/i);
  assert.match(migSql, /add column if not exists key_findings/i);
  assert.match(migSql, /idx_projects_type_status_order/i);
  assert.doesNotMatch(migSql, /\bdrop\s+table\b|\btruncate\b/i);
});

test('CRUD, reorder, and image upload operations work through projectsApi', async () => {
  const client = createMockSupabase({ duplicateFirstInsert: true });

  const created = await createProject({
    title: 'TraffiX',
    category: 'Smart Systems & AI Prototype',
    shortSummary: 'Next.js portal UI.',
    frontendTech: ['Next.js', 'TypeScript'],
    status: 'draft',
    displayOrder: 4,
  }, client);

  assert.match(created.slug, /^traffix-/);
  assert.equal(created.status, 'draft');

  const published = await patchProject(created.id, { status: 'published', is_featured: true }, client);
  assert.equal(published.status, 'published');
  assert.equal(published.isFeatured, true);

  const updated = await updateProject(created.id, {
    ...published,
    shortSummary: 'Updated summary.',
    liveDemoUrl: '',
  }, client);
  assert.equal(updated.shortSummary, 'Updated summary.');

  const second = await createProject({
    title: 'Viduneth',
    category: 'EdTech Platform',
    shortSummary: 'Student portal UI.',
    status: 'published',
    displayOrder: 5,
  }, client);

  const [swappedA, swappedB] = await swapProjectDisplayOrder(updated, second, client);
  assert.equal(swappedA.displayOrder, 5);
  assert.equal(swappedB.displayOrder, 4);

  const uploaded = await uploadProjectImage({ name: 'preview.png', type: 'image/png', size: 4096 }, 'thumbnails', client);
  assert.match(uploaded.publicUrl, /project-media\/thumbnails\//);
  assert.equal(extractStoragePathFromPublicUrl(uploaded.publicUrl), uploaded.path);

  await assert.rejects(
    () => uploadProjectImage({ name: 'bad.exe', type: 'application/octet-stream', size: 512 }, 'thumbnails', client),
    /Unsupported image type/
  );

  await deleteProject(created.id, client);
  assert.equal(client.state.rows.some((r) => r.id === created.id), false);

  const gallery = getProjectMediaGallery({ thumbnailUrl: '/project1.png', screenshots: ['/project1.png', '/extra.png'] });
  assert.deepEqual(gallery, ['/project1.png', '/extra.png']);
  assert.deepEqual(getAllProjectTechnologies(updated), ['Next.js', 'TypeScript']);
  assert.equal(getGroupedTechnologies(updated).length, 1);
  assert.equal(filterPublishedProjects([updated, { ...second, status: 'draft' }]).length, 1);
});

test('adminAuth blocks non-admin users and automatically signs them out', async () => {
  const nonAdminClient = createMockSupabase({ isAdmin: false });
  await assert.rejects(
    () => signInAdmin('intruder@example.com', 'secret-pass', nonAdminClient),
    /not authorized/i
  );
  assert.equal(nonAdminClient.state.signedOut, true);
  assert.equal(nonAdminClient.state.user, null);

  const adminClient = createMockSupabase({ isAdmin: true });
  const signedIn = await signInAdmin('admin@example.com', 'secret-pass', adminClient);
  assert.equal(signedIn.isAdmin, true);
  assert.equal(signedIn.user.email, 'admin@example.com');

  const verified = await verifyAdminSession(adminClient);
  assert.equal(verified.authenticated, true);
  assert.equal(verified.isAdmin, true);

  await signOutAdmin(adminClient);
  const afterSignOut = await verifyAdminSession(adminClient);
  assert.equal(afterSignOut.authenticated, false);
  assert.equal(afterSignOut.isAdmin, false);
});

test('supabase/schema.sql enforces RLS for projects, admin_users, and project-media storage', async () => {
  const sql = await fs.readFile(path.resolve('supabase/schema.sql'), 'utf8');
  assert.match(sql, /create schema if not exists private/i);
  assert.match(sql, /create table if not exists public\.admin_users/i);
  assert.match(sql, /create table if not exists public\.projects/i);
  assert.match(sql, /alter table public\.projects enable row level security/i);
  assert.match(sql, /alter table public\.admin_users enable row level security/i);
  assert.match(sql, /using \(\(select auth\.uid\(\)\) = user_id\)/i);
  assert.match(sql, /using \(status = 'published' or \(select private\.is_admin\(\)\)\)/i);
  assert.match(sql, /for insert\s+to authenticated\s+with check \(\(select private\.is_admin\(\)\)\)/i);
  assert.match(sql, /for update\s+to authenticated\s+using \(\(select private\.is_admin\(\)\)\)/i);
  assert.match(sql, /for delete\s+to authenticated\s+using \(\(select private\.is_admin\(\)\)\)/i);
  assert.match(sql, /bucket_id = 'project-media' and \(select private\.is_admin\(\)\)/i);
  assert.match(sql, /set search_path = ''/i);
  assert.match(sql, /check \(status in \('draft', 'published'\)\)/i);
});

test('migrated 5 projects and supabase/seed.sql satisfy accuracy rules and reference existing screenshots', async () => {
  assert.equal(initialProjectsData.length, 5);
  const seedSql = await fs.readFile(path.resolve('supabase/seed.sql'), 'utf8');

  for (const project of initialProjectsData) {
    const check = toProjectPayload(project);
    assert.equal(check.valid, true, `project ${project.title} passes validation`);
    assert.ok(seedSql.includes(`'${project.slug}'`), `seed.sql includes ${project.slug}`);

    const imgFile = path.resolve('public', path.basename(project.thumbnailUrl));
    const stat = await fs.stat(imgFile);
    assert.ok(stat.size > 0, `screenshot ${project.thumbnailUrl} exists in public/`);
  }

  const portfolio = initialProjectsData.find((p) => p.slug === 'developer-portfolio-website');
  const mcu = initialProjectsData.find((p) => p.slug === 'web-mcu4u');
  const myHome = initialProjectsData.find((p) => p.slug === 'my-home-design');
  const traffix = initialProjectsData.find((p) => p.slug === 'traffix');
  const viduneth = initialProjectsData.find((p) => p.slug === 'viduneth');

  assert.equal(portfolio.liveDemoUrl, 'https://portfolio-nadil3.vercel.app');
  for (const noDemo of [mcu, myHome, traffix, viduneth]) {
    assert.equal(noDemo.liveDemoUrl, '', `${noDemo.title} leaves unavailable live demo URL empty`);
  }

  assert.equal(
    myHome.detailedDescription,
    'A professional and modern architecture website designed to showcase building plans, interior designs, and construction services.'
  );
  assert.deepEqual(myHome.keyFeatures, []);
  assert.deepEqual(myHome.frontendTech, []);

  assert.deepEqual(traffix.backendTech, []);
  assert.deepEqual(traffix.databaseTech, []);
  assert.doesNotMatch(traffix.detailedDescription, /YOLOv8|real-time video analytics/i);

  assert.deepEqual(viduneth.backendTech, []);
  assert.deepEqual(viduneth.databaseTech, []);
  assert.doesNotMatch(mcu.detailedDescription, /trailer/i);
});

test('isUnsafeSecretKey blocks sb_secret and service_role JWTs while allowing publishable and anon keys', () => {
  const makeJwt = (payload) => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${header}.${body}.sig`;
  };

  assert.equal(isUnsafeSecretKey('sb_secret_abc123'), true);
  assert.equal(isUnsafeSecretKey(makeJwt({ role: 'service_role' })), true);
  assert.equal(isUnsafeSecretKey('sb_publishable_abc123'), false);
  assert.equal(isUnsafeSecretKey(makeJwt({ role: 'anon' })), false);
  assert.equal(isUnsafeSecretKey(''), false);
});

test('verifyAdminSession rejects revoked sessions when auth.getUser fails and register-admin.sql is idempotent', async () => {
  const revokedClient = createMockSupabase({
    user: { id: 'uid-1', email: 'admin@example.com' },
    isAdmin: true,
  });
  revokedClient.auth.getUser = async () => ({
    data: { user: null },
    error: { message: 'User from sub claim in JWT does not exist' },
  });

  const verification = await verifyAdminSession(revokedClient);
  assert.equal(verification.authenticated, false);
  assert.equal(verification.isAdmin, false);

  const registerSql = await fs.readFile(path.resolve('supabase/register-admin.sql'), 'utf8');
  assert.match(registerSql, /insert into public\.admin_users/i);
  assert.match(registerSql, /on conflict \(user_id\) do update/i);
  assert.doesNotMatch(registerSql, /\bdrop\s+table\b|\btruncate\b/i);
});
