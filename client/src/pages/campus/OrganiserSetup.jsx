/**
 * OrganiserSetup.jsx
 * Student organiser profile (/campus/student/profile): pick or add a college, club name, bio.
 * A newly added college stays "Pending" until a Swiggy verifier approves it.
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { request } from '../../api';
import useApi from '../../lib/useApi';
import CampusNav from '../../components/CampusNav';
import { Button, Card, ErrorState, Field, Skeleton, useToast } from '../../components/ui';

export default function OrganiserSetup() {
  const me = useApi('/sponsorship/me');
  const colleges = useApi('/colleges');
  const [form, setForm] = useState({ collegeId: '', clubName: '', bio: '' });
  const [newCollege, setNewCollege] = useState(null); // { name, city } while adding one
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    const p = me.data?.organiserProfile;
    if (p) setForm({ collegeId: String(p.college_id), clubName: p.club_name, bio: p.bio || '' });
  }, [me.data]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      let collegeId = form.collegeId;
      if (newCollege) {
        const created = await request('/colleges', { method: 'POST', body: JSON.stringify(newCollege) });
        collegeId = created.id;
      }
      await request('/sponsorship/organiser-profile', {
        method: 'POST',
        body: JSON.stringify({ ...form, collegeId: Number(collegeId) }),
      });
      toast('Organiser profile saved');
      navigate('/campus/student');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (me.loading || colleges.loading) return <div className="container campus-page"><Card><Skeleton /></Card></div>;
  if (me.error || colleges.error) {
    return (
      <div className="container campus-page">
        <Card><ErrorState message={me.error || colleges.error} onRetry={() => { me.reload(); colleges.reload(); }} /></Card>
      </div>
    );
  }

  return (
    <div className="container campus-page narrow">
      <CampusNav />
      <header className="campus-head">
        <p className="eyebrow">Step 1 · Organiser profile</p>
        <h1>Tell sponsors who you are</h1>
      </header>

      <Card as="form" onSubmit={handleSubmit}>
        {error && <div className="alert-error" role="alert">{error}</div>}

        {newCollege ? (
          <fieldset className="subform">
            <legend>Add your college</legend>
            <Field label="College name" required value={newCollege.name}
              onChange={(e) => setNewCollege((c) => ({ ...c, name: e.target.value }))} />
            <Field label="City" required value={newCollege.city}
              onChange={(e) => setNewCollege((c) => ({ ...c, city: e.target.value }))} />
            <p className="field-hint">A Swiggy reviewer verifies new colleges before your events go live.</p>
            <Button variant="ghost" size="sm" onClick={() => setNewCollege(null)}>Choose from the list instead</Button>
          </fieldset>
        ) : (
          <>
            <Field as="select" label="College" required value={form.collegeId} onChange={set('collegeId')}>
              <option value="">Select your college</option>
              {colleges.data.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}, {c.city}{c.verification_status !== 'VERIFIED' ? ' (pending verification)' : ''}
                </option>
              ))}
            </Field>
            <Button variant="ghost" size="sm" onClick={() => setNewCollege({ name: '', city: '' })}>
              My college isn't listed
            </Button>
          </>
        )}

        <Field label="Club or committee name" required value={form.clubName} onChange={set('clubName')}
          placeholder="e.g. Cultural Committee" />
        <Field as="textarea" label="About your club" rows={3} value={form.bio} onChange={set('bio')}
          hint="Past events, how many people usually attend, anything sponsors should know." />

        <Button type="submit" loading={saving}>Save profile</Button>
      </Card>
    </div>
  );
}
