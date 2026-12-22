// Calls the model and turns its compact design into a priced proposal.

const { buildPrompt, parseModelJson, cleanCatalog } = require('./prompt');
const { pricingError } = require('./pricing');
const { buildProposal } = require('./build');

const TIMEOUT_MS = 4 * 60 * 1000; // background worker, so minutes are fine

class DraftError extends Error {}

function explain(status, detail) {
  const d = detail.toLowerCase();
  if (status === 401) return 'The AI key was rejected. Check ANTHROPIC_API_KEY in the Function App settings.';
  if (status === 403) return 'The AI key does not have access to this model or workspace.';
  if (d.includes('credit')) return 'The API account is out of credits. Add credits in the Claude Console billing page.';
  if (status === 404 || d.includes('model')) return `The model name was not recognized (${process.env.MODEL || 'claude-sonnet-5-5'}). Check the MODEL setting.`;
  if (status === 429) return 'Too many requests to the AI right now. Wait a minute and try again.';
  if (status >= 500) return 'The AI service is busy or down. Try again in a few minutes.';
  return `The AI request failed (${status}).`;
}

async function draftProposal(body, log = () => {}) {
  const error = pricingError(body.settings || {}, body.job);
  if (error) throw new DraftError(error);
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new DraftError('The AI key is not configured yet (ANTHROPIC_API_KEY on the Function App).');
  const { system, user } = buildPrompt(body);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let res;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: process.env.MODEL || 'claude-sonnet-5-5', max_tokens: Number(process.env.MAX_TOKENS) || 12000, system, messages: [{ role: 'user', content: user }] })
      });
    } catch (e) {
      throw new DraftError(e.name === 'AbortError' ? 'The draft took more than 4 minutes. Try again.' : `Could not reach the AI service (${e.message}).`);
    }
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 500);
      log(`Model call failed: ${res.status} ${detail}`);
      throw new DraftError(explain(res.status, detail));
    }
    const data = await res.json();
    if (data.stop_reason === 'max_tokens') throw new DraftError('The draft came back cut off (too long). Try again with shorter notes.');
    const text = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
    try {
      return buildProposal(parseModelJson(text), cleanCatalog(body.catalog || []), body.settings, body.job);
    } catch (e) {
      log(`Could not parse model output: ${e.message} :: ${text.slice(0, 300)}`);
      throw new DraftError('The AI answered in an unexpected format. Try again.');
    }
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { draftProposal, DraftError };
