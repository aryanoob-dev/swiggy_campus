/**
 * RequireRole.jsx
 * Route guard: logged-out users go to /login (and come back after), users with the
 * wrong role go to their own Campus Connect portal.
 */

import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { PORTAL_HOME } from '../lib/status';

export default function RequireRole({ roles, children }) {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  if (!roles.includes(user.role)) {
    return <Navigate to={PORTAL_HOME[user.role] || '/'} replace />;
  }
  return children;
}
