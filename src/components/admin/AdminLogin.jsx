import { useState } from 'react';
import { signInAdmin } from '../../lib/adminAuth';

export default function AdminLogin({ onAuthenticated, initialError = '' }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const displayError = error === null ? initialError : error;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const result = await signInAdmin(email, password);
      onAuthenticated(result.user);
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Verify your administrator credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="admin-auth-shell">
      <div className="admin-auth-card">
        <div className="admin-auth-header">
          <span className="admin-badge">
            <i className="bx bxs-shield-alt-2" aria-hidden="true" />
            Private Administrator Portal
          </span>
          <h1>Portfolio <span>Admin</span></h1>
          <p>Sign in with your authorized administrator account to manage portfolio projects and screenshots.</p>
        </div>

        {displayError && (
          <div className="admin-alert admin-alert--error" role="alert">
            <i className="bx bx-error-circle" aria-hidden="true" />
            <span>{displayError}</span>
          </div>
        )}

        <form className="admin-auth-form" onSubmit={handleSubmit} noValidate>
          <div className="admin-field">
            <label htmlFor="admin-email">Administrator Email</label>
            <input
              id="admin-email"
              type="email"
              name="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@yourdomain.com"
              disabled={submitting}
            />
          </div>

          <div className="admin-field">
            <label htmlFor="admin-password">Password</label>
            <div className="admin-password-wrap">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter administrator password"
                disabled={submitting}
              />
              <button
                type="button"
                className="admin-icon-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                disabled={submitting}
              >
                <i className={showPassword ? 'bx bx-hide' : 'bx bx-show'} aria-hidden="true" />
              </button>
            </div>
          </div>

          <button type="submit" className="admin-btn admin-btn--primary admin-btn--full" disabled={submitting}>
            {submitting ? 'Verifying Credentials...' : 'Sign In to Dashboard'}
          </button>
        </form>

        <div className="admin-auth-footer">
          <p className="admin-security-note">
            Public registration is disabled. Access is enforced by Supabase Authentication and PostgreSQL Row Level Security.
          </p>
          <a href="/" className="admin-back-link">
            <i className="bx bx-left-arrow-alt" aria-hidden="true" />
            Back to Portfolio
          </a>
        </div>
      </div>
    </main>
  );
}
