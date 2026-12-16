import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { skillCategories, skillsData } from '../src/data/portfolioData.js';
import {
  buildRadialLayout,
  buildTabletRadialLayout,
  INITIAL_SKILLS_STATE,
  RADIAL_VIEWBOX,
  selectSkillsViewState,
  skillsInteractionReducer,
  TABLET_VIEWBOX,
} from '../src/lib/skillsRadial.js';

test('skillCategories and skillsData contain the exact 5 categories and 14 technologies without Ballerina.io', () => {
  assert.equal(skillCategories.length, 5);
  assert.equal(skillsData.length, 14);

  const expected = [
    ['Frontend Development', ['HTML5', 'CSS3', 'JavaScript', 'React', 'Tailwind CSS', 'Bootstrap']],
    ['Backend Development', ['Node.js', 'Java', 'C']],
    ['Database Management', ['MongoDB', 'MySQL']],
    ['Mobile App Development', ['Flutter']],
    ['Development Tools & API Testing', ['Git', 'Postman']],
  ];

  assert.deepEqual(
    skillCategories.map((c) => [c.title, c.items.map((item) => item.name)]),
    expected
  );

  const allNames = skillsData.map((item) => item.name);
  assert.equal(allNames.includes('Ballerina.io'), false);
  assert.equal(new Set(allNames).size, 14);
});

test('desktop and tablet radial geometry produce bounded, non-overlapping SVG coordinates and paths', () => {
  const layout = buildRadialLayout(skillCategories);
  assert.equal(layout.categories.length, 5);

  const { width, height, cx, cy } = RADIAL_VIEWBOX;
  for (let i = 0; i < layout.categories.length; i++) {
    const cat = layout.categories[i];
    assert.ok(cat.x >= 90 && cat.x <= width - 90, `${cat.title} stays inside viewBox width`);
    assert.ok(cat.y >= 80 && cat.y <= height - 80, `${cat.title} stays inside viewBox height`);
    assert.ok(Math.hypot(cat.x - cx, cat.y - cy) >= 150, `${cat.title} clears central CPU`);
    assert.match(cat.primaryPath, /^M[\d.]+ [\d.]+ [CL]/);

    for (let j = i + 1; j < layout.categories.length; j++) {
      const other = layout.categories[j];
      assert.ok(Math.hypot(cat.x - other.x, cat.y - other.y) >= 165, `${cat.title} clears ${other.title}`);
    }

    for (let a = 0; a < cat.items.length; a++) {
      const tech = cat.items[a];
      assert.ok(tech.x >= 75 && tech.x <= width - 75, `${tech.name} stays inside horizontal bounds`);
      assert.ok(tech.y >= 60 && tech.y <= height - 60, `${tech.name} stays inside vertical bounds`);
      assert.match(tech.path, /^M[\d.]+ [\d.]+ C/);
      assert.ok(Math.hypot(tech.x - cat.x, tech.y - cat.y) >= 150, `${tech.name} clears parent ${cat.title}`);
      for (let b = a + 1; b < cat.items.length; b++) {
        const peer = cat.items[b];
        assert.ok(Math.hypot(tech.x - peer.x, tech.y - peer.y) >= 130, `${tech.name} clears ${peer.name}`);
      }
    }
  }

  const tablet = buildTabletRadialLayout(skillCategories);
  assert.equal(tablet.categories.length, 5);
  for (let i = 0; i < tablet.categories.length; i++) {
    const cat = tablet.categories[i];
    assert.ok(cat.x >= 60 && cat.x <= TABLET_VIEWBOX.width - 60, `tablet ${cat.title} inside width`);
    assert.ok(cat.y >= 40 && cat.y <= TABLET_VIEWBOX.height - 40, `tablet ${cat.title} inside height`);
    assert.ok(Math.hypot(cat.x - TABLET_VIEWBOX.cx, cat.y - TABLET_VIEWBOX.cy) >= 130, `tablet ${cat.title} clears CPU`);
    assert.match(cat.primaryPath, /^M[\d.]+ [\d.]+ [CL]/);
  }
});

test('Skills renders desktop radial stage, tablet radial hub, and compact mobile layout in collapsed initial state', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  const mockWidth = (width) => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        matchMedia: (query) => {
          const max = Number(query.match(/max-width:\s*(\d+)px/)?.[1] || 0);
          return { matches: max > 0 && width <= max, addEventListener() {}, removeEventListener() {} };
        },
      },
    });
  };
  try {
    const { default: Skills } = await server.ssrLoadModule('/src/components/Skills.jsx');

    // Desktop markup (1920, 1366, 1024)
    for (const width of [1920, 1366, 1024]) {
      mockWidth(width);
      const desktop = renderToStaticMarkup(React.createElement(Skills));
      assert.equal((desktop.match(/<section\b/g) || []).length, 1, 'preserves single outer section for scrollspy');
      assert.match(desktop, /id="skills-grid" data-mode="desktop"/);
      assert.match(desktop, /My <span>Skills<\/span>/);
      assert.match(desktop, /class="skills-radial-stage" data-expanded="false"/);
      assert.equal((desktop.match(/class="skills-category-card"/g) || []).length, 5);
      assert.equal((desktop.match(/class="skills-category-svg"/g) || []).length, 5);
      assert.equal((desktop.match(/class="skills-tech-card"/g) || []).length, 14);
      assert.doesNotMatch(desktop, /Ballerina/i);
      for (const item of skillsData) {
        assert.ok(desktop.includes(item.name), `renders ${item.name} at ${width}`);
        assert.ok(desktop.includes(item.icon), `renders icon ${item.icon} at ${width}`);
      }
    }

    // Tablet markup (768x1024)
    mockWidth(768);
    const tablet = renderToStaticMarkup(React.createElement(Skills));
    assert.match(tablet, /id="skills-grid" data-mode="tablet"/);
    assert.match(tablet, /class="skills-tablet-stage" data-expanded="false"/);
    assert.match(tablet, /skills-cpu-node--tablet/);
    assert.equal((tablet.match(/skills-category-card--tablet/g) || []).length, 5);

    // Compact mobile markup (390x844 and 360x800)
    for (const width of [390, 360]) {
      mockWidth(width);
      const mobile = renderToStaticMarkup(React.createElement(Skills));
      assert.match(mobile, /id="skills-grid" data-mode="mobile"/);
      assert.match(mobile, /class="skills-mobile-compact" data-expanded="false"/);
      assert.match(mobile, /skills-cpu-node--compact/);
      assert.equal((mobile.match(/skills-category-card--mobile/g) || []).length, 5);
    }
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
    await server.close();
  }
});

test('desktop interaction reducer highlights only the interacted target, prevents hidden hijack, and supports pin/Escape', () => {
  let state = INITIAL_SKILLS_STATE;
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: false,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: null,
  });

  // Hidden categories and tech cards cannot activate while collapsed
  assert.equal(skillsInteractionReducer(state, { type: 'CATEGORY_ENTER', categoryId: 'frontend' }), state);
  assert.equal(
    skillsInteractionReducer(state, { type: 'TECH_ENTER', categoryId: 'frontend', techKey: 'frontend:React' }),
    state
  );

  // Stage 02: CPU hover reveals categories and highlights only the CPU; repeat CPU_ENTER is a no-op
  state = skillsInteractionReducer(state, { type: 'CPU_ENTER' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: true,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: 'cpu',
  });
  assert.equal(skillsInteractionReducer(state, { type: 'CPU_ENTER' }), state);

  // Leaving the CPU clears its highlight without collapsing categories
  state = skillsInteractionReducer(state, { type: 'CPU_LEAVE' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: true,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: null,
  });

  // Stage 03: Hovering each of the 5 categories and its technologies highlights only the active element
  for (const cat of skillCategories) {
    state = skillsInteractionReducer(state, { type: 'CATEGORY_ENTER', categoryId: cat.id });
    assert.deepEqual(selectSkillsViewState(state, false), {
      isExpanded: true,
      activeCategory: cat.id,
      hoveredTech: null,
      hoveredTarget: `category:${cat.id}`,
    });
    assert.equal(skillsInteractionReducer(state, { type: 'CATEGORY_ENTER', categoryId: cat.id }), state);

    // Moving off the category card clears its hover highlight while keeping its technologies stably open
    state = skillsInteractionReducer(state, { type: 'CATEGORY_POINTER_LEAVE', categoryId: cat.id });
    assert.deepEqual(selectSkillsViewState(state, false), {
      isExpanded: true,
      activeCategory: cat.id,
      hoveredTech: null,
      hoveredTarget: null,
    });

    // Tech card from an inactive category cannot steal hover
    const otherCat = skillCategories.find((c) => c.id !== cat.id);
    assert.equal(
      skillsInteractionReducer(state, {
        type: 'TECH_ENTER',
        categoryId: otherCat.id,
        techKey: `${otherCat.id}:${otherCat.items[0].name}`,
      }),
      state
    );

    for (const item of cat.items) {
      const key = `${cat.id}:${item.name}`;
      state = skillsInteractionReducer(state, { type: 'TECH_ENTER', categoryId: cat.id, techKey: key });
      assert.deepEqual(selectSkillsViewState(state, false), {
        isExpanded: true,
        activeCategory: cat.id,
        hoveredTech: key,
        hoveredTarget: `tech:${key}`,
      });
      assert.equal(skillsInteractionReducer(state, { type: 'TECH_ENTER', categoryId: cat.id, techKey: key }), state);

      state = skillsInteractionReducer(state, { type: 'TECH_LEAVE', techKey: key });
      assert.deepEqual(selectSkillsViewState(state, false), {
        isExpanded: true,
        activeCategory: cat.id,
        hoveredTech: null,
        hoveredTarget: null,
      });
    }
  }

  // Leaving the whole stage collapses back to Stage 01 when nothing is pinned
  state = skillsInteractionReducer(state, { type: 'STAGE_LEAVE' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: false,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: null,
  });

  // Click-to-pin keeps category open, hovering its tech works after stage re-entry, clicking another switches pin
  state = skillsInteractionReducer(state, { type: 'CPU_ENTER' });
  state = skillsInteractionReducer(state, { type: 'CATEGORY_ENTER', categoryId: 'frontend' });
  state = skillsInteractionReducer(state, { type: 'CATEGORY_CLICK', categoryId: 'frontend', isMobile: false });
  state = skillsInteractionReducer(state, { type: 'STAGE_LEAVE' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: true,
    activeCategory: 'frontend',
    hoveredTech: null,
    hoveredTarget: null,
  });

  // Re-entering directly onto a pinned category's tech card highlights only that card
  state = skillsInteractionReducer(state, { type: 'TECH_ENTER', categoryId: 'frontend', techKey: 'frontend:React' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: true,
    activeCategory: 'frontend',
    hoveredTech: 'frontend:React',
    hoveredTarget: 'tech:frontend:React',
  });

  // Hovering and clicking another category switches the pinned category cleanly
  state = skillsInteractionReducer(state, { type: 'CATEGORY_ENTER', categoryId: 'backend' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: true,
    activeCategory: 'backend',
    hoveredTech: null,
    hoveredTarget: 'category:backend',
  });
  state = skillsInteractionReducer(state, { type: 'CATEGORY_CLICK', categoryId: 'backend', isMobile: false });
  state = skillsInteractionReducer(state, { type: 'STAGE_LEAVE' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: true,
    activeCategory: 'backend',
    hoveredTech: null,
    hoveredTarget: null,
  });

  // Escape unpins and collapses everything
  state = skillsInteractionReducer(state, { type: 'ESCAPE' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: false,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: null,
  });

  // Keyboard focus-visible navigation opens and blurs cleanly
  state = skillsInteractionReducer(state, { type: 'CPU_FOCUS_VISIBLE' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: true,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: 'cpu',
  });
  state = skillsInteractionReducer(state, { type: 'CATEGORY_FOCUS_VISIBLE', categoryId: 'database', isMobile: false });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: true,
    activeCategory: 'database',
    hoveredTech: null,
    hoveredTarget: 'category:database',
  });
  state = skillsInteractionReducer(state, { type: 'STAGE_BLUR_OUTSIDE' });
  assert.deepEqual(selectSkillsViewState(state, false), {
    isExpanded: false,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: null,
  });
});

test('mobile tap interaction toggles CPU tree and individual category cards independently', () => {
  let state = INITIAL_SKILLS_STATE;
  assert.deepEqual(selectSkillsViewState(state, true), {
    isExpanded: false,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: null,
  });

  state = skillsInteractionReducer(state, { type: 'CPU_CLICK', isMobile: true });
  assert.deepEqual(selectSkillsViewState(state, true), {
    isExpanded: true,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: null,
  });

  state = skillsInteractionReducer(state, { type: 'CATEGORY_CLICK', categoryId: 'mobile', isMobile: true });
  assert.deepEqual(selectSkillsViewState(state, true), {
    isExpanded: true,
    activeCategory: 'mobile',
    hoveredTech: null,
    hoveredTarget: null,
  });

  state = skillsInteractionReducer(state, { type: 'CATEGORY_CLICK', categoryId: 'mobile', isMobile: true });
  assert.deepEqual(selectSkillsViewState(state, true), {
    isExpanded: true,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: null,
  });

  state = skillsInteractionReducer(state, { type: 'CATEGORY_CLICK', categoryId: 'backend', isMobile: true });
  state = skillsInteractionReducer(state, { type: 'CPU_CLICK', isMobile: true });
  assert.deepEqual(selectSkillsViewState(state, true), {
    isExpanded: false,
    activeCategory: null,
    hoveredTech: null,
    hoveredTarget: null,
  });
});
