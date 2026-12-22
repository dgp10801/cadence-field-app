import Profit from './Profit.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { marked } from 'marked';
import { db, uid, PACKAGES, ROOM_PRESETS, getSettings, getMeta } from '../db.js';
import { Top, useOnline, Loader } from '../App.jsx';
import { syncSoon, draftProposal, AuthError, signIn } from '../sync.js';

// Model output is shown as markdown; raw HTML in it is dropped.
marked.use({ renderer: { html: () => '' } });

const STEPS = ['Client', 'Discovery', 'Rooms', 'Proposal'];

// Keep the job in local state and save it back (debounced) as it changes, so typing never
// fights the database. When sync brings in a newer copy from another phone, show it,
// unless there are unsaved keystrokes waiting.
function useJob(id) {
  const [job, setJobState] = useState(undefined);
  const timer = useRef(null);
  const latest = useRef(null);
  const stored = useLiveQuery(() => db.jobs.get(id), [id]);
  useEffect(() => {
    if (stored === undefined) return;
    if (timer.current) return;
    const cur = latest.current;
    if (!cur || !stored || stored.updatedAt > cur.updatedAt || stored.deleted) {
      latest.current = stored || null;
      setJobState(stored && !stored.deleted ? stored : null);
    }
  }, [stored]);
  useEffect(() => () => {
    if (timer.current) { clearTimeout(timer.current); if (latest.current) db.jobs.put(latest.current); syncSoon(); }
  }, [id]);
  const setJob = (fn) => {
    setJobState((prev) => {
      const next = { ...fn(prev), updatedAt: Date.now(), dirty: 1 };
      latest.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { db.jobs.put(next); timer.current = null; syncSoon(); }, 400);
      return next;
    });
  };
  return [job, setJob];
}

export default function Job({ id }) {
  const [job, setJob] = useJob(id);
  const [step, setStep] = useState(0);

  if (job === undefined) return (<><Top title="Walkthrough" back="#/" /><main><div className="card empty">Loading…</div></main></>);
  if (job === null) return (<><Top title="Walkthrough" back="#/" /><main><div className="card empty">This walkthrough was deleted. <a href="#/">Back to the list</a></div></main></>);

  const set = (section, key) => (e) => {
    const v = e.target.value;
    setJob((j) => ({ ...j, [section]: { ...j[section], [key]: v } }));
  };

  async function remove() {
    if (!confirm('Delete this walkthrough and its photos for everyone?')) return;
    await db.jobs.update(job.id, { deleted: 1, dirty: 1, updatedAt: Date.now() });
    syncSoon(500);
    location.hash = '#/';
  }

  return (
    <>
      <Top title={job.client.name || 'New walkthrough'} back="#/" />
      <main>
        <nav className="steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <button key={s} className={i === step ? 'on' : ''} onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined}>{s}</button>
          ))}
        </nav>
        {step === 0 && <ClientStep job={job} set={set} />}
        {step === 1 && <DiscoveryStep job={job} set={set} setJob={setJob} />}
        {step === 2 && <RoomsStep job={job} setJob={setJob} />}
        {step === 3 && <ProposalStep job={job} setJob={setJob} />}
        <div className="row">
          {step > 0 && <button className="btn ghost" onClick={() => setStep(step - 1)}>Back</button>}
          <span className="grow" />
          {step < 3 && <button className="btn dark" onClick={() => setStep(step + 1)}>Next: {STEPS[step + 1]}</button>}
        </div>
        <button className="btn danger" onClick={remove} style={{ justifySelf: 'start' }}>Delete walkthrough</button>
      </main>
    </>
  );
}

function F({ label, children }) {
  return <label className="f">{label}{children}</label>;
}

function ClientStep({ job, set }) {
  const c = job.client;
  return (
    <section className="card">
      <h2>Client</h2>
      <div className="grid2">
        <F label="Name"><input value={c.name} onChange={set('client', 'name')} autoComplete="off" /></F>
        <F label="Phone"><input type="tel" value={c.phone} onChange={set('client', 'phone')} /></F>
        <F label="Email"><input type="email" value={c.email} onChange={set('client', 'email')} /></F>
        <F label="Neighborhood"><input value={c.neighborhood} onChange={set('client', 'neighborhood')} placeholder="e.g. Bridgeland, Parkland Village" /></F>
      </div>
      <F label="Address"><input value={c.address} onChange={set('client', 'address')} /></F>
      <F label="How they heard about us"><input value={c.source} onChange={set('client', 'source')} placeholder="Referral, swim team, Google, Nextdoor…" /></F>
    </section>
  );
}

function DiscoveryStep({ job, set, setJob }) {
  const d = job.discovery;
  const toggle = (p) => setJob((j) => {
    const has = j.discovery.packages.includes(p);
    return { ...j, discovery: { ...j.discovery, packages: has ? j.discovery.packages.filter((x) => x !== p) : [...j.discovery.packages, p] } };
  });
  return (
    <section className="card">
      <h2>Discovery</h2>
      <F label="Home">
        <select value={d.homeType} onChange={set('discovery', 'homeType')}>
          <option>Existing home</option><option>New build, before drywall</option><option>New build, finished</option>
        </select>
      </F>
      <div className="f" role="group" aria-label="Interested in">
        <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--mute)' }}>Interested in</span>
        <div className="chips">
          {PACKAGES.map((p) => (
            <button key={p} type="button" className={d.packages.includes(p) ? 'chip on' : 'chip'} aria-pressed={d.packages.includes(p)} onClick={() => toggle(p)}>{p}</button>
          ))}
        </div>
      </div>
      <F label="What they want, in their words"><textarea value={d.goals} onChange={set('discovery', 'goals')} placeholder="Wi-Fi drops upstairs; music in the kitchen and patio; movie nights in the game room…" /></F>
      <div className="grid2">
        <F label="Budget range"><input value={d.budget} onChange={set('discovery', 'budget')} placeholder="e.g. $5–8k, or not sure" /></F>
        <F label="Timing"><input value={d.timing} onChange={set('discovery', 'timing')} placeholder="Before the holidays, flexible…" /></F>
        <F label="Internet provider and speed"><input value={d.isp} onChange={set('discovery', 'isp')} placeholder="e.g. AT&T Fiber 1 Gb" /></F>
        <F label="Who uses it"><input value={d.people} onChange={set('discovery', 'people')} placeholder="2 adults, 3 kids, gamers, home office" /></F>
      </div>
      <F label="Existing gear and wiring"><textarea value={d.existing} onChange={set('discovery', 'existing')} placeholder="ISP router in the study, builder panel in the closet, TVs they own, any Sonos already…" /></F>
    </section>
  );
}

// Downscale photos before saving so a walkthrough doesn't fill the phone.
async function shrink(file, max = 1600) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', 0.82));
  } catch { return file; }
}

function RoomsStep({ job, setJob }) {
  const add = (name) => setJob((j) => ({ ...j, rooms: [...j.rooms, { id: uid(), name, notes: '', length: '', width: '', height: '', wifi: '' }] }));
  const update = (rid, key, v) => setJob((j) => ({ ...j, rooms: j.rooms.map((r) => (r.id === rid ? { ...r, [key]: v } : r)) }));
  const removeRoom = async (rid) => {
    if (!confirm('Remove this room and its photos?')) return;
    await db.photos.where('roomId').equals(rid).modify((p) => { p.deleted = 1; p.synced = 0; });
    setJob((j) => ({ ...j, rooms: j.rooms.filter((r) => r.id !== rid) }));
  };
  const used = new Set(job.rooms.map((r) => r.name));
  return (
    <>
      <section className="card">
        <h2>Add a room</h2>
        <div className="chips">
          {ROOM_PRESETS.filter((p) => !used.has(p)).map((p) => (
            <button key={p} type="button" className="chip" onClick={() => add(p)}>+ {p}</button>
          ))}
          <button type="button" className="chip" onClick={() => { const n = prompt('Room name'); if (n) add(n.trim()); }}>+ Other…</button>
        </div>
      </section>
      {job.rooms.length === 0 && <div className="card empty">Add the rooms you walk through. Start with the network closet or wherever the internet comes in.</div>}
      {job.rooms.map((r) => <Room key={r.id} jobId={job.id} room={r} update={update} remove={removeRoom} touch={() => setJob((j) => ({ ...j }))} />)}
    </>
  );
}

function Room({ jobId, room, update, remove, touch }) {
  const photos = useLiveQuery(() => db.photos.where('roomId').equals(room.id).filter((p) => !p.deleted).sortBy('createdAt'), [room.id]);
  const [urls, setUrls] = useState({});
  useEffect(() => {
    if (!photos) return;
    const next = {};
    for (const p of photos) next[p.id] = URL.createObjectURL(p.blob);
    setUrls(next);
    return () => Object.values(next).forEach((u) => URL.revokeObjectURL(u));
  }, [photos]);

  async function addPhotos(e) {
    const files = [...e.target.files];
    e.target.value = '';
    for (const f of files) {
      const blob = await shrink(f);
      await db.photos.add({ id: uid(), jobId, roomId: room.id, blob, createdAt: Date.now(), synced: 0, deleted: 0 });
    }
    touch();
  }
  const u = (k) => (e) => update(room.id, k, e.target.value);

  return (
    <section className="card">
      <div className="row">
        <input aria-label="Room name" value={room.name} onChange={u('name')} style={{ fontWeight: 600, flex: 1 }} />
        <button className="btn danger" onClick={() => remove(room.id)} aria-label={`Remove ${room.name}`}>Remove</button>
      </div>
      <F label="Notes"><textarea value={room.notes} onChange={u('notes')} placeholder="What they want here, where the TV/speakers go, outlets, attic access above, wall type…" /></F>
      <div className="grid3">
        <F label="Length (ft)"><input inputMode="decimal" value={room.length} onChange={u('length')} /></F>
        <F label="Width (ft)"><input inputMode="decimal" value={room.width} onChange={u('width')} /></F>
        <F label="Ceiling (ft)"><input inputMode="decimal" value={room.height} onChange={u('height')} /></F>
      </div>
      <F label="Wi-Fi reading"><input value={room.wifi} onChange={u('wifi')} placeholder="e.g. -72 dBm, 40 Mbps, or 'drops'" /></F>
      {photos && photos.length > 0 && (
        <div className="thumbs">
          {photos.map((p) => (
            <figure key={p.id}>
              {urls[p.id] && <img src={urls[p.id]} alt={`${room.name} photo`} />}
              <button onClick={async () => { if (p.synced) await db.photos.update(p.id, { deleted: 1, synced: 0 }); else await db.photos.delete(p.id); touch(); }} aria-label="Delete photo">×</button>
            </figure>
          ))}
        </div>
      )}
      <label className="btn ghost photo-btn" style={{ justifySelf: 'start' }}>
        Add photos
        <input type="file" accept="image/*" capture="environment" multiple onChange={addPhotos} />
      </label>
    </section>
  );
}

const pricingFields = [
  ['installerHours', 'Installer hours', 'Estimate'],
  ['helperHours', 'Helper hours', 'Required'],
  ['consumables', 'Supplies ($)', 'Required']
];

function JobPricing({ job, setJob, settings, busy }) {
  const pricing = job.pricing || {};
  const complex = job.discovery.packages.some(p => ['Media Room', 'Dedicated Theater', 'Pre-Drywall Design'].includes(p));
  function change(key, value, tier) {
    setJob(j => {
      const current = j.pricing || {};
      const fields = tier ? { [tier]: { ...current[tier], [key]: value } } : { [key]: value };
      return { ...j, pricing: { ...current, ...fields } };
    });
  }
  function fields(tier) {
    const values = tier ? pricing[tier] || {} : pricing;
    return (
      <div className="grid3">
        {pricingFields.map(([key, label, hint]) => (
          <F key={key} label={label}>
            <input type="number" min="0" step="0.01" inputMode="decimal" disabled={busy}
              aria-label={(tier || 'All options') + ' ' + label}
              placeholder={tier ? pricing[key] || hint : hint} value={values[key] ?? ''}
              onChange={e => change(key, e.target.value, tier)} />
          </F>
        ))}
      </div>
    );
  }
  return (
    <section className="card">
      <h2>Job pricing</h2>
      <p className="muted">Enter helper hours and supplies outside the equipment list. Use 0 for none. Leave installer hours blank for an estimate.</p>
      {fields()}
      <F label="Job markup for unpriced equipment (%)">
        <input type="number" inputMode="decimal" min="0" step="0.01" disabled={busy}
          value={pricing.markupPct ?? ''} placeholder={settings?.hardwareMarkupPct == null ? 'Use catalog prices' : 'Default ' + settings.hardwareMarkupPct + '%'}
          onChange={e => change('markupPct', e.target.value)} />
      </F>
      <span className="muted">Only affects items with a cost and no customer price.</span>
      <details>
        <summary>Adjust individual options</summary>
        <p className="muted">Blank fields use the job values above.</p>
        {['good', 'better', 'best'].map(tier => (
          <div key={tier} style={{ marginTop: 12 }}>
            <h3>{tier[0].toUpperCase() + tier.slice(1)}</h3>
            {fields(tier)}
          </div>
        ))}
      </details>
      {(complex || Number(pricing.designPaid) > 0) && (
        <>
          <F label="Design payment already received ($)">
            <input type="number" inputMode="decimal" min="0" step="0.01" disabled={busy}
              value={pricing.designPaid ?? ''} placeholder="0"
              onChange={e => change('designPaid', e.target.value)} />
          </F>
          <span className="muted">Only enter money received. A blank field gives no credit.</span>
          {complex && Number(settings?.designFee) > 0 &&
            <button type="button" disabled={busy} className="btn ghost" onClick={() => change('designPaid', String(settings.designFee))}>
              Record ${Number(settings.designFee).toFixed(2)} already paid
            </button>}
        </>
      )}
      <a href="#/settings">Review rates and job minimum</a>
    </section>
  );
}

async function pricingRevision() {
  return Promise.all([getMeta('settingsUpdatedAt', 0), getMeta('catalogUpdatedAt', 0)]);
}

function pricingStamp(job, revision) {
  return JSON.stringify([job.pricing || {}, job.discovery, job.client, job.rooms, revision]);
}

function ProposalStep({ job, setJob }) {
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [secs, setSecs] = useState(0);
  const p = job.proposal;
  const settings = useLiveQuery(getSettings, []);
  const revision = useLiveQuery(pricingRevision, []);
  const current = p?.pricingVersion === 4 && revision != null && p?.pricingStamp === pricingStamp(job, revision);
  const products = useLiveQuery(()=>db.catalog.toArray(), []);
  const canShare = current && p?.ready === true && !!p.options;
  async function pdf(){
    try {
      const { generate } = await import('../proposal.js');
      const bytes = await generate(p,job.client);
      const stored = await db.jobs.get(job.id);
      if(!stored || stored.deleted || stored.proposal?.generatedAt !== p.generatedAt ||
        p.pricingStamp !== pricingStamp(stored,await pricingRevision()))throw Error('Reopen the current draft before downloading.');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], {type:'application/pdf'}));
      a.download = 'Cadence-Proposal.pdf';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    } catch(e){setErr(e.message)}
  }


  async function draft() {
    setBusy(true); setErr(''); setSecs(0);
    try {
      const [catalog, rates, version, photoCounts] = await Promise.all([
        db.catalog.toArray(),
        getSettings(),
        pricingRevision(),
        Promise.all(job.rooms.map((r) => db.photos.where('roomId').equals(r.id).filter((x) => !x.deleted).count()))
      ]);
      if (!(rates.minimumJob > 0) || !(rates.laborRate > 0) || rates.taxRate == null) {
        throw new Error('Confirm the minimum, labor rate and tax rate in Settings first.');
      }
      if(catalog.length>500)throw Error('Reduce the catalog to 500 products before drafting.');
      const pricing = { ...job.pricing };
      if (!pricing.designPaid) pricing.designPaid = 0;
      const payload = {
        job: { client: job.client, discovery: job.discovery, pricing, rooms: job.rooms.map((r, i) => ({ ...r, photoCount: photoCounts[i] })) },
        catalog: catalog.filter(i=>i.price!=null || (i.cost!=null && (pricing.markupPct!=='' && pricing.markupPct!=null || rates.hardwareMarkupPct!=null))).map(({ id, category, name, specs, cost, price }) => ({ id, category, name, specs, cost, price })),
        settings: rates
      };
      if(!payload.catalog.some(i=>i.category?.toLowerCase()!=='labor') &&
        !confirm('No priced equipment is available. Continue with a labor-only draft?'))return;
      const out = await draftProposal(payload, { onTick: setSecs });
      if (out.pricingVersion !== 4) throw new Error('The pricing service needs an update. Keep the previous draft for reference.');
      const proposal = {
        pricingVersion: out.pricingVersion, paymentRow: out.paymentRow, options:out.options, recommended:out.recommended, summary:out.summary, scope:out.scope,
        markdown: out.proposalMarkdown, fitChecks: out.fitChecks || [], openQuestions: out.openQuestions || [],
        generatedAt: Date.now(), pricingStamp: pricingStamp(job, version), ready: out.ready
      };
      // Save straight to the device too, in case they left this screen while it drafted.
      await db.jobs.update(job.id, { status: 'proposal', proposal, updatedAt: Date.now(), dirty: 1 });
      setJob((j) => ({ ...j, status: 'proposal', proposal }));
      syncSoon();
    } catch (e) {
      setErr(e instanceof AuthError ? 'signin' : (e.message || 'Could not draft the proposal.'));
    } finally { setBusy(false); }
  }

  function flash(t) { setToast(t); setTimeout(() => setToast(''), 2200); }
  async function copy() {
    try { await navigator.clipboard.writeText(p.markdown); flash('Copied. Paste into the proposal template.'); }
    catch { flash('Copy was blocked. Select the text and copy it instead.'); }
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([p.markdown], { type: 'text/markdown' }));
    a.download = `Cadence proposal - ${job.client.name || 'customer'}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <>
      <JobPricing job={job} setJob={setJob} settings={settings} busy={busy} />
      <section className="card">
        <h2>Proposal</h2>
        <p className="muted">Drafts good, better and best options from your catalog and pricing, checks that the products fit what you found, and lists anything still missing. Review every price and model before sending.</p>
        {!online && <div className="check warn">Drafting needs a connection. Everything you've entered is saved on this device.</div>}
        <button className="btn pri" onClick={draft} disabled={busy || !online} style={{ justifySelf: 'start' }}>
          {busy ? 'Drafting…' : p ? 'Draft again' : 'Draft proposal'}
        </button>
        {err === 'signin' && (
          <div className="check warn row" role="alert">
            <span className="grow">Your sign-in expired. Sign in, then draft again. Nothing you entered is lost.</span>
            <button className="btn pri" onClick={signIn}>Sign in</button>
          </div>
        )}
        {err && err !== 'signin' && <div className="check warn" role="alert">{err}</div>}
      </section>
      {busy && <Loader label={`Drafting your proposal${secs ? ` · ${secs}s` : ''}. It saves to this walkthrough when it's done.`} />}
      <Profit job={job} setJob={setJob} products={products} options={canShare?p.options:null} />
      {p && !busy && (
        <>
          {(p.fitChecks.length > 0 || p.openQuestions.length > 0) && (
            <section className="card">
              <h2>Checks before you send</h2>
              {p.fitChecks.map((c, i) => <div key={i} className={c.level === 'warn' ? 'check warn' : 'check'}>{c.message}</div>)}
              {p.openQuestions.length > 0 && <h3>Still to confirm</h3>}
              {p.openQuestions.map((q, i) => <div key={`q${i}`} className="check">{q}</div>)}
            </section>
          )}
          <section className="card">
            <div className="row">
              <h2 className="grow">Draft</h2>
              <button disabled={!canShare} className="btn pri" onClick={pdf}>Save PDF</button>
              <button disabled={!canShare} className="btn ghost" onClick={copy}>Copy</button>
              <button disabled={!canShare} className="btn ghost" onClick={download}>Download</button>
            </div>
            {!canShare && <div className="check warn" role="status">{current
              ? 'Review the missing prices or quantities above and draft again before sharing.'
              : 'This draft predates the current pricing. Draft again before sharing.'}</div>}
            <div className="doc" dangerouslySetInnerHTML={{ __html: marked.parse(p.markdown || '') }} />
            <span className="muted">Drafted {new Date(p.generatedAt).toLocaleString()}</span>
          </section>
        </>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
