// Proposal drafts run in the background so they can take as long as they need.
//   POST /api/drafts           { job, catalog, settings } -> { draftId }   (returns right away)
//   GET  /api/drafts/{id}      { status: queued | running | done | error, result?, error? }
//   queue "drafts"             the worker that calls the model and saves the result

const { app } = require('@azure/functions');
const crypto = require('crypto');
const store = require('../lib/store');
const { pricingError } = require('../lib/pricing');
const { requireField, validId } = require('../lib/auth');
const { draftProposal, DraftError } = require('../lib/model');

app.http('draftsStart', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'drafts',
  handler: async (request) => {
    const a = requireField(request); if (a.error) return a.error;
    let body;
    try { body = await request.json(); } catch { return { status: 400, jsonBody: { ok: false, error: 'Invalid request.' } }; }
    if (!body || !body.job || !Array.isArray(body.catalog)) return { status: 400, jsonBody: { ok: false, error: 'Missing job or catalog.' } };
    if (body.catalog.length > 500) return { status: 400, jsonBody: { ok:false, error: "Select at most 500 products." } };
    const error = pricingError(body.settings || {}, body.job);
    if (error) return { status: 400, jsonBody: { ok: false, error } };
    const id = crypto.randomUUID();
    const now = Date.now();
    await store.putJson(`drafts/${id}-req.json`, body);
    await store.putJson(`drafts/${id}.json`, { id, status: 'queued', createdAt: now, by: a.user });
    await store.enqueue({ draftId: id });
    return { status: 202, jsonBody: { ok: true, draftId: id } };
  }
});

app.http('draftsStatus', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'drafts/{id}',
  handler: async (request) => {
    const a = requireField(request); if (a.error) return a.error;
    const id = request.params.id;
    if (!validId(id)) return { status: 400, jsonBody: { ok: false, error: 'Bad draft id.' } };
    const d = await store.getJson(`drafts/${id}.json`);
    if (!d) return { status: 404, jsonBody: { ok: false, error: 'Draft not found.' } };
    return { jsonBody: { ok: true, ...d } };
  }
});

async function runDraft(message, context) {
  const id = message && message.draftId;
  if (!validId(id)) { context.error('Bad draft message', message); return; }
  const statusPath = `drafts/${id}.json`;
  const current = (await store.getJson(statusPath)) || { id };
  if (current.status === 'done' || current.status === 'error') return; // already handled (queue retry)
  const req = await store.getJson(`drafts/${id}-req.json`);
  if (!req) { await store.putJson(statusPath, { ...current, status: 'error', error: 'Draft request was not found.' }); return; }
  await store.putJson(statusPath, { ...current, status: 'running', startedAt: Date.now() });
  try {
    const result = await draftProposal(req, (m) => context.error(m));
    await store.putJson(statusPath, { ...current, status: 'done', finishedAt: Date.now(), result });
  } catch (e) {
    // Record the failure instead of throwing, so the queue doesn't retry (and re-bill) a call that will fail again.
    context.error(e.message);
    const error = e instanceof DraftError ? e.message : 'Could not draft the proposal right now.';
    await store.putJson(statusPath, { ...current, status: 'error', finishedAt: Date.now(), error });
  } finally {
    await store.remove(`drafts/${id}-req.json`);
  }
}

app.storageQueue('draftWorker', {
  queueName: 'drafts',
  connection: 'DATA_STORAGE',
  handler: runDraft
});

module.exports = { runDraft };
