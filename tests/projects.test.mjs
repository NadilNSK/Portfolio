import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';
import { initialProjectsData } from '../src/data/initialProjects.js';
import {
  clampProjectIndex,
  classifyImageOrientation,
  formatProjectCounter,
  formatProjectNumber,
  stepProjectIndex,
} from '../src/lib/projectsShowcase.js';
import {
  buildProjectPath,
  findProjectBySlug,
  getProjectSlugFromPath,
  isAdminRoute,
  isProjectRoute,
  isProjectsBaseRoute,
  normalizePathname,
} from '../src/lib/routes.js';

test('projectsShowcase helpers wrap indices and format editorial counters accurately', () => {
  assert.equal(clampProjectIndex(-2, 5), 0);
  assert.equal(clampProjectIndex(12, 5), 4);
  assert.equal(clampProjectIndex(0, 0), 0);

  assert.equal(stepProjectIndex(0, -1, 5), 4);
  assert.equal(stepProjectIndex(4, 1, 5), 0);
  assert.equal(stepProjectIndex(2, 1, 5), 3);

  assert.equal(formatProjectNumber(1), '01');
  assert.equal(formatProjectNumber(12), '12');
  assert.equal(formatProjectCounter(0, 5), '01 / 05');
  assert.equal(formatProjectCounter(4, 5), '05 / 05');
  assert.equal(formatProjectCounter(0, 0), '00 / 00');

  assert.equal(classifyImageOrientation(900, 1200), 'portrait');
  assert.equal(classifyImageOrientation(1000, 1000), 'portrait');
  assert.equal(classifyImageOrientation(1892, 920), 'landscape');
  assert.equal(classifyImageOrientation(0, 0), 'landscape');
});

test('Projects renders editorial featured showcase and horizontal carousel while preserving single section for scrollspy', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  try {
    const { default: Projects } = await server.ssrLoadModule('/src/components/Projects.jsx');
    const html = renderToStaticMarkup(React.createElement(Projects, { initialProjects: initialProjectsData }));

    // Scrollspy invariant: exactly one outer <section id="projects">
    assert.equal((html.match(/<section\b/g) || []).length, 1);
    assert.match(html, /<section class="projects" id="projects"/);
    assert.match(html, /My <span>Projects<\/span>/);

    // Vertical left category navigation (2 separate vertical buttons)
    assert.match(html, /aria-orientation="vertical"/);
    assert.match(html, /Software Engineering/);
    assert.match(html, /Full-Stack \| Web \| Applications/);
    assert.match(html, /Data Analytics/);
    assert.match(html, /Power BI \| SQL \| Excel/);

    // Editorial featured layout (Zone A)
    assert.match(html, /class="projects-upper-zone"/);
    assert.match(html, /class="projects-featured"/);
    assert.match(html, /class="projects-editorial-spine"/);
    assert.match(html, /class="projects-poster-stage"/);
    assert.match(html, /class="projects-spine-footer"/);
    assert.match(html, /01 \/ 05/);
    assert.match(html, /Developer Portfolio Website/);
    assert.match(html, /https:\/\/portfolio-nadil3\.vercel\.app/);
    assert.match(html, /Live Demo/);
    assert.match(html, /GitHub Repository/);

    // Horizontal carousel (Zone B) & hidden native scrollbar CSS check
    assert.match(html, /class="projects-carousel-band"/);
    assert.match(html, /projects-carousel-nav--prev/);
    assert.match(html, /projects-carousel-nav--next/);
    assert.equal((html.match(/class="projects-thumb-card(?:"| )/g) || []).length, 5);
    assert.equal((html.match(/class="projects-pagination-dot(?:"| )/g) || []).length, 5);
    assert.doesNotMatch(html, /class="projects-thumb-category"/);
    assert.doesNotMatch(html, /class="projects-thumb-summary"/);

    const css = await fs.readFile(path.resolve('src/index.css'), 'utf8');
    assert.match(css, /\.projects-carousel-track\s*\{[^}]*scrollbar-width:\s*none;/s);
    assert.match(css, /\.projects-carousel-track::-webkit-scrollbar\s*\{\s*display:\s*none;\s*\}/s);

    for (const project of initialProjectsData) {
      assert.ok(html.includes(project.title), `carousel lists ${project.title}`);
      assert.ok(html.includes(project.thumbnailUrl), `carousel uses ${project.thumbnailUrl}`);
    }
  } finally {
    await server.close();
  }
});

test('Projects renders live loading skeleton on initial SSR when Supabase env is configured', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  try {
    const { default: Projects } = await server.ssrLoadModule('/src/components/Projects.jsx');
    const { isSupabaseConfigured } = await server.ssrLoadModule('/src/lib/supabase.js');
    const html = renderToStaticMarkup(React.createElement(Projects));

    assert.equal((html.match(/<section\b/g) || []).length, 1);
    if (isSupabaseConfigured()) {
      assert.match(html, /Loading published projects\.\.\./);
    } else {
      assert.match(html, /class="projects-featured"/);
    }
  } finally {
    await server.close();
  }
});

test('Projects hides drafts, respects displayOrder, omits absent live demos, and renders multi-screenshot switcher', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  try {
    const { default: Projects } = await server.ssrLoadModule('/src/components/Projects.jsx');

    const mixed = [
      {
        id: 'draft-secret',
        slug: 'secret-draft',
        title: 'Secret Unpublished Project',
        category: 'Draft',
        shortSummary: 'Should never appear publicly.',
        status: 'draft',
        displayOrder: 0,
      },
      {
        id: 'second-item',
        slug: 'second-item',
        title: 'Second Published Project',
        category: 'Web Application',
        shortSummary: 'Displayed second.',
        thumbnailUrl: '/project2.png',
        screenshots: ['/project2.png'],
        githubUrl: 'https://github.com/NadilNSK/Web_MCU4U',
        liveDemoUrl: '',
        status: 'published',
        displayOrder: 2,
      },
      {
        id: 'first-item',
        slug: 'first-item',
        title: 'First Published Project',
        category: 'Architecture & Web Design',
        shortSummary: 'Displayed first with multiple screenshots.',
        detailedDescription: 'Displayed first with multiple screenshots.',
        thumbnailUrl: '/project3.png',
        screenshots: ['/project3.png', '/project4.png'],
        keyFeatures: [],
        frontendTech: [],
        backendTech: [],
        databaseTech: [],
        toolsApis: [],
        githubUrl: 'https://github.com/NadilNSK/MyHomeDesign',
        liveDemoUrl: '',
        status: 'published',
        displayOrder: 1,
      },
    ];

    const html = renderToStaticMarkup(React.createElement(Projects, { initialProjects: mixed }));

    // Draft is never rendered
    assert.doesNotMatch(html, /Secret Unpublished Project/);

    // First by displayOrder is featured initially
    assert.match(html, /01 \/ 02/);
    assert.match(html, /<h3 class="projects-featured-title">First Published Project<\/h3>/);
    // No Live Demo button when liveDemoUrl is empty
    assert.doesNotMatch(html, /Live Demo/);
    // Empty features & tech stack blocks are omitted cleanly
    assert.doesNotMatch(html, /Key Implemented Features/);
    assert.doesNotMatch(html, /Verified Tech Stack/);
    // Multi-screenshot switcher renders when > 1 image exists
    assert.match(html, /class="projects-gallery-strip"/);
    assert.equal((html.match(/class="projects-gallery-dot/g) || []).length, 2);

    // Empty published set renders clean empty state
    const emptyHtml = renderToStaticMarkup(
      React.createElement(Projects, { initialProjects: [mixed[0]] })
    );
    assert.match(emptyHtml, /No published projects are available right now/);
    assert.doesNotMatch(emptyHtml, /Secret Unpublished Project/);

    // Data Analytics category showcase renders 16:9 Power BI preview, KPIs, findings, and respects embed opt-in
    const analyticsProject = {
      id: 'da-powerbi-1',
      slug: 'sales-powerbi-dashboard',
      projectType: 'data_analytics',
      title: 'Sales Performance BI Dashboard',
      subtitle: 'Regional Revenue & Margin Intelligence',
      category: 'Power BI Dashboard',
      shortSummary: 'Executive Power BI report analyzing regional performance.',
      detailedDescription: 'Multi-page Power BI model covering revenue, margins, and regional performance.',
      thumbnailUrl: 'https://example.supabase.co/storage/v1/object/public/project-media/analytics-thumbnails/exec.png',
      screenshotItems: [
        { url: 'https://example.supabase.co/storage/v1/object/public/project-media/analytics-thumbnails/exec.png', caption: 'Executive Overview' },
        { url: 'https://example.supabase.co/storage/v1/object/public/project-media/analytics-dashboards/regional.png', caption: 'Regional Analysis' },
      ],
      businessProblem: 'Sales leadership lacked consolidated regional margin tracking.',
      projectObjectives: ['Monitor revenue vs target', 'Spot margin leakage by product line'],
      datasetInformation: '120k invoice records from ERP export.',
      dataCleaning: 'Standardized region codes and currency formatting in Power Query.',
      methodology: 'Star schema with DAX YoY and rolling 12-month measures.',
      keyMetrics: [{ name: 'Net Margin', value: '29.4%', description: 'FY2025 average' }],
      keyFindings: [{ title: 'Western Region Growth', description: 'Contributed 42% of incremental revenue.' }],
      recommendations: ['Prioritize inventory allocation for top-performing SKUs'],
      toolsApis: ['Power BI', 'DAX', 'SQL'],
      githubUrl: 'https://github.com/NadilNSK/sales-bi',
      dashboardUrl: 'https://app.powerbi.com/view?r=demo',
      dashboardEmbedUrl: 'https://app.powerbi.com/view?r=demo',
      enableDashboardEmbed: false,
      caseStudyUrl: 'https://nadil.tech/sales-bi-study',
      status: 'published',
      displayOrder: 1,
    };

    const analyticsHtml = renderToStaticMarkup(
      React.createElement(Projects, {
        initialProjects: [...mixed, analyticsProject],
        initialCategory: 'data_analytics',
      })
    );
    assert.match(analyticsHtml, /class="analytics-showcase"/);
    assert.match(analyticsHtml, /class="analytics-viewport-16x9"/);
    assert.match(analyticsHtml, /Sales Performance BI Dashboard/);
    assert.match(analyticsHtml, /Executive Overview/);
    assert.match(analyticsHtml, /Regional Analysis/);
    assert.match(analyticsHtml, /29\.4%/);
    assert.match(analyticsHtml, /Western Region Growth/);
    assert.match(analyticsHtml, /View Dashboard/);
    assert.match(analyticsHtml, /View GitHub Repository/);
    assert.match(analyticsHtml, /View Case Study/);
    // Embed disabled by default -> no iframe rendered
    assert.doesNotMatch(analyticsHtml, /<iframe\b/);

    // Empty Data Analytics category shows honest empty state (no fabricated projects)
    const emptyAnalyticsHtml = renderToStaticMarkup(
      React.createElement(Projects, {
        initialProjects: mixed,
        initialCategory: 'data_analytics',
      })
    );
    assert.match(emptyAnalyticsHtml, /No published Data Analytics projects are available yet/);

    // Direct URL access selects matching Software Engineering project without changing UI layout
    const directSeHtml = renderToStaticMarkup(
      React.createElement(Projects, {
        initialProjects: initialProjectsData,
        routeProjectSlug: 'traffix',
      })
    );
    assert.match(directSeHtml, /04 \/ 05/);
    assert.match(directSeHtml, /<h3 class="projects-featured-title">TraffiX<\/h3>/);
    assert.match(directSeHtml, /class="projects-carousel-band"/);

    // Direct URL access to a Data Analytics slug automatically activates Data Analytics category
    const directDaHtml = renderToStaticMarkup(
      React.createElement(Projects, {
        initialProjects: [...initialProjectsData, analyticsProject],
        routeProjectSlug: 'sales-powerbi-dashboard',
      })
    );
    assert.match(directDaHtml, /class="analytics-showcase"/);
    assert.match(directDaHtml, /Sales Performance BI Dashboard/);
    assert.match(directDaHtml, /01 \/ 01/);

    // Direct URL access to a draft or unknown slug falls back safely without leaking drafts
    const draftSlugHtml = renderToStaticMarkup(
      React.createElement(Projects, {
        initialProjects: mixed,
        routeProjectSlug: 'secret-draft',
      })
    );
    assert.doesNotMatch(draftSlugHtml, /Secret Unpublished Project/);
    assert.match(draftSlugHtml, /First Published Project/);
  } finally {
    await server.close();
  }
});

test('project URL helpers, cross-category slug lookup, and Vercel SPA rewrites work cleanly', async () => {
  assert.equal(normalizePathname('/projects/traffix/'), '/projects/traffix');
  assert.equal(normalizePathname('/projects/traffix?ref=share#projects'), '/projects/traffix');
  assert.equal(normalizePathname('/'), '/');

  assert.equal(isProjectsBaseRoute('/projects'), true);
  assert.equal(isProjectsBaseRoute('/projects/'), true);
  assert.equal(isProjectsBaseRoute('/projects/traffix'), false);

  assert.equal(getProjectSlugFromPath('/projects/developer-portfolio-website'), 'developer-portfolio-website');
  assert.equal(getProjectSlugFromPath('/projects/web-mcu4u/'), 'web-mcu4u');
  assert.equal(getProjectSlugFromPath('/PROJECTS/Sales-Dashboard'), 'sales-dashboard');
  assert.equal(getProjectSlugFromPath('/projects/'), null);
  assert.equal(getProjectSlugFromPath('/projects/a/b'), null);
  assert.equal(getProjectSlugFromPath('/admin'), null);
  assert.equal(getProjectSlugFromPath('/'), null);

  assert.equal(isProjectRoute('/projects/viduneth'), true);
  assert.equal(isProjectRoute('/projects'), false);
  assert.equal(isAdminRoute('/projects/viduneth'), false);

  assert.equal(buildProjectPath('traffix'), '/projects/traffix');
  assert.equal(buildProjectPath('Sales-Dashboard'), '/projects/sales-dashboard');
  assert.equal(buildProjectPath(''), '/projects');

  const byType = {
    software_engineering: initialProjectsData,
    data_analytics: [
      { id: 'da-1', slug: 'sales-dashboard', title: 'Sales Dashboard', projectType: 'data_analytics' },
    ],
  };
  const seMatch = findProjectBySlug(byType, 'viduneth');
  assert.equal(seMatch?.category, 'software_engineering');
  assert.equal(seMatch?.index, 4);
  assert.equal(seMatch?.project?.title, 'Viduneth');

  const daMatch = findProjectBySlug(byType, 'SALES-DASHBOARD');
  assert.equal(daMatch?.category, 'data_analytics');
  assert.equal(daMatch?.index, 0);
  assert.equal(daMatch?.project?.title, 'Sales Dashboard');

  assert.equal(findProjectBySlug(byType, 'missing-slug'), null);

  // Verify production Vercel SPA rewrites include /projects and /projects/(.*)
  const vercelConfig = JSON.parse(await fs.readFile(path.resolve('vercel.json'), 'utf8'));
  const sources = (vercelConfig.rewrites || []).map((rule) => `${rule.source}->${rule.destination}`);
  assert.ok(sources.includes('/projects->/index.html'), 'vercel.json rewrites /projects to /index.html');
  assert.ok(sources.includes('/projects/(.*)->/index.html'), 'vercel.json rewrites /projects/* to /index.html');
  assert.ok(sources.includes('/admin->/index.html'), 'vercel.json preserves /admin rewrite');
});

test('App keeps full portfolio layout on /projects/:slug direct URL without separate detail page', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const server = await createServer({
    envDir: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  try {
    const { default: App } = await server.ssrLoadModule('/src/App.jsx');
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { pathname: '/projects/my-home-design', hash: '' },
        history: { state: null },
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      },
    });
    const html = renderToStaticMarkup(React.createElement(App));
    for (const id of ['home', 'about', 'education', 'projects', 'skills-grid', 'contact']) {
      assert.ok(html.includes(`id="${id}"`), `direct project route preserves section #${id}`);
    }
    assert.match(html, /class="navbar"/);
    assert.match(html, /03 \/ 05/);
    assert.match(html, /<h3 class="projects-featured-title">My Home Design<\/h3>/);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
    await server.close();
  }
});
