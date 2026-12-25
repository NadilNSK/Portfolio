import { getSupabaseClient, STORAGE_BUCKET } from './supabase.js';
import {
  filterPublishedProjects,
  normalizeProjectRecord,
  normalizeProjectType,
  PROJECT_TYPES,
  sortProjects,
  toProjectPayload,
  validateImageFile,
} from './projectSchema.js';

function resolveClient(client) {
  const resolved = client || getSupabaseClient();
  if (!resolved) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to your environment.');
  }
  return resolved;
}

function formatSupabaseError(error, fallbackMessage) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  if (code === '42501' || /row-level security|permission denied/i.test(message)) {
    return 'Permission denied. Sign in with an authorized administrator account.';
  }
  if (code === '23505' || /duplicate key/i.test(message)) {
    return 'A project with this slug already exists. Try a slightly different title.';
  }
  if (/jwt expired|invalid jwt|not authenticated/i.test(message)) {
    return 'Your administrator session expired. Please sign in again.';
  }
  return message || fallbackMessage;
}

export async function fetchPublishedProjects(clientOrOptions, maybeClient) {
  let projectType = null;
  let client = clientOrOptions;

  if (
    clientOrOptions
    && typeof clientOrOptions === 'object'
    && typeof clientOrOptions.from !== 'function'
  ) {
    projectType = clientOrOptions.projectType ? normalizeProjectType(clientOrOptions.projectType) : null;
    client = clientOrOptions.client || maybeClient;
  }

  const supabase = resolveClient(client);
  let query = supabase
    .from('projects')
    .select('*')
    .eq('status', 'published');

  if (projectType) {
    query = query.eq('project_type', projectType);
  }

  const { data, error } = await query
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(formatSupabaseError(error, 'Unable to load published projects.'));
  }

  const normalized = (data || []).map(normalizeProjectRecord).filter(Boolean);
  return filterPublishedProjects(normalized, projectType);
}

export async function fetchPublishedProjectsByType(projectType, client) {
  return fetchPublishedProjects({ projectType: normalizeProjectType(projectType) }, client);
}

export async function fetchPublishedProjectCounts(client) {
  const supabase = resolveClient(client);
  const { data, error } = await supabase
    .from('projects')
    .select('project_type')
    .eq('status', 'published');

  if (error) {
    throw new Error(formatSupabaseError(error, 'Unable to load project category counts.'));
  }

  const counts = {
    [PROJECT_TYPES.SOFTWARE_ENGINEERING]: 0,
    [PROJECT_TYPES.DATA_ANALYTICS]: 0,
    total: 0,
  };

  for (const row of data || []) {
    const type = normalizeProjectType(row?.project_type);
    counts[type] += 1;
    counts.total += 1;
  }

  return counts;
}

export async function fetchAllProjectsAdmin(client) {
  const supabase = resolveClient(client);
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(formatSupabaseError(error, 'Unable to load projects.'));
  }

  return sortProjects((data || []).map(normalizeProjectRecord).filter(Boolean));
}

export async function createProject(formInput, client) {
  const supabase = resolveClient(client);
  const validation = toProjectPayload(formInput);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Please fix the highlighted project fields.';
    const err = new Error(firstError);
    err.fieldErrors = validation.errors;
    throw err;
  }

  const insertAttempt = async (payload) => {
    return supabase.from('projects').insert([payload]).select('*').single();
  };

  let { data, error } = await insertAttempt(validation.payload);

  // Retry once with a unique suffix if the slug already exists.
  if (error && (error.code === '23505' || /duplicate key/i.test(error.message || ''))) {
    const uniqueSuffix = Date.now().toString(36).slice(-4);
    const retryPayload = {
      ...validation.payload,
      slug: `${validation.payload.slug}-${uniqueSuffix}`,
    };
    const retried = await insertAttempt(retryPayload);
    data = retried.data;
    error = retried.error;
  }

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to create project.'));
  }

  return normalizeProjectRecord(data);
}

export async function updateProject(projectId, formInput, client) {
  const supabase = resolveClient(client);
  if (!projectId) {
    throw new Error('Project ID is required to update a project.');
  }

  const validation = toProjectPayload(formInput);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Please fix the highlighted project fields.';
    const err = new Error(firstError);
    err.fieldErrors = validation.errors;
    throw err;
  }

  const { data, error } = await supabase
    .from('projects')
    .update(validation.payload)
    .eq('id', projectId)
    .select('*')
    .single();

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to update project.'));
  }

  return normalizeProjectRecord(data);
}

export async function patchProject(projectId, patch, client) {
  const supabase = resolveClient(client);
  if (!projectId) {
    throw new Error('Project ID is required.');
  }

  const allowedKeys = new Set(['status', 'is_featured', 'display_order', 'project_type']);
  const sanitized = {};
  for (const [key, value] of Object.entries(patch || {})) {
    if (!allowedKeys.has(key)) continue;
    if (key === 'status') {
      sanitized.status = value === 'published' ? 'published' : 'draft';
    } else if (key === 'is_featured') {
      sanitized.is_featured = Boolean(value);
    } else if (key === 'display_order') {
      sanitized.display_order = Math.max(0, Math.trunc(Number(value) || 0));
    } else if (key === 'project_type') {
      sanitized.project_type = normalizeProjectType(value);
    }
  }

  const { data, error } = await supabase
    .from('projects')
    .update(sanitized)
    .eq('id', projectId)
    .select('*')
    .single();

  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to update project state.'));
  }

  return normalizeProjectRecord(data);
}

export async function swapProjectDisplayOrder(projectA, projectB, client) {
  const supabase = resolveClient(client);
  const orderA = projectA.displayOrder;
  const orderB = projectB.displayOrder;

  const targetOrderForA = orderA === orderB ? orderB + 1 : orderB;
  const targetOrderForB = orderA === orderB ? orderA : orderA;

  const [resA, resB] = await Promise.all([
    supabase.from('projects').update({ display_order: targetOrderForA }).eq('id', projectA.id).select('*').single(),
    supabase.from('projects').update({ display_order: targetOrderForB }).eq('id', projectB.id).select('*').single(),
  ]);

  if (resA.error || resB.error) {
    throw new Error(formatSupabaseError(resA.error || resB.error, 'Unable to update display order.'));
  }

  return [normalizeProjectRecord(resA.data), normalizeProjectRecord(resB.data)];
}

export async function deleteProject(projectId, client) {
  const supabase = resolveClient(client);
  if (!projectId) {
    throw new Error('Project ID is required to delete a project.');
  }

  const { error } = await supabase.from('projects').delete().eq('id', projectId);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to delete project.'));
  }
  return true;
}

function getFileExtension(file) {
  const name = String(file?.name || '');
  if (name.includes('.')) {
    const ext = name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ext) return ext;
  }
  const mime = String(file?.type || '').toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/avif') return 'avif';
  return 'jpg';
}

export async function uploadProjectImage(file, folder = 'screenshots', client) {
  const check = validateImageFile(file);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const supabase = resolveClient(client);
  const safeFolder = String(folder || 'screenshots').replace(/[^a-z0-9/_-]/gi, '');
  const ext = getFileExtension(file);
  const randomPart = Math.random().toString(36).slice(2, 10);
  const filePath = `${safeFolder}/${Date.now()}-${randomPart}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(formatSupabaseError(uploadError, 'Failed to upload image.'));
  }

  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
  if (!data?.publicUrl) {
    throw new Error('Image uploaded, but public URL could not be resolved.');
  }

  return {
    path: filePath,
    publicUrl: data.publicUrl,
  };
}

export function extractStoragePathFromPublicUrl(publicUrl) {
  const marker = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
  const str = String(publicUrl || '');
  const idx = str.indexOf(marker);
  if (idx === -1) return null;
  const path = str.slice(idx + marker.length).split('?')[0];
  return path ? decodeURIComponent(path) : null;
}

export async function deleteProjectImageByUrl(publicUrl, client) {
  const path = extractStoragePathFromPublicUrl(publicUrl);
  if (!path) return false;
  const supabase = resolveClient(client);
  const { error } = await supabase.storage.from(STORAGE_BUCKET).remove([path]);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Failed to delete uploaded image.'));
  }
  return true;
}
