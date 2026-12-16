import { getSupabaseClient } from './supabase.js';

function resolveClient(client) {
  const resolved = client || getSupabaseClient();
  if (!resolved) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to your environment.');
  }
  return resolved;
}

export async function verifyAdminSession(client) {
  const supabase = resolveClient(client);
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    return { authenticated: false, isAdmin: false, user: null, error: sessionError.message };
  }

  let user = sessionData?.session?.user || null;
  if (!user) {
    return { authenticated: false, isAdmin: false, user: null, error: '' };
  }

  // Validate session token server-side against Supabase Auth when available
  // so revoked or expired sessions cannot bypass verification.
  if (typeof supabase.auth.getUser === 'function') {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData?.user) {
      return { authenticated: false, isAdmin: false, user: null, error: '' };
    }
    user = userData.user;
  }

  // Verify admin membership directly via RLS-scoped public.admin_users
  // (users can only read their own row where auth.uid() = user_id).
  const { data: adminRow, error: tableError } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (tableError) {
    return {
      authenticated: true,
      isAdmin: false,
      user,
      error: 'Unable to verify administrator permissions. Confirm supabase/schema.sql has been applied.',
    };
  }

  const isAdmin = Boolean(adminRow?.user_id);
  return {
    authenticated: true,
    isAdmin,
    user,
    error: isAdmin ? '' : 'This account is not authorized for portfolio administration.',
  };
}

export async function signInAdmin(email, password, client) {
  const supabase = resolveClient(client);
  const cleanEmail = String(email || '').trim();
  const cleanPassword = String(password || '');

  if (!cleanEmail || !cleanPassword) {
    throw new Error('Enter both your administrator email and password.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password: cleanPassword,
  });

  if (error) {
    throw new Error(error.message || 'Invalid administrator credentials.');
  }

  const verification = await verifyAdminSession(supabase);
  if (!verification.isAdmin) {
    await supabase.auth.signOut();
    throw new Error(verification.error || 'Access denied. Administrator privileges are required.');
  }

  return {
    user: data.user || verification.user,
    session: data.session,
    isAdmin: true,
  };
}

export async function signOutAdmin(client) {
  const supabase = resolveClient(client);
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(error.message || 'Failed to sign out.');
  }
  return true;
}
