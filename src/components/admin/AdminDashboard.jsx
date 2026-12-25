import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChartNoAxesCombined, Code2, Eye } from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase';
import { signOutAdmin, verifyAdminSession } from '../../lib/adminAuth';
import {
  createProject,
  deleteProject,
  deleteProjectImageByUrl,
  fetchAllProjectsAdmin,
  patchProject,
  swapProjectDisplayOrder,
  updateProject,
} from '../../lib/projectsApi';
import {
  computeDashboardStats,
  getAllProjectTechnologies,
  getProjectMediaGallery,
  PROJECT_TYPES,
  sortProjects,
} from '../../lib/projectSchema';
import AdminLogin from './AdminLogin';
import ProjectForm from './ProjectForm';
import ProjectPreviewModal from './ProjectPreviewModal';
import './admin.css';

function formatDate(iso) {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function AdminDashboard() {
  const configured = isSupabaseConfigured();

  const [authState, setAuthState] = useState({
    loading: configured,
    isAdmin: false,
    user: null,
    error: '',
  });
  const [projects, setProjects] = useState([]);
  const [projectsFetchCount, setProjectsFetchCount] = useState(0);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [banner, setBanner] = useState({ type: '', text: '' });
  const [view, setView] = useState('list'); // 'list' | 'create' | 'edit'
  const [editingProject, setEditingProject] = useState(null);
  const [previewProject, setPreviewProject] = useState(null);
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'software_engineering' | 'data_analytics'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'published' | 'draft' | 'featured'
  const [searchQuery, setSearchQuery] = useState('');
  const [busyRowId, setBusyRowId] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  const refreshProjects = useCallback(async () => {
    setLoadingProjects(true);
    try {
      const list = await fetchAllProjectsAdmin();
      setProjects(list);
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load projects from Supabase.' });
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    if (!configured) return undefined;

    let active = true;
    const supabase = getSupabaseClient();

    const checkSession = async () => {
      try {
        const result = await verifyAdminSession(supabase);
        if (!active) return;
        if (result.authenticated && !result.isAdmin) {
          await signOutAdmin(supabase).catch(() => {});
        }
        setAuthState({
          loading: false,
          isAdmin: result.isAdmin,
          user: result.isAdmin ? result.user : null,
          error: result.isAdmin ? '' : result.error,
        });
      } catch (err) {
        if (!active) return;
        setAuthState({
          loading: false,
          isAdmin: false,
          user: null,
          error: err?.message || 'Unable to verify administrator session.',
        });
      }
    };

    checkSession();

    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setAuthState({ loading: false, isAdmin: false, user: null, error: '' });
        setProjects([]);
        setProjectsFetchCount(0);
        setView('list');
        setEditingProject(null);
        setPreviewProject(null);
        setPendingDeleteId('');
        setSearchQuery('');
        setTypeFilter('all');
        setStatusFilter('all');
        setBanner({ type: '', text: '' });
      } else if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        checkSession();
      }
    });

    return () => {
      active = false;
      subscription?.subscription?.unsubscribe();
    };
  }, [configured]);

  useEffect(() => {
    if (!authState.isAdmin) return undefined;
    let active = true;

    fetchAllProjectsAdmin()
      .then((list) => {
        if (!active) return;
        setProjects(list);
        setProjectsFetchCount((c) => c + 1);
      })
      .catch((err) => {
        if (!active) return;
        setBanner({ type: 'error', text: err?.message || 'Failed to load projects from Supabase.' });
        setProjectsFetchCount((c) => c + 1);
      });

    return () => {
      active = false;
    };
  }, [authState.isAdmin]);

  const stats = useMemo(() => computeDashboardStats(projects), [projects]);

  const defaultCreateType = typeFilter === PROJECT_TYPES.DATA_ANALYTICS
    ? PROJECT_TYPES.DATA_ANALYTICS
    : PROJECT_TYPES.SOFTWARE_ENGINEERING;

  const nextDisplayOrder = useMemo(() => {
    const matching = projects.filter((p) => p.projectType === defaultCreateType);
    if (matching.length === 0) return 1;
    return Math.max(...matching.map((p) => p.displayOrder || 0)) + 1;
  }, [projects, defaultCreateType]);

  const filteredProjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return projects.filter((project) => {
      if (typeFilter !== 'all' && project.projectType !== typeFilter) return false;
      if (statusFilter === 'published' && project.status !== 'published') return false;
      if (statusFilter === 'draft' && project.status !== 'draft') return false;
      if (statusFilter === 'featured' && !project.isFeatured) return false;
      if (!query) return true;
      const searchable = [
        project.title,
        project.subtitle,
        project.category,
        project.projectType,
        project.shortSummary,
        ...getAllProjectTechnologies(project),
      ].join(' ').toLowerCase();
      return searchable.includes(query);
    });
  }, [projects, searchQuery, statusFilter, typeFilter]);

  const handleAuthenticated = (user) => {
    setAuthState({ loading: false, isAdmin: true, user, error: '' });
    setBanner({ type: 'success', text: 'Signed in as portfolio administrator.' });
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOutAdmin();
      setAuthState({ loading: false, isAdmin: false, user: null, error: '' });
      setProjects([]);
      setProjectsFetchCount(0);
      setView('list');
      setEditingProject(null);
      setPreviewProject(null);
      setPendingDeleteId('');
      setSearchQuery('');
      setTypeFilter('all');
      setStatusFilter('all');
      setBanner({ type: '', text: '' });
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Failed to sign out.' });
    } finally {
      setLoggingOut(false);
    }
  };

  const handleSaveProject = async (formInput, existingId) => {
    let saved;
    if (existingId) {
      saved = await updateProject(existingId, formInput);
      setProjects((prev) => sortProjects(prev.map((item) => (item.id === saved.id ? saved : item))));
      setBanner({
        type: 'success',
        text: `Updated "${saved.title}" (${saved.status === 'published' ? 'Published' : 'Draft'}).`,
      });
    } else {
      saved = await createProject(formInput);
      setProjects((prev) => sortProjects([...prev, saved]));
      setBanner({
        type: 'success',
        text: `Created "${saved.title}" (${saved.status === 'published' ? 'Published' : 'Draft'}).`,
      });
    }

    if (typeFilter !== 'all' && saved.projectType !== typeFilter) {
      setTypeFilter(saved.projectType);
    }
    if (
      (statusFilter === 'published' && saved.status !== 'published')
      || (statusFilter === 'draft' && saved.status !== 'draft')
      || (statusFilter === 'featured' && !saved.isFeatured)
    ) {
      setStatusFilter('all');
    }
    setView('list');
    setEditingProject(null);
  };

  const handleToggleStatus = async (project) => {
    const nextStatus = project.status === 'published' ? 'draft' : 'published';
    setBusyRowId(project.id);
    setBanner({ type: '', text: '' });
    try {
      const updated = await patchProject(project.id, { status: nextStatus });
      setProjects((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setBanner({
        type: 'success',
        text: `"${updated.title}" is now ${nextStatus === 'published' ? 'published on your portfolio' : 'hidden as a draft'}.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Unable to change project visibility.' });
    } finally {
      setBusyRowId('');
    }
  };

  const handleToggleFeatured = async (project) => {
    setBusyRowId(project.id);
    setBanner({ type: '', text: '' });
    try {
      const updated = await patchProject(project.id, { is_featured: !project.isFeatured });
      setProjects((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setBanner({
        type: 'success',
        text: `"${updated.title}" ${updated.isFeatured ? 'marked as Featured' : 'set to Standard'}.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Unable to update featured status.' });
    } finally {
      setBusyRowId('');
    }
  };

  const handleMoveOrder = async (filteredIndex, direction) => {
    const targetIndex = filteredIndex + direction;
    if (targetIndex < 0 || targetIndex >= filteredProjects.length) return;
    const projectA = filteredProjects[filteredIndex];
    const projectB = filteredProjects[targetIndex];
    const [earlier, later] = direction < 0 ? [projectB, projectA] : [projectA, projectB];
    setBusyRowId(projectA.id);
    setBanner({ type: '', text: '' });

    try {
      const [updatedEarlier, updatedLater] = await swapProjectDisplayOrder(earlier, later);
      setProjects((prev) =>
        sortProjects(
          prev.map((item) =>
            item.id === updatedEarlier.id ? updatedEarlier : item.id === updatedLater.id ? updatedLater : item
          )
        )
      );
      setBanner({ type: 'success', text: `Updated display order for "${projectA.title}".` });
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Unable to reorder projects.' });
    } finally {
      setBusyRowId('');
    }
  };

  const handleConfirmDelete = async (project) => {
    setBusyRowId(project.id);
    setBanner({ type: '', text: '' });
    try {
      await deleteProject(project.id);
      const remainingProjects = projects.filter((item) => item.id !== project.id);
      setProjects(remainingProjects);
      setPendingDeleteId('');
      setBanner({ type: 'success', text: `Deleted "${project.title}" from Supabase.` });

      const remainingUrls = new Set(remainingProjects.flatMap((item) => getProjectMediaGallery(item)));
      const orphanUrls = getProjectMediaGallery(project).filter((url) => !remainingUrls.has(url));
      if (orphanUrls.length > 0) {
        await Promise.allSettled(orphanUrls.map((url) => deleteProjectImageByUrl(url)));
      }
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Failed to delete project.' });
    } finally {
      setBusyRowId('');
    }
  };

  if (!configured) {
    return (
      <main className="admin-auth-shell">
        <div className="admin-auth-card admin-setup-card">
          <div className="admin-auth-header">
            <span className="admin-badge">
              <i className="bx bx-cog" aria-hidden="true" />
              Supabase Setup Required
            </span>
            <h1>Connect <span>Supabase</span></h1>
            <p>
              The Admin Dashboard is locked until Supabase environment variables are configured. Authentication and
              project data are enforced server-side with Supabase Auth and Row Level Security.
            </p>
          </div>
          <ol className="admin-setup-steps">
            <li>Copy <code>.env.example</code> to <code>.env.local</code> and add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (or <code>VITE_SUPABASE_ANON_KEY</code>).</li>
            <li>Run <code>supabase/schema.sql</code> in your Supabase SQL Editor to create tables, RLS policies, and the <code>project-media</code> storage bucket.</li>
            <li>Disable public signups in Supabase Authentication, create your single admin user, and run <code>supabase/register-admin.sql</code> to insert that user into <code>public.admin_users</code>.</li>
            <li>Run <code>supabase/seed.sql</code> to migrate your existing 5 verified projects, then restart the Vite dev server.</li>
          </ol>
          <a href="/" className="admin-btn admin-btn--secondary admin-btn--full">
            <i className="bx bx-left-arrow-alt" aria-hidden="true" />
            Return to Public Portfolio
          </a>
        </div>
      </main>
    );
  }

  if (authState.loading) {
    return (
      <main className="admin-auth-shell">
        <div className="admin-loading-box" role="status" aria-live="polite">
          <i className="bx bx-loader-alt bx-spin" aria-hidden="true" />
          <p>Verifying administrator session...</p>
        </div>
      </main>
    );
  }

  if (!authState.isAdmin) {
    return <AdminLogin onAuthenticated={handleAuthenticated} initialError={authState.error} />;
  }

  const isLoadingList = loadingProjects || (authState.isAdmin && projectsFetchCount === 0);
  const canReorder = statusFilter === 'all' && !searchQuery.trim();

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="admin-topbar-brand">
          <a href="/" className="admin-brand-logo">Portfolio<span>.</span></a>
          <span className="admin-topbar-pill">Admin Console</span>
        </div>

        <div className="admin-topbar-actions">
          <span className="admin-user-pill" title={authState.user?.email || ''}>
            <i className="bx bxs-user-check" aria-hidden="true" />
            <span>{authState.user?.email}</span>
          </span>
          <a href="/" className="admin-btn admin-btn--ghost">
            <i className="bx bx-link-external" aria-hidden="true" />
            Public Site
          </a>
          {view === 'list' && (
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => {
                setEditingProject(null);
                setView('create');
                setBanner({ type: '', text: '' });
              }}
            >
              <i className="bx bx-plus" aria-hidden="true" />
              Add Project
            </button>
          )}
          <button
            type="button"
            className="admin-btn admin-btn--secondary"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            <i className="bx bx-log-out" aria-hidden="true" />
            {loggingOut ? 'Signing Out...' : 'Logout'}
          </button>
        </div>
      </header>

      <main className="admin-main">
        {banner.text && (
          <div
            className={`admin-alert ${banner.type === 'error' ? 'admin-alert--error' : 'admin-alert--success'}`}
            role={banner.type === 'error' ? 'alert' : 'status'}
          >
            <i className={banner.type === 'error' ? 'bx bx-error-circle' : 'bx bx-check-circle'} aria-hidden="true" />
            <span>{banner.text}</span>
            <button
              type="button"
              className="admin-alert-dismiss"
              onClick={() => setBanner({ type: '', text: '' })}
              aria-label="Dismiss notification"
            >
              <i className="bx bx-x" aria-hidden="true" />
            </button>
          </div>
        )}

        <section className="admin-stats-grid admin-stats-grid--six" aria-label="Portfolio project statistics">
          <article className="admin-stat-card">
            <span className="admin-stat-label">Total Projects</span>
            <strong className="admin-stat-value">{stats.total}</strong>
          </article>
          <article className="admin-stat-card admin-stat-card--accent">
            <span className="admin-stat-label">Published</span>
            <strong className="admin-stat-value">{stats.published}</strong>
          </article>
          <article className="admin-stat-card">
            <span className="admin-stat-label">Drafts</span>
            <strong className="admin-stat-value">{stats.drafts}</strong>
          </article>
          <article className="admin-stat-card">
            <span className="admin-stat-label">Featured</span>
            <strong className="admin-stat-value">{stats.featured}</strong>
          </article>
          <article className="admin-stat-card">
            <span className="admin-stat-label">Software Eng.</span>
            <strong className="admin-stat-value">{stats.softwareEngineering}</strong>
          </article>
          <article className="admin-stat-card">
            <span className="admin-stat-label">Data Analytics</span>
            <strong className="admin-stat-value">{stats.dataAnalytics}</strong>
          </article>
        </section>

        {view === 'create' || view === 'edit' ? (
          <ProjectForm
            key={view === 'edit' ? editingProject?.id || 'edit' : `create-${defaultCreateType}`}
            project={view === 'edit' ? editingProject : null}
            defaultProjectType={defaultCreateType}
            nextDisplayOrder={nextDisplayOrder}
            onSave={handleSaveProject}
            onCancel={() => {
              setView('list');
              setEditingProject(null);
            }}
          />
        ) : (
          <section className="admin-panel" aria-labelledby="manage-projects-heading">
            <div className="admin-panel-header">
              <div>
                <span className="admin-eyebrow">Unified Supabase CMS</span>
                <h1 id="manage-projects-heading">Manage Projects</h1>
              </div>

              <div className="admin-toolbar">
                <div className="admin-filter-tabs" role="tablist" aria-label="Filter by project category">
                  {[
                    ['all', `All Projects (${stats.total})`],
                    [PROJECT_TYPES.SOFTWARE_ENGINEERING, `Software Engineering (${stats.softwareEngineering})`],
                    [PROJECT_TYPES.DATA_ANALYTICS, `Data Analytics (${stats.dataAnalytics})`],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={typeFilter === key}
                      className={`admin-filter-tab${typeFilter === key ? ' is-active' : ''}`}
                      onClick={() => setTypeFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="admin-subtoolbar">
              <div className="admin-filter-tabs" role="tablist" aria-label="Filter by publication status">
                {[
                  ['all', `All Status (${stats.total})`],
                  ['published', `Published (${stats.published})`],
                  ['draft', `Drafts (${stats.drafts})`],
                  ['featured', `Featured (${stats.featured})`],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === key}
                    className={`admin-filter-tab${statusFilter === key ? ' is-active' : ''}`}
                    onClick={() => setStatusFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="admin-toolbar">
                <div className="admin-search-box">
                  <i className="bx bx-search" aria-hidden="true" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title, category, or tech..."
                    aria-label="Search projects"
                  />
                </div>

                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={refreshProjects}
                  disabled={isLoadingList}
                  aria-label="Refresh projects"
                  title="Refresh from Supabase"
                >
                  <i className={`bx bx-refresh${isLoadingList ? ' bx-spin' : ''}`} aria-hidden="true" />
                </button>
              </div>
            </div>

            {!canReorder && projects.length > 1 && (
              <p className="admin-field-hint admin-reorder-note">
                Clear status filters and search to reorder project display sequence.
              </p>
            )}

            {isLoadingList ? (
              <div className="admin-empty-state" role="status">
                <i className="bx bx-loader-alt bx-spin" aria-hidden="true" />
                <p>Loading projects from Supabase...</p>
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="admin-empty-state">
                <i className="bx bx-folder-open" aria-hidden="true" />
                <p>
                  {projects.length === 0
                    ? 'No projects in Supabase yet. Add your first project or run supabase/seed.sql.'
                    : typeFilter === PROJECT_TYPES.DATA_ANALYTICS && stats.dataAnalytics === 0
                      ? 'No Data Analytics projects yet. Click Add Project to create your first Power BI, SQL, or Excel analytics project.'
                      : 'No projects match the current filter.'}
                </p>
                {(projects.length === 0 || (typeFilter === PROJECT_TYPES.DATA_ANALYTICS && stats.dataAnalytics === 0)) && (
                  <button
                    type="button"
                    className="admin-btn admin-btn--primary"
                    onClick={() => {
                      setEditingProject(null);
                      setView('create');
                    }}
                  >
                    <i className="bx bx-plus" aria-hidden="true" />
                    {typeFilter === PROJECT_TYPES.DATA_ANALYTICS
                      ? 'Add First Data Analytics Project'
                      : 'Create First Project'}
                  </button>
                )}
              </div>
            ) : (
              <div className="admin-project-list">
                {filteredProjects.map((project, idx) => {
                  const isBusy = busyRowId === project.id;
                  const isAnalytics = project.projectType === PROJECT_TYPES.DATA_ANALYTICS;
                  const techCount = getAllProjectTechnologies(project).length;
                  const confirmOpen = pendingDeleteId === project.id;

                  return (
                    <article key={project.id} className="admin-project-row">
                      <div className="admin-project-media">
                        <span className="admin-order-chip">#{String(project.displayOrder).padStart(2, '0')}</span>
                        {project.thumbnailUrl ? (
                          <img src={project.thumbnailUrl} alt={`${project.title} thumbnail`} loading="lazy" />
                        ) : (
                          <div className="admin-thumb-placeholder">
                            <i className="bx bx-image" aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      <div className="admin-project-meta">
                        <div className="admin-project-topline">
                          <span className={`admin-type-pill admin-type-pill--${project.projectType}`}>
                            {isAnalytics
                              ? <ChartNoAxesCombined size={12} aria-hidden="true" />
                              : <Code2 size={12} aria-hidden="true" />}
                            {isAnalytics ? 'Data Analytics' : 'Software Engineering'}
                          </span>
                          <span className={`admin-status-pill admin-status-pill--${project.status}`}>
                            {project.status === 'published' ? 'Published' : 'Draft'}
                          </span>
                          {project.isFeatured && (
                            <span className="admin-featured-pill">
                              <i className="bx bxs-star" aria-hidden="true" />
                              Featured
                            </span>
                          )}
                          <span className="admin-category-label">{project.category}</span>
                        </div>

                        <h2>{project.title}</h2>
                        <p className="admin-project-summary">{project.shortSummary}</p>

                        <div className="admin-project-submeta">
                          <span>{techCount} tech {techCount === 1 ? 'badge' : 'badges'}</span>
                          {isAnalytics ? (
                            <>
                              <span>{project.keyMetrics.length} KPIs</span>
                              <span>{project.keyFindings.length} findings</span>
                            </>
                          ) : (
                            <span>{project.keyFeatures.length} features</span>
                          )}
                          <span>Updated {formatDate(project.updatedAt)}</span>
                          {project.githubUrl && (
                            <a href={project.githubUrl} target="_blank" rel="noreferrer">
                              GitHub ↗
                            </a>
                          )}
                          {isAnalytics && project.dashboardUrl && (
                            <a href={project.dashboardUrl} target="_blank" rel="noreferrer">
                              Dashboard ↗
                            </a>
                          )}
                          {!isAnalytics && project.liveDemoUrl && (
                            <a href={project.liveDemoUrl} target="_blank" rel="noreferrer">
                              Live Demo ↗
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="admin-project-actions">
                        <div className="admin-order-controls" aria-label={`Reorder ${project.title}`}>
                          <button
                            type="button"
                            className="admin-icon-btn"
                            disabled={!canReorder || idx === 0 || isBusy}
                            onClick={() => handleMoveOrder(idx, -1)}
                            aria-label={`Move ${project.title} earlier`}
                            title="Move earlier"
                          >
                            <i className="bx bx-chevron-up" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn"
                            disabled={!canReorder || idx === filteredProjects.length - 1 || isBusy}
                            onClick={() => handleMoveOrder(idx, 1)}
                            aria-label={`Move ${project.title} later`}
                            title="Move later"
                          >
                            <i className="bx bx-chevron-down" aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          className="admin-btn admin-btn--ghost admin-btn--sm"
                          disabled={isBusy}
                          onClick={() => setPreviewProject(project)}
                        >
                          <Eye size={15} aria-hidden="true" />
                          Preview
                        </button>

                        <button
                          type="button"
                          className="admin-btn admin-btn--secondary admin-btn--sm"
                          disabled={isBusy}
                          onClick={() => handleToggleStatus(project)}
                        >
                          <i className={project.status === 'published' ? 'bx bx-hide' : 'bx bx-globe'} aria-hidden="true" />
                          {project.status === 'published' ? 'Unpublish' : 'Publish'}
                        </button>

                        <button
                          type="button"
                          className={`admin-btn admin-btn--sm ${project.isFeatured ? 'admin-btn--featured' : 'admin-btn--ghost'}`}
                          disabled={isBusy}
                          onClick={() => handleToggleFeatured(project)}
                          aria-pressed={project.isFeatured}
                        >
                          <i className={project.isFeatured ? 'bx bxs-star' : 'bx bx-star'} aria-hidden="true" />
                          {project.isFeatured ? 'Featured' : 'Feature'}
                        </button>

                        <button
                          type="button"
                          className="admin-btn admin-btn--ghost admin-btn--sm"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingProject(project);
                            setView('edit');
                            setPendingDeleteId('');
                            setBanner({ type: '', text: '' });
                          }}
                        >
                          <i className="bx bx-edit-alt" aria-hidden="true" />
                          Edit
                        </button>

                        {confirmOpen ? (
                          <div className="admin-delete-confirm" role="group" aria-label={`Confirm deleting ${project.title}`}>
                            <button
                              type="button"
                              className="admin-btn admin-btn--danger admin-btn--sm"
                              disabled={isBusy}
                              onClick={() => handleConfirmDelete(project)}
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              className="admin-btn admin-btn--ghost admin-btn--sm"
                              disabled={isBusy}
                              onClick={() => setPendingDeleteId('')}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="admin-icon-btn admin-icon-btn--danger"
                            disabled={isBusy}
                            onClick={() => setPendingDeleteId(project.id)}
                            aria-label={`Delete ${project.title}`}
                            title="Delete project"
                          >
                            <i className="bx bx-trash" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {previewProject && (
        <ProjectPreviewModal
          project={previewProject}
          onClose={() => setPreviewProject(null)}
        />
      )}
    </div>
  );
}
