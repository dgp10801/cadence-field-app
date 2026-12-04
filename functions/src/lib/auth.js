// The Static Web App signs people in and forwards who they are in x-ms-client-principal.
// Routes already require the "field" role; this checks it again in case the Function App is reached directly.

function principal(request) {
  const raw = request.headers.get('x-ms-client-principal');
  if (!raw) return null;
  try { return JSON.parse(Buffer.from(raw, 'base64').toString('utf8')); } catch { return null; }
}

function requireField(request) {
  const p = principal(request);
  if (!p || !Array.isArray(p.userRoles) || !p.userRoles.includes('field')) {
    return { error: { status: 403, jsonBody: { ok: false, error: 'Sign in with an invited account.' } } };
  }
  return { user: String(p.userDetails || p.userId || 'unknown') };
}

const ID = /^[A-Za-z0-9-]{1,64}$/;
const validId = (s) => typeof s === 'string' && ID.test(s);

module.exports = { requireField, validId };
