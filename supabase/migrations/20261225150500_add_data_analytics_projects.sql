-- ============================================================================
-- Migration: Add Dual-Category Support (Software Engineering & Data Analytics)
-- Non-destructive extension of public.projects preserving all existing rows,
-- IDs, content, constraints, indexes, and RLS policies.
-- ============================================================================

alter table public.projects
  add column if not exists project_type text not null default 'software_engineering',
  add column if not exists subtitle text not null default '',
  add column if not exists business_problem text not null default '',
  add column if not exists project_objectives text[] not null default '{}',
  add column if not exists dataset_information text not null default '',
  add column if not exists data_cleaning text not null default '',
  add column if not exists methodology text not null default '',
  add column if not exists key_metrics jsonb not null default '[]'::jsonb,
  add column if not exists key_findings jsonb not null default '[]'::jsonb,
  add column if not exists recommendations text[] not null default '{}',
  add column if not exists dashboard_url text not null default '',
  add column if not exists dashboard_embed_url text not null default '',
  add column if not exists enable_dashboard_embed boolean not null default false,
  add column if not exists case_study_url text not null default '';

-- Ensure any existing rows have the expected default type without modifying content.
update public.projects
set project_type = 'software_engineering'
where project_type is null or btrim(project_type) = '';

-- Add safe idempotent CHECK constraints for new columns.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'projects_project_type_check'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_project_type_check
      check (project_type in ('software_engineering', 'data_analytics'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'projects_subtitle_length_check'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_subtitle_length_check
      check (char_length(subtitle) <= 180);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'projects_business_problem_length_check'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_business_problem_length_check
      check (char_length(business_problem) <= 2000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'projects_dataset_information_length_check'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_dataset_information_length_check
      check (char_length(dataset_information) <= 2000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'projects_data_cleaning_length_check'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_data_cleaning_length_check
      check (char_length(data_cleaning) <= 2000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'projects_methodology_length_check'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_methodology_length_check
      check (char_length(methodology) <= 2000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'projects_key_metrics_array_check'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_key_metrics_array_check
      check (jsonb_typeof(key_metrics) = 'array');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'projects_key_findings_array_check'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_key_findings_array_check
      check (jsonb_typeof(key_findings) = 'array');
  end if;
end
$$;

-- Composite index optimized for dynamic category + publication + display order queries.
create index if not exists idx_projects_type_status_order
  on public.projects (project_type, status, display_order asc, created_at asc);
