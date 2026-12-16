export const RADIAL_VIEWBOX = Object.freeze({
  width: 1280,
  height: 680,
  cx: 640,
  cy: 376,
});

export const TABLET_VIEWBOX = Object.freeze({
  width: 680,
  height: 420,
  cx: 340,
  cy: 216,
});

const CATEGORY_SLOTS = Object.freeze({
  frontend: {
    x: 640,
    y: 222,
    techRx: 475,
    techRy: 146,
    techAnglesDeg: [-162, -131, -106, -74, -49, -18],
  },
  backend: {
    x: 896,
    y: 326,
    techRx: 260,
    techRy: 162,
    techAnglesDeg: [-42, 2, 46],
  },
  database: {
    x: 828,
    y: 504,
    techRx: 260,
    techRy: 105,
    techAnglesDeg: [4, 56],
  },
  mobile: {
    x: 452,
    y: 504,
    techRx: 235,
    techRy: 115,
    techAnglesDeg: [142],
  },
  tools: {
    x: 384,
    y: 326,
    techRx: 235,
    techRy: 148,
    techAnglesDeg: [208, 152],
  },
});

const TABLET_CATEGORY_SLOTS = Object.freeze({
  frontend: { x: 340, y: 60 },
  backend: { x: 566, y: 174 },
  database: { x: 512, y: 346 },
  mobile: { x: 168, y: 346 },
  tools: { x: 114, y: 174 },
});

const degToRad = (deg) => (deg * Math.PI) / 180;
const round2 = (value) => Number(value.toFixed(2));

/**
 * Generates a smooth cubic Bezier curve between the CPU center and a category node.
 */
export function buildPrimaryTracePath(cx, cy, kx, ky) {
  const dx = kx - cx;
  const dy = ky - cy;
  if (Math.abs(dx) < 1) {
    return `M${round2(cx)} ${round2(cy)} L${round2(kx)} ${round2(ky)}`;
  }
  const cp1x = cx + dx * 0.44;
  const cp1y = cy + dy * 0.08;
  const cp2x = kx - dx * 0.34;
  const cp2y = ky;
  return `M${round2(cx)} ${round2(cy)} C${round2(cp1x)} ${round2(cp1y)}, ${round2(cp2x)} ${round2(cp2y)}, ${round2(kx)} ${round2(ky)}`;
}

/**
 * Generates a smooth radial fanout curve from a category node to one technology node.
 */
export function buildTechTracePath(cx, cy, kx, ky, tx, ty) {
  const vx = kx - cx;
  const vy = ky - cy;
  const vLen = Math.hypot(vx, vy) || 1;
  const ux = vx / vLen;
  const uy = vy / vLen;
  const dx = tx - kx;
  const dy = ty - ky;
  const dist = Math.hypot(dx, dy) || 1;
  const cp1x = kx + ux * dist * 0.42;
  const cp1y = ky + uy * dist * 0.42;
  const cp2x = tx - dx * 0.34;
  const cp2y = ty - dy * 0.34;
  return `M${round2(kx)} ${round2(ky)} C${round2(cp1x)} ${round2(cp1y)}, ${round2(cp2x)} ${round2(cp2y)}, ${round2(tx)} ${round2(ty)}`;
}

/**
 * Computes evenly spaced arc angles when a custom category fallback slot is needed.
 */
function spreadAngles(count, baseAngleDeg, totalSpanDeg = 100) {
  if (count <= 1) return [baseAngleDeg];
  const step = totalSpanDeg / (count - 1);
  const start = baseAngleDeg - totalSpanDeg / 2;
  return Array.from({ length: count }, (_, idx) => start + idx * step);
}

/**
 * Builds deterministic viewBox positions and SVG connecting paths for every skill category
 * and technology node so SVG traces and DOM nodes remain locked in alignment.
 */
export function buildRadialLayout(categories = []) {
  const { width, height, cx, cy } = RADIAL_VIEWBOX;
  const toPercent = (x, y) => ({
    leftPct: `${round2((x / width) * 100)}%`,
    topPct: `${round2((y / height) * 100)}%`,
  });

  const nodes = categories.map((category, categoryIndex) => {
    const fallbackAngle = -90 + categoryIndex * (360 / Math.max(categories.length, 1));
    const slot = CATEGORY_SLOTS[category.id] || {
      x: cx + Math.cos(degToRad(fallbackAngle)) * 210,
      y: cy + Math.sin(degToRad(fallbackAngle)) * 185,
      techRx: 190,
      techRy: 150,
      techAnglesDeg: spreadAngles(category.items?.length || 0, fallbackAngle),
    };

    const angles = slot.techAnglesDeg.length >= (category.items?.length || 0)
      ? slot.techAnglesDeg
      : spreadAngles(category.items?.length || 0, fallbackAngle);

    const items = (category.items || []).map((item, itemIndex) => {
      const rad = degToRad(angles[itemIndex]);
      const tx = round2(slot.x + Math.cos(rad) * slot.techRx);
      const ty = round2(slot.y + Math.sin(rad) * slot.techRy);
      return {
        ...item,
        index: itemIndex,
        x: tx,
        y: ty,
        ...toPercent(tx, ty),
        path: buildTechTracePath(cx, cy, slot.x, slot.y, tx, ty),
      };
    });

    return {
      ...category,
      index: categoryIndex,
      x: slot.x,
      y: slot.y,
      ...toPercent(slot.x, slot.y),
      primaryPath: buildPrimaryTracePath(cx, cy, slot.x, slot.y),
      items,
    };
  });

  return {
    viewBox: RADIAL_VIEWBOX,
    center: {
      x: cx,
      y: cy,
      ...toPercent(cx, cy),
    },
    categories: nodes,
  };
}

/**
 * Builds the portrait-tablet radial constellation (CPU + 5 radial category nodes)
 * designed to pair with the technology card dock inside one 768x1024 viewport.
 */
export function buildTabletRadialLayout(categories = []) {
  const { width, height, cx, cy } = TABLET_VIEWBOX;
  const toPercent = (x, y) => ({
    leftPct: `${round2((x / width) * 100)}%`,
    topPct: `${round2((y / height) * 100)}%`,
  });

  const nodes = categories.map((category, categoryIndex) => {
    const fallbackAngle = -90 + categoryIndex * (360 / Math.max(categories.length, 1));
    const slot = TABLET_CATEGORY_SLOTS[category.id] || {
      x: round2(cx + Math.cos(degToRad(fallbackAngle)) * 180),
      y: round2(cy + Math.sin(degToRad(fallbackAngle)) * 130),
    };

    return {
      ...category,
      index: categoryIndex,
      x: slot.x,
      y: slot.y,
      ...toPercent(slot.x, slot.y),
      primaryPath: buildPrimaryTracePath(cx, cy, slot.x, slot.y),
      items: (category.items || []).map((item, itemIndex) => ({
        ...item,
        index: itemIndex,
      })),
    };
  });

  return {
    viewBox: TABLET_VIEWBOX,
    center: {
      x: cx,
      y: cy,
      ...toPercent(cx, cy),
    },
    categories: nodes,
  };
}

export const INITIAL_SKILLS_STATE = Object.freeze({
  cpuHovered: false,
  cpuPinned: false,
  hoveredCategory: null,
  pinnedCategory: null,
  hoveredTech: null,
  hoveredTarget: null,
  focusedInside: false,
});

export function selectSkillsViewState(state, isMobile = false) {
  const isExpanded = isMobile
    ? state.cpuPinned || Boolean(state.pinnedCategory)
    : state.cpuHovered
      || state.cpuPinned
      || state.focusedInside
      || Boolean(state.hoveredCategory)
      || Boolean(state.pinnedCategory);
  const activeCategory = isMobile
    ? state.pinnedCategory
    : (state.hoveredCategory ?? state.pinnedCategory);
  const hoveredTech = !isMobile && isExpanded && activeCategory && state.hoveredTech?.startsWith(`${activeCategory}:`)
    ? state.hoveredTech
    : null;
  const hoveredTarget = isMobile ? null : state.hoveredTarget;
  return { isExpanded, activeCategory, hoveredTech, hoveredTarget };
}

export function skillsInteractionReducer(state, action) {
  switch (action.type) {
    case 'CPU_ENTER':
      if (state.cpuHovered && state.hoveredTarget === 'cpu' && state.hoveredTech === null) return state;
      return { ...state, cpuHovered: true, hoveredTarget: 'cpu', hoveredTech: null };
    case 'CPU_LEAVE':
      if (state.hoveredTarget !== 'cpu') return state;
      return { ...state, hoveredTarget: null };
    case 'CPU_CLICK': {
      if (action.isMobile) {
        return state.cpuPinned || state.pinnedCategory
          ? { ...state, cpuPinned: false, pinnedCategory: null, hoveredTech: null, hoveredTarget: null }
          : { ...state, cpuPinned: true };
      }
      if (state.cpuPinned || state.pinnedCategory) {
        return { ...INITIAL_SKILLS_STATE };
      }
      return { ...state, cpuPinned: true, cpuHovered: true };
    }
    case 'CATEGORY_ENTER': {
      const { isExpanded } = selectSkillsViewState(state, false);
      if (!isExpanded) return state;
      const target = `category:${action.categoryId}`;
      if (
        state.cpuHovered
        && state.hoveredCategory === action.categoryId
        && state.hoveredTarget === target
        && state.hoveredTech === null
      ) {
        return state;
      }
      return {
        ...state,
        cpuHovered: true,
        hoveredCategory: action.categoryId,
        hoveredTech: null,
        hoveredTarget: target,
      };
    }
    case 'CATEGORY_POINTER_LEAVE': {
      const target = `category:${action.categoryId}`;
      if (state.hoveredTarget !== target) return state;
      return { ...state, hoveredTarget: null };
    }
    case 'CATEGORY_LEAVE':
      if (state.hoveredCategory !== action.categoryId) return state;
      return {
        ...state,
        hoveredCategory: null,
        hoveredTech: null,
        hoveredTarget: state.hoveredTarget === `category:${action.categoryId}` ? null : state.hoveredTarget,
      };
    case 'TECH_ENTER': {
      const { isExpanded, activeCategory } = selectSkillsViewState(state, false);
      if (!isExpanded || activeCategory !== action.categoryId) return state;
      const target = `tech:${action.techKey}`;
      if (state.hoveredTech === action.techKey && state.hoveredTarget === target) return state;
      return { ...state, hoveredTech: action.techKey, hoveredTarget: target };
    }
    case 'TECH_LEAVE': {
      const target = `tech:${action.techKey}`;
      if (state.hoveredTech !== action.techKey && state.hoveredTarget !== target) return state;
      return {
        ...state,
        hoveredTech: state.hoveredTech === action.techKey ? null : state.hoveredTech,
        hoveredTarget: state.hoveredTarget === target ? null : state.hoveredTarget,
      };
    }
    case 'CATEGORY_CLICK': {
      if (action.isMobile) {
        return {
          ...state,
          cpuPinned: true,
          pinnedCategory: state.pinnedCategory === action.categoryId ? null : action.categoryId,
          hoveredTech: null,
          hoveredTarget: null,
        };
      }
      const { isExpanded } = selectSkillsViewState(state, false);
      if (!isExpanded) return state;
      if (state.pinnedCategory === action.categoryId) {
        return { ...state, cpuPinned: false, pinnedCategory: null };
      }
      return {
        ...state,
        cpuPinned: true,
        pinnedCategory: action.categoryId,
        hoveredTech: state.hoveredCategory === action.categoryId ? state.hoveredTech : null,
      };
    }
    case 'STAGE_LEAVE':
      if (!state.cpuHovered && !state.hoveredCategory && !state.hoveredTech && !state.hoveredTarget) return state;
      return { ...state, cpuHovered: false, hoveredCategory: null, hoveredTech: null, hoveredTarget: null };
    case 'CPU_FOCUS_VISIBLE':
      if (state.focusedInside && state.hoveredTarget === 'cpu') return state;
      return { ...state, focusedInside: true, hoveredTarget: 'cpu' };
    case 'CATEGORY_FOCUS_VISIBLE': {
      const nextHovered = action.isMobile ? state.hoveredCategory : action.categoryId;
      const nextTarget = action.isMobile ? null : `category:${action.categoryId}`;
      if (
        state.focusedInside
        && state.hoveredCategory === nextHovered
        && state.hoveredTech === null
        && state.hoveredTarget === nextTarget
      ) {
        return state;
      }
      return {
        ...state,
        focusedInside: true,
        hoveredCategory: nextHovered,
        hoveredTech: null,
        hoveredTarget: nextTarget,
      };
    }
    case 'KEYBOARD_SELECT_CATEGORY': {
      const nextCpuPinned = action.openCpu ? true : state.cpuPinned;
      const nextHovered = action.isMobile ? state.hoveredCategory : action.categoryId;
      const nextTarget = !action.isMobile && action.categoryId ? `category:${action.categoryId}` : null;
      return {
        ...state,
        focusedInside: true,
        cpuPinned: nextCpuPinned,
        hoveredCategory: nextHovered,
        hoveredTech: null,
        hoveredTarget: nextTarget,
      };
    }
    case 'STAGE_BLUR_OUTSIDE': {
      const keepHovered = state.cpuHovered || state.cpuPinned || Boolean(state.pinnedCategory);
      if (!state.focusedInside && !state.hoveredTarget && (keepHovered || (!state.hoveredCategory && !state.hoveredTech))) {
        return state;
      }
      return {
        ...state,
        focusedInside: false,
        hoveredCategory: keepHovered ? state.hoveredCategory : null,
        hoveredTech: keepHovered ? state.hoveredTech : null,
        hoveredTarget: state.cpuHovered ? state.hoveredTarget : null,
      };
    }
    case 'VIEWPORT_CHANGE':
      if (!state.cpuHovered && !state.hoveredCategory && !state.hoveredTech && !state.hoveredTarget) return state;
      return { ...state, cpuHovered: false, hoveredCategory: null, hoveredTech: null, hoveredTarget: null };
    case 'ESCAPE':
      return { ...INITIAL_SKILLS_STATE };
    default:
      return state;
  }
}
