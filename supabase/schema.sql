-- ============================================================================
-- Portfolio Dynamic Projects Schema, Admin Authorization, RLS & Storage
-- Hardened for Supabase Security & Performance Advisors:
--   - private.is_admin() lives in non-exposed `private` schema (not Data API)
--   - (select ...) InitPlan wrappers avoid per-row auth.uid() re-evaluation
--   - Single SELECT policy on public.projects avoids multiple_permissive_policies
--   - Explicit search_path = '' on all functions avoids mutable search_path warnings
--   - Explicit role GRANTs ensure Data API access regardless of default privileges
-- ============================================================================

create schema if not exists private;

-- ----------------------------------------------------------------------------
-- 1. Authorized Administrator Registry
-- Only auth.users listed here can read drafts, create, edit, delete projects,
-- or upload/delete media in the project-media bucket.
-- ----------------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text unique not null,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

revoke all on table public.admin_users from public, anon, authenticated;
grant select on table public.admin_users to authenticated;

drop policy if exists "Authenticated user can verify own admin membership" on public.admin_users;
create policy "Authenticated user can verify own admin membership"
  on public.admin_users
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Security-definer helper in non-exposed `private` schema used inside RLS policies.
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = (select auth.uid())
  );
$$;

revoke all on schema private from public;
grant usage on schema private to anon, authenticated;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Projects Table
-- ----------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  project_type text not null default 'software_engineering' check (project_type in ('software_engineering', 'data_analytics')),
  title text not null check (char_length(btrim(title)) between 1 and 140),
  subtitle text not null default '' check (char_length(subtitle) <= 180),
  category text not null check (char_length(btrim(category)) between 1 and 80),
  short_summary text not null default '' check (char_length(short_summary) <= 320),
  detailed_description text not null default '' check (char_length(detailed_description) <= 4000),
  thumbnail_url text not null default '',
  screenshots jsonb not null default '[]'::jsonb check (jsonb_typeof(screenshots) = 'array'),
  key_features text[] not null default '{}',
  frontend_tech text[] not null default '{}',
  backend_tech text[] not null default '{}',
  database_tech text[] not null default '{}',
  tools_apis text[] not null default '{}',
  github_url text not null default '',
  live_demo_url text not null default '',
  business_problem text not null default '' check (char_length(business_problem) <= 2000),
  project_objectives text[] not null default '{}',
  dataset_information text not null default '' check (char_length(dataset_information) <= 2000),
  data_cleaning text not null default '' check (char_length(data_cleaning) <= 2000),
  methodology text not null default '' check (char_length(methodology) <= 2000),
  key_metrics jsonb not null default '[]'::jsonb check (jsonb_typeof(key_metrics) = 'array'),
  key_findings jsonb not null default '[]'::jsonb check (jsonb_typeof(key_findings) = 'array'),
  recommendations text[] not null default '{}',
  dashboard_url text not null default '',
  dashboard_embed_url text not null default '',
  enable_dashboard_embed boolean not null default false,
  case_study_url text not null default '',
  is_featured boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_public_order
  on public.projects (status, display_order asc, created_at asc);

create index if not exists idx_projects_type_status_order
  on public.projects (project_type, status, display_order asc, created_at asc);

create index if not exists idx_projects_featured_order
  on public.projects (is_featured, display_order asc);

create or replace function public.set_projects_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row
  execute function public.set_projects_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Projects Row Level Security (RLS) & Explicit Data API Grants
-- Public visitors ONLY ever read rows where status = 'published'.
-- Drafts and all mutations require (select private.is_admin()).
-- ----------------------------------------------------------------------------
alter table public.projects enable row level security;

revoke all on table public.projects from public, anon, authenticated;
grant select on table public.projects to anon, authenticated;
grant insert, update, delete on table public.projects to authenticated;

drop policy if exists "Public can read published projects" on public.projects;
drop policy if exists "Admin can read all projects including drafts" on public.projects;
drop policy if exists "Published projects are public and admin can read all" on public.projects;
create policy "Published projects are public and admin can read all"
  on public.projects
  for select
  to anon, authenticated
  using (status = 'published' or (select private.is_admin()));

drop policy if exists "Admin can insert projects" on public.projects;
create policy "Admin can insert projects"
  on public.projects
  for insert
  to authenticated
  with check ((select private.is_admin()));

drop policy if exists "Admin can update projects" on public.projects;
create policy "Admin can update projects"
  on public.projects
  for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "Admin can delete projects" on public.projects;
create policy "Admin can delete projects"
  on public.projects
  for delete
  to authenticated
  using ((select private.is_admin()));

-- ----------------------------------------------------------------------------
-- 4. Supabase Storage Bucket & Policies (project-media)
-- Public read for rendering screenshots; admin-only upload, update, delete.
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-media',
  'project-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view project media" on storage.objects;
create policy "Public can view project media"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'project-media');

drop policy if exists "Admin can upload project media" on storage.objects;
create policy "Admin can upload project media"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'project-media' and (select private.is_admin()));

drop policy if exists "Admin can update project media" on storage.objects;
create policy "Admin can update project media"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'project-media' and (select private.is_admin()))
  with check (bucket_id = 'project-media' and (select private.is_admin()));

drop policy if exists "Admin can delete project media" on storage.objects;
create policy "Admin can delete project media"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'project-media' and (select private.is_admin()));
