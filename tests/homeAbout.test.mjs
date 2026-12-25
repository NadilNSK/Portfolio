import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';
import { aboutData, heroData } from '../src/data/portfolioData.js';

test('heroData and aboutData expose only the two requested roles and updated dual-focus copy', () => {
  assert.equal(heroData.name, 'Nadil Nandinu');
  assert.deepEqual(heroData.jobTitles, ['Full-Stack Developer', 'Data Analyst']);
  assert.match(heroData.description, /full-stack development/i);
  assert.match(heroData.description, /data analytics/i);
  assert.equal(heroData.cvUrl, '/nadil-nandinu-cv.pdf');
  assert.equal(heroData.socials.length, 2);

  const forbiddenRoles = [
    'Software Engineer',
    'Business Intelligence Enthusiast',
    'Full Stack Developer Intern',
  ];
  for (const oldRole of forbiddenRoles) {
    assert.ok(!heroData.jobTitles.includes(oldRole), `jobTitles must exclude "${oldRole}"`);
    assert.notEqual(aboutData.role, oldRole);
  }

  assert.equal(aboutData.role, 'Full-Stack Developer & Data Analyst');
  assert.match(aboutData.description, /Sabaragamuwa University of Sri Lanka/);
  assert.match(aboutData.description, /full-stack applications/i);
  assert.match(aboutData.description, /data analytics/i);
  assert.match(aboutData.description, /Power BI/);
  assert.match(aboutData.description, /Excel/);
});

test('Hero, AnimatedJobTitle, and About render without clipping and preserve existing controls', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const server = await createServer({
    envDir: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });

  try {
    const { default: Hero } = await server.ssrLoadModule('/src/components/Hero.jsx');
    const { default: AnimatedJobTitle } = await server.ssrLoadModule('/src/components/AnimatedJobTitle.jsx');
    const { default: About } = await server.ssrLoadModule('/src/components/About.jsx');

    // Standard motion mode: cursor present, full sizer reserves exact width for longest role
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      },
    });

    const heroHtml = renderToStaticMarkup(React.createElement(Hero));
    assert.match(heroHtml, /<h1>Nadil Nandinu<\/h1>/);
    assert.match(heroHtml, /Download CV/);
    assert.match(heroHtml, /\/nadil-nandinu-cv\.pdf/);
    assert.match(heroHtml, /https:\/\/github\.com\/NadilNSK/);
    assert.match(heroHtml, /linkedin\.com\/in\/nadil-nandinu/);
    assert.match(heroHtml, /class="portrait-stage"/);
    assert.match(heroHtml, /aria-label="Full-Stack Developer, Data Analyst"/);
    assert.match(heroHtml, /class="job-title-sizer"[^>]*>Full-Stack Developer/);
    assert.match(heroHtml, /class="job-title-cursor"/);
    assert.doesNotMatch(heroHtml, /Software Engineer|Business Intelligence Enthusiast|Full Stack Developer Intern/);

    // Default props on AnimatedJobTitle also use only the two roles
    const defaultRoleHtml = renderToStaticMarkup(React.createElement(AnimatedJobTitle));
    assert.match(defaultRoleHtml, /aria-label="Full-Stack Developer, Data Analyst"/);
    assert.match(defaultRoleHtml, /class="job-title-sizer"[^>]*>Full-Stack Developer/);

    // Reduced motion mode: full role text rendered immediately, no blinking live cursor
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
      },
    });
    const reducedHtml = renderToStaticMarkup(React.createElement(AnimatedJobTitle, { titles: heroData.jobTitles }));
    assert.match(reducedHtml, /<span class="job-title-lead">Full-Stack <\/span><span class="job-title-accent">Developer<\/span>/);

    // About section renders updated subtitle, paragraphs, and preserved Read More button
    const aboutHtml = renderToStaticMarkup(React.createElement(About));
    assert.match(aboutHtml, /About <span>Me<\/span>/);
    assert.match(aboutHtml, /<h3>Full-Stack Developer &amp; Data Analyst<\/h3>/);
    assert.equal((aboutHtml.match(/<p>/g) || []).length, 4);
    assert.match(aboutHtml, /class="btn">Read More<\/a>/);
    assert.doesNotMatch(aboutHtml, /Full Stack Developer Intern/);

    // CSS clipping-prevention invariants
    const css = await fs.readFile(path.resolve('src/index.css'), 'utf8');
    assert.match(css, /\.job-title-aside\s*\{[^}]*width:\s*max-content;[^}]*overflow:\s*visible;/s);
    assert.match(css, /\.job-title-sizer,\s*\.job-title-live\s*\{[^}]*grid-area:\s*1 \/ 1;[^}]*white-space:\s*nowrap;/s);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
    await server.close();
  }
});
