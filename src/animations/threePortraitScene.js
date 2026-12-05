import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const REVEAL_DURATION_MS = 3600;
const ASSEMBLE_DURATION_MS = 1350;
const SWEEP_DURATION_MS = 1150;
const DUST_COUNT = 300;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOutSine = (t) => 0.5 * (1 - Math.cos(Math.PI * t));

const PARTICLE_VERT = `
  attribute vec3 a_normal;
  attribute float a_warmLime;
  attribute float a_rand;
  attribute float a_bright;
  attribute float a_size;
  attribute float a_headWeight;
  attribute vec2 a_photoUv;

  uniform float u_time;
  uniform float u_pixelRatio;
  uniform float u_pointScale;
  uniform float u_assemble;
  uniform float u_sweep;
  uniform float u_reveal;
  uniform float u_headYaw;
  uniform float u_headPitch;
  uniform float u_inspectYaw;
  uniform float u_neckPivotY;
  uniform vec2 u_cursorWorld;
  uniform float u_cursorActive;
  uniform float u_reducedMotion;
  uniform sampler2D u_photoTex;

  varying vec3 v_color;
  varying float v_alpha;
  varying float v_spark;
  varying float v_revealLocal;

  void main() {
    float still = 1.0 - u_reducedMotion;

    // 1. Rotate head smoothly toward cursor (shoulders follow subtly via a_headWeight),
    //    plus optional whole-bust inspection yaw when set.
    float yaw = u_inspectYaw + u_headYaw * a_headWeight;
    float pitch = u_headPitch * a_headWeight;

    vec3 p = position - vec3(0.0, u_neckPivotY, 0.0);
    float cy = cos(yaw);
    float sy = sin(yaw);
    float cp = cos(pitch);
    float sp = sin(pitch);

    // Yaw around Y, then gentle pitch around X
    vec3 pYaw = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
    vec3 pRot = vec3(pYaw.x, pYaw.y * cp - pYaw.z * sp, pYaw.y * sp + pYaw.z * cp) + vec3(0.0, u_neckPivotY, 0.0);

    vec3 nYaw = vec3(a_normal.x * cy + a_normal.z * sy, a_normal.y, -a_normal.x * sy + a_normal.z * cy);
    vec3 nRot = normalize(vec3(nYaw.x, nYaw.y * cp - nYaw.z * sp, nYaw.y * sp + nYaw.z * cp));

    // 2. Loading-ring fly-in assembly (particles leave the circular loading ring at 100%).
    float angle = a_rand * 6.2831853 + (1.0 - u_assemble) * 2.4;
    float ringR = 0.37 + (fract(a_rand * 17.31) - 0.5) * 0.03;
    vec3 ringPos = vec3(cos(angle) * ringR, sin(angle) * ringR + 0.04, (a_rand - 0.5) * 0.14);

    float delay = a_rand * 0.28 + clamp((position.y + 1.0) * 0.5, 0.0, 1.0) * 0.12;
    float localAssemble = clamp((u_assemble - delay) / max(0.01, 1.0 - delay), 0.0, 1.0);
    float easeA = 1.0 - pow(1.0 - localAssemble, 3.0);

    // Subtle organic ambient breathing drift before reveal.
    vec3 ambientDrift = vec3(
      sin(u_time * 0.9 + a_rand * 31.4),
      cos(u_time * 0.78 + a_rand * 47.1),
      sin(u_time * 0.65 + a_rand * 19.7)
    ) * (0.0036 * still);

    // Organic subtle cursor radial deflection without breaking portrait recognizability
    vec2 toCursor = pRot.xy - u_cursorWorld;
    float distCursor = length(toCursor);
    float deflectFalloff = exp(-distCursor * distCursor * 7.5) * u_cursorActive * still;
    vec2 deflectDir = distCursor > 0.0005 ? (toCursor / distCursor) : vec2(0.0);
    vec3 cursorDeflect = vec3(deflectDir * 0.024 * deflectFalloff, deflectFalloff * 0.018);

    vec3 sculptedPos = mix(ringPos, pRot + ambientDrift + cursorDeflect, easeA);

    // 3. Bottom-to-top reveal wave (sweeps upward from -1.08 chest up to +1.18 crown).
    float bandY = mix(-1.08, 1.18, u_reveal);
    float bandH = 0.34;
    float jitter = (a_rand - 0.5) * 0.06;
    float localT = clamp((bandY - sculptedPos.y + bandH * 0.5) / bandH + jitter, 0.0, 1.0);
    // Ensure u_reveal=0 never triggers reveal and u_reveal=1 finishes cleanly.
    localT *= step(0.0001, u_reveal);
    if (u_reveal >= 0.9999) localT = 1.0;
    v_revealLocal = localT;

    // Below the rising reveal wave, press particles cleanly onto the photo plane (z -> 0).
    vec3 flatPhotoPos = vec3(position.x, position.y, 0.0);
    vec3 finalPos = mix(sculptedPos, flatPhotoPos, smoothstep(0.0, 0.65, localT));

    gl_Position = projectionMatrix * modelViewMatrix * vec4(finalPos, 1.0);

    // 4. Sculpted green palette lighting across #166534 -> #a3e635 (distinct shirt, lapels, hair, face).
    vec3 keyDir = normalize(vec3(-0.30, 0.48, 0.82));
    float keyLight = clamp(dot(nRot, keyDir), 0.0, 1.0);
    float fillFront = clamp(dot(nRot, normalize(vec3(0.18, 0.22, 0.96))), 0.0, 1.0);
    float rimLight = pow(clamp(1.0 - abs(nRot.z), 0.0, 1.0), 2.1);

    float cursorGlow = exp(-distCursor * distCursor * 5.2) * u_cursorActive * (1.0 - localT);

    // One subtle green light sweep across the bust after initial assembly.
    float sweepBand = 0.0;
    if (u_sweep > 0.0 && u_sweep < 1.0) {
      float sweepPos = mix(-1.25, 1.25, u_sweep);
      float diagCoord = finalPos.x * 0.45 + finalPos.y * 0.85;
      sweepBand = exp(-pow((diagCoord - sweepPos) / 0.20, 2.0)) * sin(u_sweep * 3.14159265);
    }

    float tone = clamp(
      a_bright * 0.62 + keyLight * 0.22 + fillFront * 0.14 + rimLight * 0.22 + cursorGlow * 0.34 + sweepBand * 0.38,
      0.0,
      1.0
    );
    float warm = clamp(a_warmLime + fillFront * 0.08 + rimLight * 0.14 + cursorGlow * 0.25 + sweepBand * 0.25, 0.0, 1.0);

    vec3 cDeep = vec3(0.086, 0.396, 0.204);     // #166534
    vec3 cForest = vec3(0.082, 0.502, 0.239);   // #15803d
    vec3 cEmerald = vec3(0.133, 0.773, 0.369);  // #22c55e
    vec3 cLime = vec3(0.518, 0.800, 0.086);     // #84cc16
    vec3 cHighlight = vec3(0.639, 0.902, 0.208);// #a3e635

    vec3 shadowTier = mix(cDeep, cForest, smoothstep(0.0, 0.38, tone));
    vec3 midTier = mix(cForest, cEmerald, smoothstep(0.24, 0.66, tone));
    vec3 limeTier = mix(cEmerald, cLime, smoothstep(0.42, 0.82, tone));
    vec3 peakTier = mix(cLime, cHighlight, smoothstep(0.74, 1.0, tone));

    vec3 greenCol = mix(shadowTier, midTier, smoothstep(0.16, 0.52, tone));
    greenCol = mix(greenCol, limeTier, smoothstep(0.36, 0.86, warm * 0.62 + tone * 0.48));
    greenCol = mix(greenCol, peakTier, smoothstep(0.68, 1.0, tone * 0.65 + warm * 0.38));

    // Sample exact original photograph RGB for reveal transition.
    vec4 photoSample = texture2D(u_photoTex, a_photoUv);
    float sparkBand = sin(localT * 3.14159265);
    v_spark = sparkBand * (0.5 + 0.5 * sin(a_rand * 91.0 + u_time * 9.0));

    vec3 waveGreen = mix(greenCol, vec3(0.84, 1.0, 0.72), v_spark * 0.45);
    v_color = mix(waveGreen, photoSample.rgb, smoothstep(0.08, 0.58, localT));

    // Crisp front interior visibility + gentle silhouette falloff without whitewash blowout.
    float frontVis = smoothstep(-0.28, 0.28, nRot.z);
    float baseAlpha = mix(0.14, 0.68, frontVis) * (0.44 + 0.56 * tone) + sweepBand * 0.22 + cursorGlow * 0.22;
    // Gently fade bottom edge of bust along a subtle curved arch into existing dark hero background.
    float edgeArch = -0.82 + 0.14 * pow(clamp(abs(position.x) / 1.05, 0.0, 1.0), 1.6);
    float bottomFade = smoothstep(edgeArch, edgeArch + 0.22, position.y);
    float revealFade = 1.0 - smoothstep(0.50, 0.92, localT);

    v_alpha = clamp(baseAlpha, 0.0, 0.84) * bottomFade * revealFade * mix(0.35, 1.0, easeA);

    float breathe = 1.0 + 0.07 * sin(u_time * 1.4 + a_rand * 25.13) * still * (1.0 - localT);
    float sizePx = (1.35 + a_size * 2.45) * u_pointScale * u_pixelRatio * breathe * (1.0 + sparkBand * 0.22);
    gl_PointSize = clamp(sizePx, 1.15, 9.5);
  }
`;

const PARTICLE_FRAG = `
  precision mediump float;
  varying vec3 v_color;
  varying float v_alpha;
  varying float v_spark;
  varying float v_revealLocal;

  void main() {
    if (v_alpha <= 0.005) discard;
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d) * 2.0;
    if (r > 1.0) discard;

    float falloff = exp(-r * r * mix(3.8, 5.6, v_revealLocal));
    float mask = smoothstep(1.0, 0.65, r);
    float a = v_alpha * falloff * mask;
    // THREE.AdditiveBlending already multiplies gl_FragColor.rgb by gl_FragColor.a.
    gl_FragColor = vec4(v_color, a);
  }
`;

const PHOTO_VERT = `
  varying vec2 v_uv;
  varying vec3 v_worldPos;

  void main() {
    v_uv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    v_worldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const PHOTO_FRAG = `
  precision mediump float;
  uniform sampler2D u_photoTex;
  uniform float u_reveal;
  uniform float u_photoAspect;
  varying vec2 v_uv;
  varying vec3 v_worldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  void main() {
    if (u_reveal <= 0.0005) discard;
    vec4 tex = texture2D(u_photoTex, v_uv);
    if (tex.a <= 0.005) discard;

    // Gentle curved bottom feathering matching the dark hero background without rectangular edges.
    float edgeArch = -0.82 + 0.14 * pow(clamp(abs(v_worldPos.x) / 1.05, 0.0, 1.0), 1.6);
    float bottomFeather = smoothstep(edgeArch, edgeArch + 0.22, v_worldPos.y);
    float baseAlpha = tex.a * bottomFeather;

    if (u_reveal >= 0.9995) {
      gl_FragColor = vec4(tex.rgb, baseAlpha);
      return;
    }

    // Grid of circular openings growing as the bottom-to-top reveal band rises!
    float cellsY = 38.0;
    float cellsX = cellsY * u_photoAspect;
    vec2 gridUv = v_uv * vec2(cellsX, cellsY);
    vec2 cellId = floor(gridUv);
    vec2 cellLocal = fract(gridUv) - 0.5;

    // Evaluate band height at cell center for crisp circular holes.
    float cellCenterV = (cellId.y + 0.5) / cellsY;
    float cellWorldY = cellCenterV * 2.0 - 1.0;

    float bandY = mix(-1.08, 1.18, u_reveal);
    float bandH = 0.34;
    float cellJitter = (hash21(cellId) - 0.5) * 0.16;
    float cellT = clamp((bandY - cellWorldY + bandH * 0.5) / bandH + cellJitter, 0.0, 1.0);

    // Radius grows from 0 to 0.75 (> sqrt(0.5) = 0.7071) until all circles merge seamlessly!
    float openRadius = smoothstep(0.06, 0.92, cellT) * 0.76;
    float dist = length(cellLocal);
    float circleMask = 1.0 - smoothstep(openRadius - 0.06, openRadius + 0.02, dist);

    // Subtle glowing green aperture rim only while opening is actively growing.
    float rimGlow = smoothstep(openRadius - 0.09, openRadius - 0.01, dist) *
                    (1.0 - smoothstep(openRadius - 0.01, openRadius + 0.03, dist)) *
                    sin(cellT * 3.14159265);
    vec3 col = mix(tex.rgb, vec3(0.518, 0.800, 0.086), rimGlow * 0.35);

    gl_FragColor = vec4(col, baseAlpha * circleMask);
  }
`;

const DUST_VERT = `
  attribute vec3 a_dir;
  attribute float a_seed;
  uniform float u_time;
  uniform float u_pixelRatio;
  uniform float u_opacity;
  varying float v_alpha;
  varying vec3 v_col;

  void main() {
    float phase = fract(u_time * 0.14 + a_seed * 13.7);
    float travel = (0.015 + phase * 0.11) * (0.65 + 0.55 * fract(a_seed * 29.1));
    vec3 p = position + a_dir * travel;
    p.x += sin(u_time * 0.55 + a_seed * 21.0) * 0.016;
    p.y += cos(u_time * 0.45 + a_seed * 31.0) * 0.014;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (1.1 + fract(a_seed * 17.3) * 1.9) * u_pixelRatio;
    float lifeFade = sin(phase * 3.14159265);
    float edgeArch = -0.82 + 0.14 * pow(clamp(abs(p.x) / 1.05, 0.0, 1.0), 1.6);
    float bottomMask = smoothstep(edgeArch, edgeArch + 0.18, p.y);
    v_alpha = (0.14 + 0.28 * lifeFade) * u_opacity * bottomMask;
    v_col = mix(vec3(0.133, 0.773, 0.369), vec3(0.518, 0.800, 0.086), fract(a_seed * 7.3));
  }
`;

const DUST_FRAG = `
  precision mediump float;
  varying float v_alpha;
  varying vec3 v_col;

  void main() {
    if (v_alpha <= 0.005) discard;
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    float a = v_alpha * exp(-r * r * 3.4);
    gl_FragColor = vec4(v_col, a);
  }
`;

const OCCLUDER_VERT = `
  uniform float u_headYaw;
  uniform float u_headPitch;
  uniform float u_inspectYaw;
  uniform float u_neckPivotY;
  varying float v_worldY;

  void main() {
    float yPx = 448.0 - position.y * 448.0;
    float tNeck = clamp((yPx - 470.0) / 140.0, 0.0, 1.0);
    float smoothT = tNeck * tNeck * (3.0 - 2.0 * tNeck);
    float headW = 1.0 - 0.80 * smoothT;
    if (yPx < 555.0 && position.z < -0.10) {
      headW = max(headW, 0.85);
    }

    float yaw = u_inspectYaw + u_headYaw * headW;
    float pitch = u_headPitch * headW;

    vec3 p = position - vec3(0.0, u_neckPivotY, 0.0);
    float cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
    vec3 pYaw = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
    vec3 pRot = vec3(pYaw.x, pYaw.y * cp - pYaw.z * sp, pYaw.y * sp + pYaw.z * cp) + vec3(0.0, u_neckPivotY, 0.0);

    v_worldY = pRot.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pRot, 1.0);
  }
`;

const OCCLUDER_FRAG = `
  precision mediump float;
  uniform float u_assemble;
  uniform float u_reveal;
  varying float v_worldY;

  void main() {
    float bandY = mix(-1.08, 1.18, u_reveal);
    float localT = clamp((bandY - v_worldY + 0.17) / 0.34, 0.0, 1.0) * step(0.0001, u_reveal);
    if (u_reveal >= 0.9999) discard;

    float assembleVis = smoothstep(0.55, 0.96, u_assemble);
    float revealHide = 1.0 - smoothstep(0.05, 0.45, localT);
    float bottomFade = smoothstep(-0.83, -0.61, v_worldY);
    float a = 0.94 * assembleVis * revealHide * bottomFade;
    if (a <= 0.01) discard;

    gl_FragColor = vec4(0.0627, 0.0627, 0.0627, a);
  }
`;

const GLOW_VERT = `
  varying vec2 v_uv;
  void main() {
    v_uv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GLOW_FRAG = `
  precision mediump float;
  uniform float u_opacity;
  varying vec2 v_uv;

  void main() {
    if (u_opacity <= 0.005) discard;
    vec2 d = (v_uv - vec2(0.5, 0.48)) * vec2(2.15, 2.25);
    float r2 = dot(d, d);
    if (r2 >= 1.0) discard;
    float edgeMask = pow(1.0 - r2, 2.4);
    float core = exp(-r2 * 4.2) * edgeMask;
    float a = core * 0.16 * u_opacity;
    vec3 col = mix(vec3(0.082, 0.502, 0.239), vec3(0.518, 0.800, 0.086), exp(-r2 * 6.0));
    gl_FragColor = vec4(col, a);
  }
`;

async function fetchParticlesWithProgress(url, onProgress) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to fetch particles (${response.status})`);

  const contentLength = Number(response.headers.get('Content-Length') || 0);
  if (!response.body || !contentLength) {
    const buf = await response.arrayBuffer();
    onProgress?.(1);
    return buf;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress?.(Math.min(1, loaded / contentLength));
  }

  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress?.(1);
  return combined.buffer;
}

function parseParticlesBinary(buffer) {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'N3DP') throw new Error('Invalid particle binary header');

  const version = view.getUint32(4, true);
  const count = view.getUint32(8, true);
  const photoAspect = view.getFloat32(12, true);
  const photoShiftX = view.getFloat32(16, true);
  const neckPivotY = view.getFloat32(20, true);

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const warmLime = new Float32Array(count);
  const rand = new Float32Array(count);
  const bright = new Float32Array(count);
  const size = new Float32Array(count);
  const headWeight = new Float32Array(count);
  const photoUv = new Float32Array(count * 2);

  const stride = 24;
  let off = 32;
  for (let i = 0; i < count; i++, off += stride) {
    const i3 = i * 3;
    const i2 = i * 2;
    positions[i3] = view.getFloat32(off, true);
    positions[i3 + 1] = view.getFloat32(off + 4, true);
    positions[i3 + 2] = view.getFloat32(off + 8, true);

    normals[i3] = view.getInt8(off + 12) / 127;
    normals[i3 + 1] = view.getInt8(off + 13) / 127;
    normals[i3 + 2] = view.getInt8(off + 14) / 127;

    const bVal = view.getUint8(off + 17) / 255;
    warmLime[i] = version >= 2 ? view.getUint8(off + 15) / 255 : bVal;
    rand[i] = view.getUint8(off + 16) / 255;
    bright[i] = bVal;
    size[i] = view.getUint8(off + 18) / 255;
    headWeight[i] = view.getUint8(off + 19) / 255;

    photoUv[i2] = view.getUint16(off + 20, true) / 65535;
    // Flip V for Three.js TextureLoader (flipY = true).
    photoUv[i2 + 1] = 1.0 - view.getUint16(off + 22, true) / 65535;
  }

  return { count, photoAspect, photoShiftX, neckPivotY, positions, normals, warmLime, rand, bright, size, headWeight, photoUv };
}

export function createThreePortraitScene(stage, callbacks = {}) {
  const {
    onProgress,
    onLoaded,
    onRevealProgress,
    onSettledChange,
    onError,
  } = callbacks;

  let disposed = false;
  let visible = true;
  let reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  let rafId = 0;

  let renderer;
  let scene;
  let camera;
  let particleGeo;
  let particleMat;
  let photoGeo;
  let photoMat;
  let glowGeo;
  let glowMat;
  let dustGeo;
  let dustMat;
  let occluderGroup;
  let occluderMat;
  let photoTexture;

  // Animation state
  let ready = false;
  let assembleStart = 0;
  let assembleProgress = 0;
  let sweepStart = 0;
  let sweepProgress = 0;
  let sweepTriggered = false;

  let targetReveal = 0;
  let startReveal = 0;
  let currentReveal = 0;
  let revealStartTime = 0;
  let revealDuration = 0;
  let revealing = false;
  let lastSettled = false;

  // Cursor & rotation state
  let hasCursorMoved = false;
  let pointerNormX = 0;
  let pointerNormY = 0;
  let currentYaw = 0;
  let currentPitch = 0;
  let cursorWorldX = 0;
  let cursorWorldY = 0;
  let cursorActive = 0;
  let cursorActiveTarget = 0;

  const baseHalfH = 0.915;
  const cameraCenterY = 0.085;
  let currentHalfH = baseHalfH;
  let currentAspect = 1200 / 896;

  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    onError?.(err);
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = 'portrait-webgl-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  stage.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-1.2, 1.2, 0.9, -0.9, 0.1, 20);
  camera.position.set(0, cameraCenterY, 5);
  camera.lookAt(0, cameraCenterY, 0);

  const updateSize = () => {
    if (disposed || !renderer) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(rect.width, rect.height, false);

    currentAspect = rect.width / rect.height;
    // Keep portrait ~10-12% larger than fit-to-height while ensuring shoulders never clip horizontally.
    currentHalfH = Math.max(baseHalfH, 1.14 / Math.max(0.5, currentAspect));
    const halfW = currentHalfH * currentAspect;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = currentHalfH;
    camera.bottom = -currentHalfH;
    camera.updateProjectionMatrix();

    if (particleMat) {
      particleMat.uniforms.u_pixelRatio.value = dpr;
      particleMat.uniforms.u_pointScale.value = Math.max(0.55, rect.height / 540);
    }
    if (dustMat) {
      dustMat.uniforms.u_pixelRatio.value = dpr;
    }
  };

  const renderNow = (now) => {
    if (disposed || !ready) return;
    const timeSec = now * 0.001;

    // 1. Assembly fly-in progress
    if (assembleProgress < 1) {
      if (reducedMotion) {
        assembleProgress = 1;
        sweepTriggered = true;
        sweepProgress = 1;
      } else {
        assembleProgress = clamp01((now - assembleStart) / ASSEMBLE_DURATION_MS);
        if (assembleProgress >= 1 && !sweepTriggered) {
          sweepTriggered = true;
          sweepStart = now;
        }
      }
    }

    // 2. Post-assembly light sweep
    if (sweepTriggered && sweepProgress < 1 && !reducedMotion) {
      sweepProgress = clamp01((now - sweepStart) / SWEEP_DURATION_MS);
    }

    // 3. Interruptible 3.6s bottom-to-top photo reveal
    if (revealing) {
      if (reducedMotion || revealDuration <= 0) {
        currentReveal = targetReveal;
        revealing = false;
      } else {
        const rawT = clamp01((now - revealStartTime) / revealDuration);
        currentReveal = startReveal + (targetReveal - startReveal) * easeInOutSine(rawT);
        if (rawT >= 1) {
          currentReveal = targetReveal;
          revealing = false;
        }
      }
    }

    // Update CSS variable directly on stage for zero-re-render background transition.
    stage.style.setProperty('--reveal-progress', currentReveal.toFixed(4));
    onRevealProgress?.(currentReveal);

    const settled = currentReveal >= 0.9999 && targetReveal === 1 && !revealing;
    if (settled !== lastSettled) {
      lastSettled = settled;
      onSettledChange?.(settled);
    }

    // 4. Cursor tracking / idle drift / return-to-front during reveal
    const allowInteract = !reducedMotion && targetReveal === 0 && !revealing && currentReveal < 0.02;
    let targetYaw = 0;
    let targetPitch = 0;

    if (allowInteract) {
      if (hasCursorMoved) {
        // Max ~28-30 deg yaw (0.50 rad), gentle pitch (~11 deg)
        targetYaw = pointerNormX * 0.49;
        targetPitch = pointerNormY * 0.19;
      } else {
        // Subtle idle drift before first cursor movement
        targetYaw = Math.sin(timeSec * 0.62) * 0.12;
        targetPitch = Math.cos(timeSec * 0.45) * 0.045;
      }
    }

    const rotLerp = reducedMotion ? 1.0 : (targetReveal === 1 ? 0.11 : 0.085);
    currentYaw += (targetYaw - currentYaw) * rotLerp;
    currentPitch += (targetPitch - currentPitch) * rotLerp;

    const targetActive = allowInteract ? cursorActiveTarget : 0;
    cursorActive += (targetActive - cursorActive) * 0.1;

    const targetCursorWX = pointerNormX * currentHalfH * currentAspect * 0.95;
    const targetCursorWY = cameraCenterY - pointerNormY * currentHalfH * 0.95;
    cursorWorldX += (targetCursorWX - cursorWorldX) * 0.16;
    cursorWorldY += (targetCursorWY - cursorWorldY) * 0.16;

    // 5. Update shader uniforms
    particleMat.uniforms.u_time.value = timeSec;
    particleMat.uniforms.u_assemble.value = assembleProgress;
    particleMat.uniforms.u_sweep.value = sweepProgress;
    particleMat.uniforms.u_reveal.value = currentReveal;
    particleMat.uniforms.u_headYaw.value = currentYaw;
    particleMat.uniforms.u_headPitch.value = currentPitch;
    const inspectDeg = Number(stage.dataset.inspectYaw || 0);
    const inspectRad = Number.isFinite(inspectDeg) ? (-inspectDeg * Math.PI) / 180 : 0;
    particleMat.uniforms.u_inspectYaw.value = inspectRad;
    particleMat.uniforms.u_cursorWorld.value.set(cursorWorldX, cursorWorldY);
    particleMat.uniforms.u_cursorActive.value = cursorActive;
    particleMat.uniforms.u_reducedMotion.value = reducedMotion ? 1 : 0;

    photoMat.uniforms.u_reveal.value = currentReveal;

    if (occluderMat && occluderGroup) {
      occluderGroup.visible = assembleProgress > 0.55 && currentReveal < 0.999;
      occluderMat.uniforms.u_assemble.value = assembleProgress;
      occluderMat.uniforms.u_reveal.value = currentReveal;
      occluderMat.uniforms.u_headYaw.value = currentYaw;
      occluderMat.uniforms.u_headPitch.value = currentPitch;
      occluderMat.uniforms.u_inspectYaw.value = inspectRad;
      occluderMat.depthWrite = assembleProgress > 0.72;
    }

    if (particleMat) {
      particleMat.depthTest = assembleProgress > 0.72;
    }

    if (dustMat) {
      dustMat.uniforms.u_time.value = timeSec;
      dustMat.uniforms.u_opacity.value = (1 - currentReveal) * (reducedMotion ? 0 : assembleProgress);
    }
    if (glowMat) {
      glowMat.uniforms.u_opacity.value = (1 - currentReveal * 0.96) * assembleProgress;
    }

    renderer.render(scene, camera);
  };

  const loop = (now) => {
    rafId = 0;
    if (disposed || !visible || document.hidden) return;
    renderNow(now);

    const keepRunning =
      !reducedMotion &&
      (!lastSettled || revealing || assembleProgress < 1 || sweepProgress < 1);
    if (keepRunning) {
      rafId = window.requestAnimationFrame(loop);
    }
  };

  const ensureLoop = () => {
    if (disposed || !ready || rafId || !visible || document.hidden) return;
    rafId = window.requestAnimationFrame(loop);
  };

  const onVisOrIntersection = () => {
    if (visible && !document.hidden) {
      ensureLoop();
    } else if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const observer = new IntersectionObserver(
    (entries) => {
      visible = entries.some((e) => e.isIntersecting);
      onVisOrIntersection();
    },
    { threshold: 0.02 }
  );
  observer.observe(stage);

  const resizeObserver = new ResizeObserver(() => {
    updateSize();
    if (ready && !rafId) renderNow(performance.now());
  });
  resizeObserver.observe(stage);
  document.addEventListener('visibilitychange', onVisOrIntersection);

  // Load particle binary + portrait cutout texture concurrently with real download progress.
  (async () => {
    try {
      let binRatio = 0;
      let texLoaded = false;
      let occLoaded = false;
      const emitProgress = () => {
        const total = binRatio * 0.75 + (texLoaded ? 0.15 : 0) + (occLoaded ? 0.10 : 0);
        onProgress?.(Math.min(1, total));
      };

      const loader = new THREE.TextureLoader();
      const texPromise = new Promise((resolve, reject) => {
        loader.load(
          '/portrait/portrait-cutout.png',
          (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            texLoaded = true;
            emitProgress();
            resolve(tex);
          },
          undefined,
          reject
        );
      });

      const gltfLoader = new GLTFLoader();
      const occPromise = new Promise((resolve) => {
        gltfLoader.load(
          '/portrait/bust-occluder.glb',
          (gltf) => {
            occLoaded = true;
            emitProgress();
            resolve(gltf.scene);
          },
          undefined,
          () => {
            occLoaded = true;
            emitProgress();
            resolve(null);
          }
        );
      });

      const binPromise = fetchParticlesWithProgress('/portrait/particles.bin', (p) => {
        binRatio = p;
        emitProgress();
      });

      const [tex, buffer, occScene] = await Promise.all([texPromise, binPromise, occPromise]);
      if (disposed) {
        tex.dispose();
        occScene?.traverse((obj) => { if (obj.isMesh) obj.geometry?.dispose(); });
        return;
      }

      photoTexture = tex;
      const data = parseParticlesBinary(buffer);

      // 0. Depth-only 3D bust occluder mesh (hides far-side particles while keeping canvas background 100% transparent)
      if (occScene) {
        occluderMat = new THREE.ShaderMaterial({
          uniforms: {
            u_assemble: { value: reducedMotion ? 1 : 0 },
            u_reveal: { value: 0 },
            u_headYaw: { value: 0 },
            u_headPitch: { value: 0 },
            u_inspectYaw: { value: 0 },
            u_neckPivotY: { value: data.neckPivotY },
          },
          vertexShader: OCCLUDER_VERT,
          fragmentShader: OCCLUDER_FRAG,
          transparent: false,
          colorWrite: false,
          depthWrite: true,
        });
        occScene.traverse((child) => {
          if (child.isMesh) {
            child.material = occluderMat;
            child.renderOrder = 0;
            child.frustumCulled = false;
          }
        });
        occluderGroup = occScene;
        scene.add(occluderGroup);
      }

      // 1. Photo reveal quad (aligned in same orthographic space as particles)
      const planeHeight = 2.0;
      const planeWidth = planeHeight * data.photoAspect;
      photoGeo = new THREE.PlaneGeometry(planeWidth, planeHeight);
      photoMat = new THREE.ShaderMaterial({
        uniforms: {
          u_photoTex: { value: photoTexture },
          u_reveal: { value: 0 },
          u_photoAspect: { value: data.photoAspect },
        },
        vertexShader: PHOTO_VERT,
        fragmentShader: PHOTO_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const photoMesh = new THREE.Mesh(photoGeo, photoMat);
      photoMesh.position.set(data.photoShiftX, 0, -0.05);
      photoMesh.renderOrder = 1;
      scene.add(photoMesh);

      // 2. ~78k Poisson-disk particle cloud
      particleGeo = new THREE.BufferGeometry();
      particleGeo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      particleGeo.setAttribute('a_normal', new THREE.BufferAttribute(data.normals, 3));
      particleGeo.setAttribute('a_warmLime', new THREE.BufferAttribute(data.warmLime, 1));
      particleGeo.setAttribute('a_rand', new THREE.BufferAttribute(data.rand, 1));
      particleGeo.setAttribute('a_bright', new THREE.BufferAttribute(data.bright, 1));
      particleGeo.setAttribute('a_size', new THREE.BufferAttribute(data.size, 1));
      particleGeo.setAttribute('a_headWeight', new THREE.BufferAttribute(data.headWeight, 1));
      particleGeo.setAttribute('a_photoUv', new THREE.BufferAttribute(data.photoUv, 2));

      particleMat = new THREE.ShaderMaterial({
        uniforms: {
          u_time: { value: 0 },
          u_pixelRatio: { value: renderer.getPixelRatio() },
          u_pointScale: { value: 1 },
          u_assemble: { value: reducedMotion ? 1 : 0 },
          u_sweep: { value: reducedMotion ? 1 : 0 },
          u_reveal: { value: 0 },
          u_headYaw: { value: 0 },
          u_headPitch: { value: 0 },
          u_inspectYaw: { value: 0 },
          u_neckPivotY: { value: data.neckPivotY },
          u_cursorWorld: { value: new THREE.Vector2(0, 0) },
          u_cursorActive: { value: 0 },
          u_reducedMotion: { value: reducedMotion ? 1 : 0 },
          u_photoTex: { value: photoTexture },
        },
        vertexShader: PARTICLE_VERT,
        fragmentShader: PARTICLE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const points = new THREE.Points(particleGeo, particleMat);
      points.frustumCulled = false;
      points.renderOrder = 2;
      scene.add(points);

      // 3. Organic silhouette-edge dispersing green particles blending bust into existing hero background
      const contourIndices = [];
      for (let i = 0; i < data.count; i++) {
        const y = data.positions[i * 3 + 1];
        const nz = data.normals[i * 3 + 2];
        if (y > -0.74 && Math.abs(nz) < 0.72) {
          contourIndices.push(i);
        }
      }
      const dustPos = new Float32Array(DUST_COUNT * 3);
      const dustDir = new Float32Array(DUST_COUNT * 3);
      const dustSeed = new Float32Array(DUST_COUNT);
      const poolLen = contourIndices.length || data.count;
      for (let i = 0; i < DUST_COUNT; i++) {
        const idx = contourIndices.length
          ? contourIndices[Math.floor((i * 0.61803398875 % 1) * poolLen)]
          : Math.floor((i / DUST_COUNT) * data.count);
        const i3 = idx * 3;
        const px = data.positions[i3];
        const py = data.positions[i3 + 1];
        const pz = data.positions[i3 + 2];
        dustPos[i * 3] = px;
        dustPos[i * 3 + 1] = py;
        dustPos[i * 3 + 2] = pz;

        const nx = data.normals[i3];
        const ny = data.normals[i3 + 1];
        const dx = nx * 0.7 + (px > 0 ? 0.3 : -0.3);
        const dy = ny * 0.55 + 0.18;
        const dz = data.normals[i3 + 2] * 0.25;
        const inv = 1 / (Math.hypot(dx, dy, dz) || 1);
        dustDir[i * 3] = dx * inv;
        dustDir[i * 3 + 1] = dy * inv;
        dustDir[i * 3 + 2] = dz * inv;
        dustSeed[i] = Math.random();
      }
      dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
      dustGeo.setAttribute('a_dir', new THREE.BufferAttribute(dustDir, 3));
      dustGeo.setAttribute('a_seed', new THREE.BufferAttribute(dustSeed, 1));
      dustMat = new THREE.ShaderMaterial({
        uniforms: {
          u_time: { value: 0 },
          u_pixelRatio: { value: renderer.getPixelRatio() },
          u_opacity: { value: 0 },
        },
        vertexShader: DUST_VERT,
        fragmentShader: DUST_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const dustPoints = new THREE.Points(dustGeo, dustMat);
      dustPoints.frustumCulled = false;
      dustPoints.renderOrder = 2;
      scene.add(dustPoints);

      // 4. Pure additive WebGL radial bust aura (adds luminous green halo with zero background darkening)
      glowGeo = new THREE.PlaneGeometry(2.35, 1.9);
      glowMat = new THREE.ShaderMaterial({
        uniforms: { u_opacity: { value: reducedMotion ? 1 : 0 } },
        vertexShader: GLOW_VERT,
        fragmentShader: GLOW_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const glowMesh = new THREE.Mesh(glowGeo, glowMat);
      glowMesh.position.set(0, 0.06, -0.4);
      glowMesh.renderOrder = -1;
      scene.add(glowMesh);

      ready = true;
      assembleStart = performance.now();
      assembleProgress = reducedMotion ? 1 : 0;
      sweepProgress = reducedMotion ? 1 : 0;
      sweepTriggered = reducedMotion;

      updateSize();
      onLoaded?.();
      renderNow(assembleStart);
      ensureLoop();
    } catch (err) {
      if (!disposed) onError?.(err);
    }
  })();

  return {
    setRevealed(revealed) {
      if (disposed || !ready) return;
      const nextTarget = revealed ? 1 : 0;
      if (nextTarget === targetReveal && !revealing && currentReveal === nextTarget) return;

      const now = performance.now();
      startReveal = currentReveal;
      targetReveal = nextTarget;
      revealStartTime = now;

      if (reducedMotion) {
        revealDuration = 0;
        currentReveal = nextTarget;
        revealing = false;
        renderNow(now);
      } else {
        const dist = Math.abs(nextTarget - currentReveal);
        revealDuration = Math.max(400, dist * REVEAL_DURATION_MS);
        revealing = true;
        ensureLoop();
      }
    },

    setPointer(clientX, clientY) {
      if (disposed || reducedMotion) return;
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      hasCursorMoved = true;
      pointerNormX = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
      pointerNormY = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
      cursorActiveTarget = 1;
    },

    clearPointer() {
      pointerNormX = 0;
      pointerNormY = 0;
      cursorActiveTarget = 0;
    },

    setReducedMotion(value) {
      reducedMotion = Boolean(value);
      if (reducedMotion) {
        assembleProgress = 1;
        sweepProgress = 1;
        sweepTriggered = true;
        currentYaw = 0;
        currentPitch = 0;
        cursorActive = 0;
        if (revealing) {
          currentReveal = targetReveal;
          revealing = false;
        }
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (ready) renderNow(performance.now());
      } else {
        ensureLoop();
      }
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      observer.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisOrIntersection);

      particleGeo?.dispose();
      particleMat?.dispose();
      photoGeo?.dispose();
      photoMat?.dispose();
      glowGeo?.dispose();
      glowMat?.dispose();
      dustGeo?.dispose();
      dustMat?.dispose();
      occluderGroup?.traverse((child) => { if (child.isMesh) child.geometry?.dispose(); });
      occluderMat?.dispose();
      photoTexture?.dispose();
      renderer?.dispose();
      renderer?.domElement?.remove();
    },
  };
}
