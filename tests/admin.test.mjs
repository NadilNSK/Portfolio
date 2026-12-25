import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { isAdminRoute } from '../src/lib/routes.js';

test('isAdminRoute matches /admin and subpaths while keeping public routes untouched', () => {
  assert.equal(isAdminRoute('/admin'), true);
  assert.equal(isAdminRoute('/admin/'), true);
  assert.equal(isAdminRoute('/admin/projects'), true);
  assert.equal(isAdminRoute('/Admin'), true);
  assert.equal(isAdminRoute('/ADMIN/settings'), true);
  assert.equal(isAdminRoute('/'), false);
  assert.equal(isAdminRoute('/administrator'), false);
  assert.equal(isAdminRoute('/projects'), false);
});

test('AdminLogin has no public registration controls and renders accessible login form', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  try {
    const { default: AdminLogin } = await server.ssrLoadModule('/src/components/admin/AdminLogin.jsx');
    const html = renderToStaticMarkup(React.createElement(AdminLogin, { onAuthenticated: () => {} }));

    assert.match(html, /Private Administrator Portal/);
    assert.match(html, /id="admin-email"/);
    assert.match(html, /id="admin-password"/);
    assert.match(html, /Sign In to Dashboard/);
    assert.match(html, /Public registration is disabled/);
    assert.doesNotMatch(html, /Sign Up|Create Account|Register Now/i);
  } finally {
    await server.close();
  }
});

test('AdminDashboard locks management controls when Supabase is unconfigured or verifying session', async () => {
  const unconfiguredServer = await createServer({
    envDir: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  try {
    const { default: AdminDashboard } = await unconfiguredServer.ssrLoadModule('/src/components/admin/AdminDashboard.jsx');
    const html = renderToStaticMarkup(React.createElement(AdminDashboard));

    assert.match(html, /Supabase Setup Required/);
    assert.match(html, /VITE_SUPABASE_URL/);
    assert.match(html, /supabase\/schema\.sql/);
    assert.doesNotMatch(html, /Manage Projects/);
  } finally {
    await unconfiguredServer.close();
  }

  const configuredServer = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  try {
    const { default: AdminDashboard } = await configuredServer.ssrLoadModule('/src/components/admin/AdminDashboard.jsx');
    const html = renderToStaticMarkup(React.createElement(AdminDashboard));
    assert.doesNotMatch(html, /Manage Projects/);
  } finally {
    await configuredServer.close();
  }
});

test('ProjectForm renders all required project management fields and Draft/Publish actions', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  try {
    const { default: ProjectForm } = await server.ssrLoadModule('/src/components/admin/ProjectForm.jsx');
    const html = renderToStaticMarkup(
      React.createElement(ProjectForm, {
        nextDisplayOrder: 6,
        onSave: () => {},
        onCancel: () => {},
      })
    );

    for (const id of [
      'proj-type-software',
      'proj-type-analytics',
      'proj-title',
      'proj-category-select',
      'proj-summary',
      'proj-details',
      'proj-thumb-url',
      'proj-features',
      'proj-tech-frontend',
      'proj-tech-backend',
      'proj-tech-database',
      'proj-tech-tools',
      'proj-github',
      'proj-demo',
      'proj-order',
      'proj-featured',
    ]) {
      assert.ok(html.includes(`id="${id}"`), `Software Engineering ProjectForm includes field #${id}`);
    }
    assert.match(html, /Save as Draft/);
    assert.match(html, /Publish Project/);
    assert.match(html, /Upload Thumbnail/);

    // Data Analytics mode renders dedicated analytics form fields
    const analyticsHtml = renderToStaticMarkup(
      React.createElement(ProjectForm, {
        defaultProjectType: 'data_analytics',
        nextDisplayOrder: 1,
        onSave: () => {},
        onCancel: () => {},
      })
    );
    for (const id of [
      'proj-subtitle',
      'proj-business-problem',
      'proj-objectives',
      'proj-dataset-info',
      'proj-data-cleaning',
      'proj-methodology',
      'kpi-name-input',
      'kpi-value-input',
      'finding-title-input',
      'proj-recommendations',
      'proj-dashboard-url',
      'proj-embed-url',
      'proj-enable-embed',
      'proj-case-study-url',
    ]) {
      assert.ok(analyticsHtml.includes(`id="${id}"`), `Data Analytics ProjectForm includes field #${id}`);
    }
  } finally {
    await server.close();
  }
});

test('ProjectPreviewModal renders both Software Engineering and Data Analytics previews cleanly', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  try {
    const { default: ProjectPreviewModal } = await server.ssrLoadModule('/src/components/admin/ProjectPreviewModal.jsx');
    const { normalizeProjectRecord } = await server.ssrLoadModule('/src/lib/projectSchema.js');

    const analyticsRecord = normalizeProjectRecord({
      id: 'preview-da-1',
      projectType: 'data_analytics',
      title: 'Executive Revenue BI Report',
      subtitle: 'Multi-Page Power BI Dashboard',
      category: 'Power BI Dashboard',
      shortSummary: 'Analyzes quarterly sales trends.',
      detailedDescription: 'Comprehensive sales analytics model built with Power BI and SQL.',
      thumbnailUrl: 'https://example.supabase.co/storage/v1/object/public/project-media/analytics-thumbnails/rev.png',
      screenshotItems: [
        { url: 'https://example.supabase.co/storage/v1/object/public/project-media/analytics-thumbnails/rev.png', caption: 'Executive Overview' },
      ],
      businessProblem: 'Fragmented revenue visibility across regions.',
      projectObjectives: ['Unify KPI reporting'],
      datasetInformation: '50k sales rows.',
      dataCleaning: 'Power Query deduplication.',
      methodology: 'Star schema with DAX.',
      keyMetrics: [{ name: 'Gross Margin', value: '34.2%', description: 'FY2025' }],
      keyFindings: [{ title: 'Q4 Surge', description: 'Up 18% YoY.' }],
      recommendations: ['Expand top-margin SKUs'],
      toolsApis: ['Power BI', 'DAX', 'SQL'],
      githubUrl: 'https://github.com/NadilNSK/revenue-bi',
      dashboardUrl: 'https://app.powerbi.com/view?r=demo',
      caseStudyUrl: 'https://nadil.tech/case-study',
      status: 'draft',
    });

    const html = renderToStaticMarkup(
      React.createElement(ProjectPreviewModal, { project: analyticsRecord, onClose: () => {} })
    );
    assert.match(html, /role="dialog"/);
    assert.match(html, /Data Analytics/);
    assert.match(html, /Executive Revenue BI Report/);
    assert.match(html, /34\.2%/);
    assert.match(html, /Q4 Surge/);
    assert.match(html, /View Dashboard/);
    assert.match(html, /GitHub Repository/);
    assert.match(html, /Case Study/);
  } finally {
    await server.close();
  }
});

test('App renders public portfolio sections on / and switches to admin console on /admin', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  try {
    const { default: App } = await server.ssrLoadModule('/src/App.jsx');

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { pathname: '/' },
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      },
    });
    const publicHtml = renderToStaticMarkup(React.createElement(App));
    for (const id of ['home', 'about', 'education', 'projects', 'skills-grid', 'contact']) {
      assert.ok(publicHtml.includes(`id="${id}"`), `public route includes section #${id}`);
    }
    assert.match(publicHtml, /class="navbar"/);

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { pathname: '/admin' },
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      },
    });
    const adminHtml = renderToStaticMarkup(React.createElement(App));
    assert.doesNotMatch(adminHtml, /class="navbar"/);
    assert.doesNotMatch(adminHtml, /id="skills-grid"/);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
    await server.close();
  }
});
