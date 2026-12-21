/**
 * CampusNav.jsx
 * Sub-navigation for the Campus Connect portals, chosen by the user's role.
 */

import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../AuthContext';

const LINKS = {
  customer: [
    ['/campus/student', 'Dashboard'],
    ['/campus/student/events/new', 'Create event'],
    ['/campus/sponsors', 'Find sponsors'],
    ['/campus/proposals', 'Proposals'],
    ['/campus/agreements', 'Agreements'],
    ['/campus/results', 'Results'],
  ],
  restaurant: [
    ['/campus/restaurant', 'Dashboard'],
    ['/campus/events', 'Event marketplace'],
    ['/campus/proposals', 'Proposals'],
    ['/campus/agreements', 'Agreements'],
    ['/campus/results', 'Analytics'],
    ['/campus/restaurant/budget', 'Budget & goals'],
  ],
  verifier: [['/campus/verify', 'Verification queue']],
};

export default function CampusNav() {
  const { user } = useAuth();
  return (
    <nav className="campus-nav" aria-label="Campus Connect">
      {(LINKS[user?.role] || []).map(([to, label]) => (
        <NavLink key={to} to={to} end className={({ isActive }) => (isActive ? 'active' : '')}>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
