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
  } finally {
    await server.close();
  }
});
