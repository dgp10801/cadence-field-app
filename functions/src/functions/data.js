// Sync endpoints: jobs, catalog and settings.
//   GET    /api/sync?since=<ms>     changes since the last pull (server clock)
//   PUT    /api/jobs/{id}           save a job (latest updatedAt wins)
//   DELETE /api/jobs/{id}           delete a job and its photos (leaves a tombstone so other devices drop it)
//   PUT    /api/config/{name}       save catalog or settings  { updatedAt, data }

const { app } = require('@azure/functions');
const store = require('../lib/store');
const { requireField, validId } = require('../lib/auth');

const MAX_JOB_BYTES = 900 * 1024;
const CONFIG = new Set(['catalog', 'settings']);

app.http('sync', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'sync',
  handler: async (request) => {
    const a = requireField(request); if (a.error) return a.error;
    const since = Number(request.query.get('since')) || 0;
    const serverTime = Date.now();
    const blobs = await store.list('jobs/');
    // Blob times are whole seconds, so overlap by 2s; devices ignore copies they already have.
    const changed = blobs.filter((b) => b.lastModified > since - 2000);
    const jobs = (await Promise.all(changed.map((b) => store.getJson(b.name)))).filter(Boolean);
    const [catalog, settings] = await Promise.all([store.getJson('config/catalog.json'), store.getJson('config/settings.json')]);
    return { jsonBody: { ok: true, serverTime, jobs, catalog, settings } };
  }
});

app.http('jobs', {
  methods: ['PUT', 'DELETE'],
  authLevel: 'anonymous',
  route: 'jobs/{id}',
  handler: async (request) => {
    const a = requireField(request); if (a.error) return a.error;
    const id = request.params.id;
    if (!validId(id)) return { status: 400, jsonBody: { ok: false, error: 'Bad job id.' } };
    const path = `jobs/${id}.json`;

    if (request.method === 'DELETE') {
      await store.putJson(path, { id, deleted: true, updatedAt: Date.now(), updatedBy: a.user });
      const photos = await store.list(`photos/${id}/`);
      await Promise.all(photos.map((p) => store.remove(p.name)));
      return { jsonBody: { ok: true } };
    }

    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_JOB_BYTES) return { status: 413, jsonBody: { ok: false, error: 'Job is too large.' } };
    let job;
    try { job = JSON.parse(text); } catch { return { status: 400, jsonBody: { ok: false, error: 'Invalid JSON.' } }; }
    if (!job || job.id !== id || typeof job.updatedAt !== 'number') return { status: 400, jsonBody: { ok: false, error: 'Job id or updatedAt missing.' } };

    const stored = await store.getJson(path);
    if (stored && stored.updatedAt > job.updatedAt) {
      // Someone saved a newer version; send it back so the device takes it.
      return { status: 409, jsonBody: { ok: false, job: stored } };
    }
    delete job.dirty;
    delete job.deleted;
    const saved = { ...job, updatedBy: a.user };
    await store.putJson(path, saved, { updatedat: String(job.updatedAt) });
    return { jsonBody: { ok: true, job: saved } };
  }
});

app.http('config', {
  methods: ['PUT'],
  authLevel: 'anonymous',
  route: 'config/{name}',
  handler: async (request) => {
    const a = requireField(request); if (a.error) return a.error;
    const name = request.params.name;
    if (!CONFIG.has(name)) return { status: 404, jsonBody: { ok: false, error: 'Unknown config.' } };
    let body;
    try { body = await request.json(); } catch { return { status: 400, jsonBody: { ok: false, error: 'Invalid JSON.' } }; }
    if (!body || typeof body.updatedAt !== 'number' || body.data == null) return { status: 400, jsonBody: { ok: false, error: 'updatedAt and data are required.' } };
    const path = `config/${name}.json`;
    const stored = await store.getJson(path);
    if (stored && stored.updatedAt > body.updatedAt) return { status: 409, jsonBody: { ok: false, config: stored } };
    const saved = { updatedAt: body.updatedAt, updatedBy: a.user, data: body.data };
    await store.putJson(path, saved);
    return { jsonBody: { ok: true, config: saved } };
  }
});
