/**
 * Optional CLI migration script to upload public/project1.png..project5.png
 * into Supabase Storage (`project-media`) and upsert all 5 verified projects.
 *
 * Usage (PowerShell):
 *   $env:VITE_SUPABASE_URL="https://your-project-ref.supabase.co"
 *   $env:VITE_SUPABASE_PUBLISHABLE_KEY="sb_publishable_your_key_here"
 *   $env:ADMIN_EMAIL="your-admin@example.com"
 *   $env:ADMIN_PASSWORD="your-admin-password"
 *   node scripts/migrate-projects.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { initialProjectsData } from '../src/data/initialProjects.js';
import { toProjectPayload } from '../src/lib/projectSchema.js';

const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const publishableKey = (
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  || process.env.VITE_SUPABASE_ANON_KEY
  || process.env.SUPABASE_ANON_KEY
  || ''
).trim();
const email = (process.env.ADMIN_EMAIL || '').trim();
const password = process.env.ADMIN_PASSWORD || '';

if (!url || !publishableKey) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY / VITE_SUPABASE_ANON_KEY.');
  process.exit(1);
}
if (!email || !password) {
  console.error('Missing ADMIN_EMAIL or ADMIN_PASSWORD environment variables.');
  process.exit(1);
}

const supabase = createClient(url, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email, password });
if (authError || !authData?.user) {
  console.error('Admin sign-in failed:', authError?.message || 'Unknown error');
  process.exit(1);
}

const { data: adminRow, error: adminCheckError } = await supabase
  .from('admin_users')
  .select('user_id')
  .eq('user_id', authData.user.id)
  .maybeSingle();

if (adminCheckError || !adminRow?.user_id) {
  console.error('Signed-in account is not registered in public.admin_users.');
  await supabase.auth.signOut();
  process.exit(1);
}

for (const project of initialProjectsData) {
  let thumbnailUrl = project.thumbnailUrl;
  let screenshots = [...project.screenshots];

  if (thumbnailUrl.startsWith('/project')) {
    const fileName = path.basename(thumbnailUrl);
    const localPath = path.resolve('public', fileName);
    const buffer = await fs.readFile(localPath);
    const storagePath = `migrated/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('project-media')
      .upload(storagePath, buffer, { contentType: 'image/png', upsert: true });

    if (uploadError) {
      throw new Error(`Failed uploading ${fileName}: ${uploadError.message}`);
    }

    const { data: pub } = supabase.storage.from('project-media').getPublicUrl(storagePath);
    if (pub?.publicUrl) {
      thumbnailUrl = pub.publicUrl;
      screenshots = [pub.publicUrl];
    }
  }

  const { valid, errors, payload } = toProjectPayload({
    ...project,
    thumbnailUrl,
    screenshots,
  });

  if (!valid) {
    throw new Error(`Validation failed for ${project.title}: ${JSON.stringify(errors)}`);
  }

  const { error: upsertError } = await supabase
    .from('projects')
    .upsert([payload], { onConflict: 'slug' });

  if (upsertError) {
    throw new Error(`Failed migrating ${project.title}: ${upsertError.message}`);
  }
  console.log(`Migrated: ${project.title} (${payload.slug})`);
}

await supabase.auth.signOut();
console.log('Migration complete: 5 verified projects upserted.');
