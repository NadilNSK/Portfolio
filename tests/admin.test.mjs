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
      assert.ok(html.includes(`id="${id}"`), `ProjectForm includes field #${id}`);
    }
    assert.match(html, /Save as Draft/);
    assert.match(html, /Publish Project/);
    assert.match(html, /Upload Thumbnail/);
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
