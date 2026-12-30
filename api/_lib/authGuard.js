import { createClient } from '@supabase/supabase-js';
import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_SIZE_BYTES } from '../../src/lib/projectSchema.js';
import { STORAGE_BUCKET } from '../../src/lib/supabase.js';

const DEFAULT_RATE_LIMIT_MAX = 12;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_SCREENSHOTS_PER_ANALYSIS = 8;
const SCREENSHOT_FETCH_TIMEOUT_MS = 15000;

const rateLimitStore = new Map();

export function resetRateLimitStore() {
  rateLimitStore.clear();
}

export function isAllowedOrigin(originHeader, env = process.env) {
  if (!originHeader) return true;
  let parsed;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'nadil.tech'
    || host === 'www.nadil.tech'
    || host === 'localhost'
    || host === '127.0.0.1'
    || host.endsWith('.vercel.app')
  ) {
    return true;
  }

  const extraOrigins = String(env.AI_ALLOWED_ORIGINS || env.CONTACT_ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  return extraOrigins.includes(parsed.origin.toLowerCase());
}

export function getServerSupabaseConfig(env = process.env) {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const key = String(
    env.SUPABASE_PUBLISHABLE_KEY
    || env.VITE_SUPABASE_PUBLISHABLE_KEY
    || env.SUPABASE_ANON_KEY
    || env.VITE_SUPABASE_ANON_KEY
    || ''
  ).trim();

  return { url, key };
}

export function extractBearerToken(request) {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization') || '';
  const match = /^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/i.exec(authHeader.trim());
  return match ? match[1] : '';
}

/**
 * Verifies the caller's Supabase access token and checks membership in
 * public.admin_users using the caller's own RLS-scoped JWT (no service role needed).
 */
export async function verifyAdminRequest(
  request,
  {
    env = process.env,
    createSupabaseClient = (url, key, options) => createClient(url, key, options),
  } = {},
) {
  const { url, key } = getServerSupabaseConfig(env);
  if (!url || !key) {
    return {
      ok: false,
      status: 503,
      error: 'Server Supabase configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.',
    };
  }

  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Administrator authentication is required. Please sign in to the Admin Dashboard.',
    };
  }

  const supabase = createSupabaseClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user?.id) {
    return {
      ok: false,
      status: 401,
      error: 'Your administrator session is invalid or expired. Please sign in again.',
    };
  }

  const user = userData.user;
  const { data: adminRow, error: adminError } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (adminError) {
    return {
      ok: false,
      status: 500,
      error: 'Unable to verify administrator permissions against Supabase.',
    };
  }

  if (!adminRow?.user_id) {
    return {
      ok: false,
      status: 403,
      error: 'Access denied. Only authorized administrators can use the AI Project Generator.',
    };
  }

  return {
    ok: true,
    status: 200,
    user: {
      id: user.id,
      email: user.email || '',
    },
  };
}

export function checkAdminRateLimit(userId, { env = process.env, now = () => Date.now() } = {}) {
  const maxRequests = Math.max(1, Number(env.AI_RATE_LIMIT_MAX || DEFAULT_RATE_LIMIT_MAX) || DEFAULT_RATE_LIMIT_MAX);
  const windowMs = Math.max(
    10_000,
    Number(env.AI_RATE_LIMIT_WINDOW_MS || DEFAULT_RATE_LIMIT_WINDOW_MS) || DEFAULT_RATE_LIMIT_WINDOW_MS,
  );

  const currentTime = now();
  const key = String(userId || 'unknown');
  const existing = rateLimitStore.get(key) || [];
  const activeTimestamps = existing.filter((ts) => currentTime - ts < windowMs);

  if (activeTimestamps.length >= maxRequests) {
    const oldest = activeTimestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - currentTime) / 1000));
    rateLimitStore.set(key, activeTimestamps);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  activeTimestamps.push(currentTime);
  rateLimitStore.set(key, activeTimestamps);

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - activeTimestamps.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Prevents SSRF by ensuring every screenshot URL points strictly to the
 * configured Supabase Storage public bucket (project-media).
 */
export function validateTrustedScreenshotUrl(rawUrl, env = process.env) {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Screenshot URL is empty.' };
  }

  const { url: supabaseUrl } = getServerSupabaseConfig(env);
  if (!supabaseUrl) {
    return { valid: false, error: 'Supabase Storage origin is not configured on the server.' };
  }

  let expectedOrigin;
  let parsed;
  try {
    expectedOrigin = new URL(supabaseUrl);
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Screenshot URL is malformed.' };
  }

  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'))) {
    return { valid: false, error: 'Screenshot URL must use HTTPS.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Screenshot URL must not contain credentials.' };
  }

  if (parsed.origin.toLowerCase() !== expectedOrigin.origin.toLowerCase()) {
    return {
      valid: false,
      error: 'Screenshots must be uploaded to the configured Supabase Storage bucket before AI analysis.',
    };
  }

  const requiredPrefix = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
  if (!parsed.pathname.startsWith(requiredPrefix) || parsed.pathname.includes('..')) {
    return {
      valid: false,
      error: `Screenshot URL must point inside the "${STORAGE_BUCKET}" storage bucket.`,
    };
  }

  return {
    valid: true,
    url: parsed.toString(),
    error: '',
  };
}

export async function fetchVerifiedScreenshots(
  screenshotsInput,
  { env = process.env, fetchImpl = fetch } = {},
) {
  const list = Array.isArray(screenshotsInput) ? screenshotsInput : [];
  if (list.length > MAX_SCREENSHOTS_PER_ANALYSIS) {
    throw Object.assign(
      new Error(`At most ${MAX_SCREENSHOTS_PER_ANALYSIS} screenshots can be analyzed per request.`),
      { statusCode: 400 },
    );
  }

  const results = [];
  for (let index = 0; index < list.length; index += 1) {
    const entry = list[index];
    const rawUrl = typeof entry === 'string' ? entry : entry?.url;
    const name = typeof entry === 'object' && entry !== null ? String(entry.name || '').trim() : '';

    const check = validateTrustedScreenshotUrl(rawUrl, env);
    if (!check.valid) {
      throw Object.assign(new Error(`Screenshot #${index + 1}: ${check.error}`), { statusCode: 400 });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), SCREENSHOT_FETCH_TIMEOUT_MS);

    let response;
    try {
      response = await fetchImpl(check.url, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timeoutId);
      const isAbort = err?.name === 'AbortError';
      throw Object.assign(
        new Error(
          isAbort
            ? `Timed out downloading screenshot #${index + 1} from Supabase Storage.`
            : `Failed to download screenshot #${index + 1} from Supabase Storage.`,
        ),
        { statusCode: 502 },
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      throw Object.assign(
        new Error(`Screenshot #${index + 1} could not be retrieved from Supabase Storage (HTTP ${response.status}).`),
        { statusCode: 400 },
      );
    }

    const rawMime = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(rawMime)) {
      throw Object.assign(
        new Error(`Screenshot #${index + 1} has unsupported MIME type "${rawMime || 'unknown'}". Allowed: PNG, JPEG, WebP, AVIF.`),
        { statusCode: 400 },
      );
    }

    const contentLengthHeader = Number(response.headers.get('content-length') || 0);
    if (contentLengthHeader > MAX_IMAGE_SIZE_BYTES) {
      throw Object.assign(
        new Error(`Screenshot #${index + 1} exceeds the 5 MB maximum size limit.`),
        { statusCode: 400 },
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength <= 0) {
      throw Object.assign(new Error(`Screenshot #${index + 1} is empty.`), { statusCode: 400 });
    }
    if (arrayBuffer.byteLength > MAX_IMAGE_SIZE_BYTES) {
      throw Object.assign(
        new Error(`Screenshot #${index + 1} exceeds the 5 MB maximum size limit.`),
        { statusCode: 400 },
      );
    }

    const base64 = Buffer.from(arrayBuffer).toString('base64');
    results.push({
      index,
      url: check.url,
      name: name || `screenshot-${index + 1}`,
      mimeType: rawMime,
      sizeBytes: arrayBuffer.byteLength,
      base64,
    });
  }

  return results;
}
