// POST /api/proposal
// Turns a walkthrough (client, discovery, rooms) plus the catalog and pricing settings
// into a draft proposal, fit checks and open questions.
//
// App settings (Static Web App > Settings > Environment variables):
//   ANTHROPIC_API_KEY   API key for the model
//   MODEL               optional, defaults to claude-sonnet-5-5

const { app } = require('@azure/functions');
const { buildPrompt, parseModelJson } = require('../lib/prompt');

const TIMEOUT_MS = 40000; // stay under the Static Web Apps managed-function limit

function hasFieldRole(request) {
  const raw = request.headers.get('x-ms-client-principal');
  if (!raw) return false;
  try {
    const p = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    return Array.isArray(p.userRoles) && p.userRoles.includes('field');
  } catch { return false; }
}

app.http('proposal', {
  methods: ['POST'],
  authLevel: 'anonymous', // access is enforced by staticwebapp.config.json roles, checked again below
  handler: async (request, context) => {
    if (!hasFieldRole(request)) return { status: 403, jsonBody: { ok: false, error: 'Sign in with an invited account.' } };

    let body;
    try { body = await request.json(); } catch { return { status: 400, jsonBody: { ok: false, error: 'Invalid request.' } }; }
    if (!body || !body.job || !Array.isArray(body.catalog)) return { status: 400, jsonBody: { ok: false, error: 'Missing job or catalog.' } };

    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return { status: 500, jsonBody: { ok: false, error: 'The AI key is not configured yet.' } };

    const { system, user } = buildPrompt(body);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: process.env.MODEL || 'claude-sonnet-5-5',
          max_tokens: 4000,
          system,
          messages: [{ role: 'user', content: user }]
        })
      });
      if (!res.ok) throw new Error(`Model call failed: ${res.status} ${(await res.text()).slice(0, 500)}`);
      const data = await res.json();
      const text = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
      const out = parseModelJson(text);
      return { status: 200, jsonBody: { ok: true, ...out } };
    } catch (err) {
      context.error(err.message);
      const msg = err.name === 'AbortError' ? 'The draft took too long. Try again, or trim the notes.' : 'Could not draft the proposal right now.';
      return { status: 502, jsonBody: { ok: false, error: msg } };
    } finally {
      clearTimeout(timer);
    }
  }
});
