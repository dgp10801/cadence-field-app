import React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, newJob } from '../db.js';
import { Top, useOnline } from '../App.jsx';
import { syncSoon } from '../sync.js';

const fmt = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export default function JobList() {
  const jobs = useLiveQuery(() => db.jobs.orderBy('updatedAt').reverse().filter((j) => !j.deleted).toArray(), []);
  const online = useOnline();

  async function start() {
    const job = newJob();
    await db.jobs.add(job);
    syncSoon();
    location.hash = `#/job/${job.id}`;
  }

  return (
    <>
      <Top title="Cadence Field" right={<><a href="#/catalog">Catalog</a><a href="#/settings">Settings</a></>} />
      <main>
        {!online && <div className="check warn">You're offline. Walkthroughs save on this phone and sync when you're back online. Drafting a proposal needs a connection.</div>}
        <div className="row">
          <h1 className="grow">Walkthroughs</h1>
        </div>
        {jobs && jobs.length === 0 && (
          <div className="card empty">
            <h2>No walkthroughs yet</h2>
            <p>Start one at the customer's door. Notes and photos save on this phone as you go.</p>
          </div>
        )}
        {jobs && jobs.map((j) => (
          <a key={j.id} href={`#/job/${j.id}`} className="card job">
            <div style={{ display: 'grid', gap: 2 }}>
              <h3>{j.client.name || 'Unnamed customer'}</h3>
              <span className="muted">
                {[j.client.neighborhood || j.client.address, `${j.rooms.length} room${j.rooms.length === 1 ? '' : 's'}`, fmt(j.updatedAt)]
                  .filter(Boolean).join(' · ')}
              </span>
            </div>
            <span className={j.proposal ? 'badge p' : 'badge'}>{j.proposal ? 'Proposal drafted' : 'Walkthrough'}</span>
          </a>
        ))}
      </main>
      <button className="btn pri fab" onClick={start}>+ New walkthrough</button>
    </>
  );
}
