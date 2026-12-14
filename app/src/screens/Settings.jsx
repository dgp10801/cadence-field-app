import React, { useEffect, useState } from 'react';
import { db, getSettings, markConfigDirty } from '../db.js';
import { syncSoon } from '../sync.js';
import { Top } from '../App.jsx';

const FIELDS = [
  ['laborRate', 'Labor rate ($/hour)', 'What you price your time at. Used to turn estimated hours into labor.'],
  ['designFee', 'Design fee ($)', 'For theaters, media rooms and pre-wire; other walkthroughs are free. Credited toward the job if they go ahead.'],
  ['taxRate', 'Sales tax rate (%)', 'Applied to equipment only. Confirm the rate for each job address.'],
  ['depositPct', 'Deposit (%)', 'Collected to schedule and order equipment.'],
  ['carePlanAnnual', 'Care Plan ($/year)', 'Offered as an optional add-on.'],
  ['hardwareMarkupPct', 'Hardware markup (%)', 'Only used for catalog items that have a cost but no price.']
];

export default function Settings() {
  const [s, setS] = useState(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { getSettings().then(setS); }, []);

  async function save(e) {
    e.preventDefault();
    await db.settings.bulkPut(FIELDS.map(([k]) => ({ key: k, value: s[k] === '' || s[k] == null ? null : Number(s[k]) })));
    await markConfigDirty('settings'); syncSoon();
    setSaved(true); setTimeout(() => setSaved(false), 1800);
  }

  return (
    <>
      <Top title="Settings" back="#/" />
      <main>
        {s && (
          <form className="card" onSubmit={save}>
            <h2>Pricing</h2>
            {FIELDS.map(([k, label, hint]) => (
              <label key={k} className="f">{label}
                <input inputMode="decimal" value={s[k] ?? ''} onChange={(e) => setS({ ...s, [k]: e.target.value })} />
                <span className="muted" style={{ fontWeight: 400 }}>{hint}</span>
              </label>
            ))}
            <div className="row">
              <button className="btn pri" type="submit">Save</button>
              {saved && <span className="muted" role="status">Saved. Syncing to everyone.</span>}
            </div>
          </form>
        )}
        <p className="muted">Jobs, photos, catalog and settings save on this device first and sync to the cloud when you're online, so everyone signed in sees the same walkthroughs and prices. If two people edit the same walkthrough at once, the most recent save wins.</p>
      </main>
    </>
  );
}
