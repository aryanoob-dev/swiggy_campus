/**
 * Header.jsx
 * Sticky navigation bar with brand logo, editable campus delivery location chip,
 * cart badge link, and login/orders/dashboard actions.
 */

import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { useCart } from '../CartContext';
import { PORTAL_HOME } from '../lib/status';
import NotificationBell from './NotificationBell';

export default function Header() {
  const { user, isAuthenticated, logout } = useAuth();
  const { itemCount, deliveryPlace, setDeliveryPlace } = useCart();
  const [editingLocation, setEditingLocation] = useState(false);
  const [draftLocation, setDraftLocation] = useState(deliveryPlace);
  const navigate = useNavigate();

  function handleSaveLocation(e) {
    e.preventDefault();
    const trimmed = draftLocation.trim();
    if (trimmed) {
      setDeliveryPlace(trimmed);
    } else {
      setDraftLocation(deliveryPlace);
    }
    setEditingLocation(false);
  }

  function handleLogout() {
    logout();
    navigate('/');
  }

  return (
    <header className="header">
      <div className="container header-inner">
        <Link to="/" className="brand">
          <span className="brand-badge">🍽️</span>
          <span className="brand-text">
            Swiggy <span>Campus</span>
          </span>
        </Link>

        {editingLocation ? (
          <form className="location-edit-form" onSubmit={handleSaveLocation}>
            <input
              type="text"
              value={draftLocation}
              onChange={(e) => setDraftLocation(e.target.value)}
              placeholder="Hostel, Block, Room"
              autoFocus
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Save
            </button>
          </form>
        ) : (
          <button
            type="button"
            className="location-chip"
            title="Click to update campus delivery spot"
            onClick={() => {
              setDraftLocation(deliveryPlace);
              setEditingLocation(true);
            }}
          >
            <span>📍</span>
            <strong>{deliveryPlace}</strong>
          </button>
        )}

        <nav className="header-nav">
          <Link to={isAuthenticated ? PORTAL_HOME[user.role] : '/campus/student'} className="nav-link">
            {isAuthenticated && user.role === 'verifier' ? 'Verification Queue' : 'Campus Connect'}
          </Link>
          {isAuthenticated && user.role === 'verifier' ? null : isAuthenticated && user.role === 'restaurant' ? (
            <Link to="/dashboard" className="nav-link">
              Dashboard
            </Link>
          ) : (
            <>
              {isAuthenticated && (
                <Link to="/orders" className="nav-link">
                  My Orders
                </Link>
              )}
              <Link to="/cart" className="nav-link">
                <span>🛒 Cart</span>
                {itemCount > 0 && <span className="cart-badge">{itemCount}</span>}
              </Link>
            </>
          )}

          {isAuthenticated && <NotificationBell key={user.id} />}
          {isAuthenticated ? (
            <div className="user-pill">
              <span>Hi, {user.name.split(' ')[0]}</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleLogout}
              >
                Logout
              </button>
            </div>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm">
              Login
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
