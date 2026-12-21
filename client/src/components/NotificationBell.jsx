/**
 * NotificationBell.jsx
 * Header bell with unread count and dropdown. Polls every 30 seconds (lighter than the
 * 5 s order polling, since it is on every page).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { request } from '../api';

const POLL_MS = 30000;

const ago = (iso) => {
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / 1440)} d ago`;
};

export default function NotificationBell() {
  const [data, setData] = useState({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const navigate = useNavigate();

  const load = useCallback(() => {
    request('/notifications').then(setData).catch(() => {}); // keep the last list on transient errors
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => wrapRef.current && !wrapRef.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function openItem(n) {
    setOpen(false);
    if (!n.is_read) await request(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
    load();
    if (n.link) navigate(n.link);
  }

  async function readAll() {
    await request('/notifications/read-all', { method: 'POST' }).catch(() => {});
    load();
  }

  return (
    <div className="bell" ref={wrapRef}>
      <button type="button" className="bell-btn" aria-expanded={open} aria-haspopup="true"
        aria-label={`Notifications, ${data.unread} unread`} onClick={() => { setOpen((o) => !o); if (!open) load(); }}>
        <span aria-hidden="true">🔔</span>
        {data.unread > 0 && <span className="bell-badge" aria-hidden="true">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="region" aria-label="Notifications">
          <div className="bell-head">
            <strong>Notifications</strong>
            {data.unread > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={readAll}>Mark all read</button>}
          </div>
          {data.items.length === 0 ? (
            <p className="muted bell-empty">You're all caught up.</p>
          ) : (
            <ul>
              {data.items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={n.is_read ? '' : 'unread'} onClick={() => openItem(n)}>
                    <span className="bell-title">{n.title}</span>
                    {n.body && <span className="bell-body">{n.body}</span>}
                    <small className="muted">{ago(n.created_at)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
