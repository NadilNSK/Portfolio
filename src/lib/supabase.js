import { createClient } from '@supabase/supabase-js';

export const STORAGE_BUCKET = 'project-media';

function readEnv(key) {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && key in import.meta.env) {
      return String(import.meta.env[key] || '').trim();
    }
  } catch {
    // Ignore when executed in runtimes without import.meta.env
  }
  if (typeof process !== 'undefined' && process.env && key in process.env) {
    return String(process.env[key] || '').trim();
  }
  return '';
}

function decodeJwtPayload(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = typeof atob === 'function'
      ? atob(padded)
      : typeof Buffer !== 'undefined'
        ? Buffer.from(padded, 'base64').toString('utf8')
        : '';
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

export function isUnsafeSecretKey(key) {
  const trimmed = String(key || '').trim();
  if (!trimmed) return false;
  if (/^sb_secret_/i.test(trimmed)) return true;
  const payload = decodeJwtPayload(trimmed);
  return payload?.role === 'service_role';
}

function isPlaceholderConfig(url, key) {
  const cleanUrl = String(url || '').toLowerCase();
  const cleanKey = String(key || '').toLowerCase();
  if (cleanUrl.includes('your-project-ref.supabase.co') || cleanUrl.includes('your-project.supabase.co')) {
    return true;
  }
  if (cleanKey.includes('your_key_here') || cleanKey.includes('your-publishable-key') || cleanKey.includes('your-anon-key')) {
    return true;
  }
  return false;
}

export function getSupabaseConfig() {
  const url = readEnv('VITE_SUPABASE_URL');
  // Prefer modern publishable key (sb_publishable_...), falling back to legacy anon key.
  const publishableKey = readEnv('VITE_SUPABASE_PUBLISHABLE_KEY') || readEnv('VITE_SUPABASE_ANON_KEY');
  return { url, anonKey: publishableKey, publishableKey };
}

export function isSupabaseConfigured() {
  const { url, publishableKey } = getSupabaseConfig();
  return Boolean(
    url
    && publishableKey
    && /^https?:\/\//i.test(url)
    && !isPlaceholderConfig(url, publishableKey)
    && !isUnsafeSecretKey(publishableKey)
  );
}

let cachedClient = null;
let cachedKey = '';

export function getSupabaseClient() {
  const { url, publishableKey } = getSupabaseConfig();
  if (isUnsafeSecretKey(publishableKey)) {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('Refusing to initialize Supabase client with a secret or service_role key in frontend code.');
    }
    return null;
  }
  if (!url || !publishableKey || !/^https?:\/\//i.test(url) || isPlaceholderConfig(url, publishableKey)) {
    return null;
  }

  const cacheSignature = `${url}::${publishableKey}`;
  if (cachedClient && cachedKey === cacheSignature) {
    return cachedClient;
  }

  cachedClient = createClient(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  cachedKey = cacheSignature;
  return cachedClient;
}
