import React, { useEffect, useState } from 'react';
import JobList from './screens/JobList.jsx';
import Job from './screens/Job.jsx';
import Catalog from './screens/Catalog.jsx';
import Settings from './screens/Settings.jsx';
import { useSyncStatus, syncNow, signIn } from './sync.js';

// Tiny hash router: #/  #/job/<id>  #/catalog  #/settings
function useRoute() {
  const read = () => (location.hash.replace(/^#/, '') || '/').split('/').filter(Boolean);
  const [parts, setParts] = useState(read);
  useEffect(() => {
    const on = () => setParts(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

const C_ARC = 'M35.49 14.36A15 15 0 1 0 35.49 33.64';

// The Cadence Beat monogram: a C with a warm dot in its opening, on a Dusk tile.
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="12" fill="#3d3468" />
      <g transform="translate(5 5) scale(0.8)">
        <path d={C_ARC} fill="none" stroke="#4fd6c8" strokeWidth="6" strokeLinecap="round" />
        <circle cx="36" cy="24" r="3.4" fill="#f7c9a6" />
      </g>
    </svg>
  );
}

// Draw and pop: the C draws itself, the dot lands, then both clear and repeat. Used while waiting on the AI.
export function Loader({ size = 96, label }) {
  return (
    <div className="loader" role="status" aria-live="polite">
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
        <rect width="48" height="48" rx="12" fill="#3d3468" />
        <g transform="translate(5 5) scale(0.8)">
          <path className="cd-arc" pathLength="100" d={C_ARC} fill="none" stroke="#4fd6c8" strokeWidth="6" strokeLinecap="round" />
          <circle className="cd-dot" cx="36" cy="24" r="3.4" fill="#f7c9a6" />
        </g>
      </svg>
      {label && <span>{label}</span>}
    </div>
  );
}

function SyncBadge() {
  const s = useSyncStatus();
  const text = {
    idle: 'Sync',
    syncing: 'Syncing…',
    synced: s.pending ? `${s.pending} to sync` : 'Synced',
    offline: s.pending ? `Offline · ${s.pending} to sync` : 'Offline',
    error: 'Sync issue',
    signin: 'Sign in'
  }[s.state];
  return (
    <button type="button" className={`sync sync-${s.state}`} onClick={() => (s.state === 'signin' ? signIn() : syncNow())} title={s.error || 'Sync now'} aria-label={s.state === 'signin' ? 'Sign in to sync' : `${text}. Tap to sync now.`}>
      <span className="dot" aria-hidden="true" />{text}
    </button>
  );
}

function SignInBanner() {
  const s = useSyncStatus();
  if (s.state !== 'signin') return null;
  return (
    <div className="signin" role="alert">
      <span>Your sign-in expired. Your work is saved on this phone; sign in to sync it and draft proposals.</span>
      <button type="button" className="btn pri" onClick={signIn}>Sign in</button>
    </div>
  );
}

export function Top({ title, back, right }) {
  return (
    <>
      <header className="top">
        {back ? <a href={back} aria-label="Back">‹ Back</a> : <Mark />}
        <div className="title">{title}</div>
        {right}
        <SyncBadge />
      </header>
      <SignInBanner />
    </>
  );
}

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return on;
}

export default function App() {
  const [a, b] = useRoute();
  if (a === 'job' && b) return <Job id={b} />;
  if (a === 'catalog') return <Catalog />;
  if (a === 'settings') return <Settings />;
  return <JobList />;
}
