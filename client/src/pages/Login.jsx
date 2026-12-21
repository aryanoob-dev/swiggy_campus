/**
 * Login.jsx
 * Combined Login and Register page with demo credential hints.
 * Redirects users back to their previous page (e.g. /cart) or /dashboard for owners.
 */

import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { PORTAL_HOME } from '../lib/status';

// One-click demo logins for judges (accounts come from seed.js + seed.sponsorship.js)
const DEMO_ACCOUNTS = [
  { label: 'Student organiser', email: 'student@campus.com' },
  { label: 'Restaurant (₹1k–5k budget)', email: 'owner5@campus.com' },
  { label: 'Swiggy verifier', email: 'verifier@campus.com' },
];

export default function Login() {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      let loggedInUser;
      if (mode === 'login') {
        loggedInUser = await login(email, password);
      } else {
        loggedInUser = await register({ name, email, phone, password });
      }

      goAfterLogin(loggedInUser);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function goAfterLogin(loggedInUser) {
    if (redirectTo && (loggedInUser.role === 'customer' || redirectTo.startsWith('/campus'))) {
      navigate(redirectTo, { replace: true });
    } else if (loggedInUser.role === 'restaurant') {
      navigate('/dashboard', { replace: true });
    } else if (loggedInUser.role === 'verifier') {
      navigate(PORTAL_HOME.verifier, { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  }

  async function handleDemoLogin(demoEmail) {
    setError('');
    setSubmitting(true);
    try {
      const loggedInUser = await login(demoEmail, 'password123');
      navigate(PORTAL_HOME[loggedInUser.role] || '/', { replace: true });
    } catch (err) {
      setError(`${err.message}. Did you run the sponsorship seed?`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <div className="auth-wrapper card">
        <div className="auth-tabs">
          <button
            type="button"
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Login
          </button>
          <button
            type="button"
            className={mode === 'register' ? 'active' : ''}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Register
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <div className="form-group">
                <label htmlFor="auth-name">Full Name</label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                />
              </div>

              <div className="form-group">
                <label htmlFor="auth-phone">Phone Number</label>
                <input
                  id="auth-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                />
              </div>
            </>
          )}

          <div className="form-group">
            <label htmlFor="auth-email">Campus Email</label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@campus.com"
            />
          </div>

          <div className="form-group">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="8 to 72 characters" minLength={8} maxLength={72}
            />
          </div>

          {mode === 'register' && (
            <p className="muted small-text">
              Sign-up creates a student account. Restaurants are added by the Swiggy Campus team.
            </p>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={submitting}
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
              ? 'Login'
              : 'Create Account'}
          </button>
        </form>

        <div className="demo-hint">
          <strong>Demo accounts</strong> (password: <code>password123</code>):
          <br />
          Student: <code>student@campus.com</code>
          <br />
          Owner (Biryani Junction): <code>owner1@campus.com</code>
        </div>
      </div>

      <aside className="demo-switcher card" aria-label="Demo mode">
        <strong>Demo · Campus Connect</strong>
        {DEMO_ACCOUNTS.map((account) => (
          <button
            key={account.email}
            type="button"
            className="btn btn-outline btn-sm"
            disabled={submitting}
            onClick={() => handleDemoLogin(account.email)}
          >
            {account.label}
          </button>
        ))}
      </aside>
    </div>
  );
}
