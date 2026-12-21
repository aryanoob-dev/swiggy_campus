/**
 * api.js
 * Lightweight fetch wrapper for calling the Swiggy Campus backend API.
 * Automatically attaches the stored JWT token and throws clean errors on failure.
 */

// Set VITE_API_URL at build time (docker uses /api behind nginx); the default is for local development.
export const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const AUTH_STORAGE_KEY = 'swiggy_campus_auth';

export async function request(path, options = {}) {
  let token = null;
  try {
    const saved = localStorage.getItem(AUTH_STORAGE_KEY);
    if (saved) {
      token = JSON.parse(saved).token || null;
    }
  } catch {
    token = null;
  }

  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = (data && data.error) || `Request failed (${response.status})`;
    throw new Error(message);
  }

  return data;
}
