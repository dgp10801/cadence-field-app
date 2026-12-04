// POST /api/proposal
// Turns a walkthrough (client, discovery, rooms) plus the catalog and pricing settings
// into a draft proposal, fit checks and open questions.
//
// App settings (Static Web App > Settings > Environment variables):
//   ANTHROPIC_API_KEY   API key for the model
//   MODEL               optional, defaults to claude-sonnet-5-5

const { app } = require('@azure/functions');
const { buildPrompt, parseModelJson, cleanCatalog } = require('../lib/prompt');
const { buildProposal } = require('../lib/build');

const TIMEOUT_MS = 40000; // stay under the Static Web Apps managed-function limit

function hasFieldRole(request) {
  const raw = request.headers.get('x-ms-client-principal');
  if (!raw) return false;
  try {
    const p = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    return Array.isArray(p.userRoles) && p.userRoles.includes('field');
  } catch { return false; }
}

// Turn an API error into something you can act on from the phone.
function explain(status, detail) {
  const d = detail.toLowerCase();
  if (status === 401) return 'The AI key was rejected. Check ANTHROPIC_API_KEY in the Static Web App settings.';
  if (status === 403) return 'The AI key does not have access to this model or workspace.';
  if (d.includes('credit')) return 'The API account is out of credits. Add credits in the Claude Console billing page.';
  if (status === 404 || d.includes('model')) return `The model name was not recognized (${process.env.MODEL || 'claude-sonnet-5-5'}). Check the MODEL setting.`;
  if (status === 429) return 'Too many requests to the AI right now. Wait a minute and try again.';
  if (status >= 500) return 'The AI service is busy or down. Try again in a few minutes.';
  return `The AI request failed (${status}). Check the function logs for details.`;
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
          max_tokens: 3000,
          system,
          messages: [{ role: 'user', content: user }]
        })
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 500);
        context.error(`Model call failed: ${res.status} ${detail}`);
        return { status: 502, jsonBody: { ok: false, error: explain(res.status, detail) } };
      }
      const data = await res.json();
      const text = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
      if (data.stop_reason === 'max_tokens') {
        context.error('Model output hit max_tokens');
        return { status: 502, jsonBody: { ok: false, error: 'The draft came back cut off (too long). Try again with fewer rooms or shorter notes.' } };
      }
      let out;
      try { out = buildProposal(parseModelJson(text), cleanCatalog(body.catalog), body.settings || {}); } catch (e) {
        context.error(`Could not parse model output: ${e.message} :: ${text.slice(0, 300)}`);
        return { status: 502, jsonBody: { ok: false, error: 'The AI answered in an unexpected format. Try again.' } };
      }
      return { status: 200, jsonBody: { ok: true, ...out } };
    } catch (err) {
      context.error(err.message);
      const msg = err.name === 'AbortError'
        ? 'The draft took too long (over 40 seconds). Try again, or set MODEL to a faster model.'
        : `Could not reach the AI service (${err.message}).`;
      return { status: 502, jsonBody: { ok: false, error: msg } };
    } finally {
      clearTimeout(timer);
    }
  }
});
