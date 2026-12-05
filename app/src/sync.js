// Offline-first sync. The device is the working copy; the cloud is the shared record.
// Push local changes, then pull what others changed. Latest save wins, per job.

import { useEffect, useState } from 'react';
import { db, getMeta, setMeta } from './db.js';

// ---- status, for the badge in the top bar ----
let status = { state: 'idle', pending: 0, at: null, error: '' };
const subs = new Set();
function setStatus(patch) { status = { ...status, ...patch }; subs.forEach((f) => f(status)); }
export function useSyncStatus() {
  const [s, setS] = useState(status);
  useEffect(() => { subs.add(setS); return () => subs.delete(setS); }, []);
  return s;
}

// ---- API ----
export class AuthError extends Error {}
export async function api(path, { method = 'GET', json, body, headers = {}, raw = false } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: json !== undefined ? { 'Content-Type': 'application/json', ...headers } : headers,
      body: json !== undefined ? JSON.stringify(json) : body
    });
  } catch (e) {
    // Signed-out requests get redirected to the login page, which the browser blocks: looks like a network error.
    if (!navigator.onLine) throw new Error('Offline');
    throw new AuthError('Your sign-in expired.');
  }
  if (res.status === 401 || res.status === 403 || res.redirected) throw new AuthError('Your sign-in expired.');
  if (raw) { if (!res.ok) throw new Error(`Request failed (${res.status})`); return res; }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : null;
  if (!data) throw new AuthError('Your sign-in expired.');
  return { status: res.status, data };
}

// Sign in from inside the installed app. On iPhone a home-screen app keeps its own cookies,
// separate from Safari, so the sign-in has to happen here, not in a browser tab.
export function signIn() {
  location.href = `/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent('/' + location.hash)}`;
}

async function checkSignedIn() {
  if (!navigator.onLine) return true;
  try {
    const res = await fetch('/.auth/me', { credentials: 'same-origin', cache: 'no-store' });
    const me = await res.json();
    return !!(me && me.clientPrincipal);
  } catch { return false; }
}

// ---- sync ----
let running = null;
let again = false;

export function syncNow() {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do { again = false; await syncOnce(); } while (again);
    } finally { running = null; }
  })();
  return running;
}

async function countPending() {
  const [jobs, photos] = await Promise.all([db.jobs.where('dirty').equals(1).count(), db.photos.where('synced').equals(0).count()]);
  const cfg = (await getMeta('catalogDirty', 0)) + (await getMeta('settingsDirty', 0));
  return jobs + photos + cfg;
}

async function syncOnce() {
  if (!navigator.onLine) { setStatus({ state: 'offline', pending: await countPending() }); return; }
  setStatus({ state: 'syncing', error: '' });
  try {
    await pullConfig();          // first, so a fresh install never overwrites the shared catalog with its starter list
    await pushJobs();
    await pushPhotos();
    await pushConfig('catalog');
    await pushConfig('settings');
    await pullJobs();
    setStatus({ state: 'synced', at: Date.now(), pending: await countPending() });
  } catch (e) {
    const state = e instanceof AuthError ? 'signin' : e.message === 'Offline' ? 'offline' : 'error';
    setStatus({ state, error: e.message, pending: await countPending() });
  }
}

async function pushJobs() {
  const dirty = await db.jobs.where('dirty').equals(1).toArray();
  for (const job of dirty) {
    if (job.deleted) {
      await api(`/jobs/${job.id}`, { method: 'DELETE' });
      await db.transaction('rw', db.jobs, db.photos, async () => {
        await db.photos.where('jobId').equals(job.id).delete();
        await db.jobs.delete(job.id);
      });
      continue;
    }
    const { dirty: _d, ...clean } = job;
    const { status: st, data } = await api(`/jobs/${job.id}`, { method: 'PUT', json: clean });
    if (st === 409 && data.job) {
      await db.jobs.put({ ...data.job, dirty: 0 });           // someone saved newer; take theirs
    } else if (data.ok) {
      // Only clear the flag if nothing changed while the upload was in flight.
      await db.jobs.where('id').equals(job.id).modify((j) => { if (j.updatedAt === job.updatedAt) j.dirty = 0; });
    }
  }
}

async function pushPhotos() {
  const pending = await db.photos.where('synced').equals(0).toArray();
  for (const p of pending) {
    const job = await db.jobs.get(p.jobId);
    if (job && job.dirty && job.deleted) continue;
    if (p.deleted) {
      await api(`/photos/${p.jobId}/${p.id}`, { method: 'DELETE' });
      await db.photos.delete(p.id);
      continue;
    }
    const q = new URLSearchParams({ roomId: p.roomId || '', createdAt: String(p.createdAt) });
    await api(`/photos/${p.jobId}/${p.id}?${q}`, { method: 'PUT', body: p.blob, headers: { 'Content-Type': 'image/jpeg' } });
    await db.photos.update(p.id, { synced: 1 });
  }
}

async function pushConfig(name) {
  if (!(await getMeta(`${name}Dirty`, 0))) return;
  const updatedAt = await getMeta(`${name}UpdatedAt`, Date.now());
  const data = name === 'catalog' ? await db.catalog.toArray() : await db.settings.toArray();
  const { status: st, data: out } = await api(`/config/${name}`, { method: 'PUT', json: { updatedAt, data } });
  if (st === 409 && out.config) await applyConfig(name, out.config);
  else if ((await getMeta(`${name}UpdatedAt`)) === updatedAt) await setMeta(`${name}Dirty`, 0);
}

async function applyConfig(name, cfg) {
  const table = name === 'catalog' ? db.catalog : db.settings;
  await db.transaction('rw', table, db.meta, async () => {
    await table.clear();
    const rows = (cfg.data || []).filter((r) => r && (r.id || r.key));
    await table.bulkPut(name === 'catalog' ? rows.map((r) => ({ category: 'Other', specs: '', ...r })) : rows);
    await db.meta.bulkPut([{ key: `${name}UpdatedAt`, value: cfg.updatedAt }, { key: `${name}Dirty`, value: 0 }]);
  });
}

async function pullConfig() {
  const { data } = await api(`/sync?since=${await getMeta('lastPull', 0)}`);
  for (const name of ['catalog', 'settings']) {
    const cfg = data[name];
    if (!cfg) continue;
    const localAt = await getMeta(`${name}UpdatedAt`, 0);
    const dirty = await getMeta(`${name}Dirty`, 0);
    if (cfg.updatedAt > localAt && !dirty) await applyConfig(name, cfg);
  }
}

async function pullJobs() {
  // Asked after pushing, so the answer includes everyone's latest saves.
  const { data } = await api(`/sync?since=${await getMeta('lastPull', 0)}`);
  for (const remote of data.jobs || []) {
    const local = await db.jobs.get(remote.id);
    if (remote.deleted) {
      if (local) await db.transaction('rw', db.jobs, db.photos, async () => {
        await db.photos.where('jobId').equals(remote.id).delete();
        await db.jobs.delete(remote.id);
      });
      continue;
    }
    if (!local || remote.updatedAt > local.updatedAt) {
      await db.jobs.put({ ...remote, dirty: 0 });
      await pullPhotos(remote.id);
    }
  }
  await setMeta('lastPull', data.serverTime);
}

// Fetch photos another device added to this job.
export async function pullPhotos(jobId) {
  const { data } = await api(`/photos/${jobId}`);
  const remote = new Set((data.photos || []).map((p) => p.id));
  const mine = await db.photos.where('jobId').equals(jobId).toArray();
  // Uploaded photos that are gone from the cloud were deleted on another device.
  const gone = mine.filter((p) => p.synced === 1 && !remote.has(p.id)).map((p) => p.id);
  if (gone.length) await db.photos.bulkDelete(gone);
  const have = new Set(mine.map((p) => p.id));
  for (const p of data.photos || []) {
    if (have.has(p.id)) continue;
    const res = await api(`/photos/${jobId}/${p.id}`, { raw: true });
    const blob = await res.blob();
    await db.photos.put({ id: p.id, jobId, roomId: p.roomId, createdAt: p.createdAt, blob, synced: 1, deleted: 0 });
  }
}

// ---- when to sync ----
let timer = null;
export function syncSoon(ms = 2500) {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(), ms);
}

export function startSync() {
  window.addEventListener('online', () => syncNow());
  window.addEventListener('offline', () => setStatus({ state: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 60000);
  checkSignedIn().then(async (ok) => {
    if (ok) syncNow();
    else setStatus({ state: 'signin', error: 'Your sign-in expired.', pending: await countPending() });
  });
}

// ---- proposal drafts: start, then check until done ----
export async function draftProposal(payload, { onTick } = {}) {
  const { status: st, data } = await api('/drafts', { method: 'POST', json: payload });
  if (st >= 400 || !data.ok) throw new Error(data.error || `Could not start the draft (${st}).`);
  const id = data.draftId;
  const started = Date.now();
  while (Date.now() - started < 5 * 60 * 1000) {
    await new Promise((r) => setTimeout(r, 3000));
    onTick && onTick(Math.round((Date.now() - started) / 1000));
    const { data: d } = await api(`/drafts/${id}`);
    if (d.status === 'done') return d.result;
    if (d.status === 'error') throw new Error(d.error || 'The draft failed.');
  }
  throw new Error('The draft is taking longer than 5 minutes. Try again shortly.');
}
