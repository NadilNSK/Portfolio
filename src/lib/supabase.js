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

export function getSupabaseConfig() {
  const url = readEnv('VITE_SUPABASE_URL');
  // Prefer modern publishable key (sb_publishable_...), falling back to legacy anon key.
  const publishableKey = readEnv('VITE_SUPABASE_PUBLISHABLE_KEY') || readEnv('VITE_SUPABASE_ANON_KEY');
  return { url, anonKey: publishableKey, publishableKey };
}

export function isSupabaseConfigured() {
  const { url, publishableKey } = getSupabaseConfig();
  return Boolean(url && publishableKey && /^https?:\/\//i.test(url));
}

let cachedClient = null;
let cachedKey = '';

export function getSupabaseClient() {
  const { url, publishableKey } = getSupabaseConfig();
  if (!url || !publishableKey || !/^https?:\/\//i.test(url)) {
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
