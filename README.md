# Cadence Field

Installable web app (PWA) for Cadence Home Technology walkthroughs: client details, discovery questions, room-by-room notes and photos, and an AI-drafted good/better/best proposal built only from your own catalog and pricing.

- `app/` – React + Vite PWA. Jobs, photos, catalog and settings live on the device (IndexedDB), so walkthroughs work offline.
- `api/` – Azure Functions. `POST /api/proposal` sends the walkthrough, catalog and settings to the model and returns the draft, fit checks and open questions.

## Azure setup (one time)

1. **Create a Static Web App** (Free plan) in the Azure portal, connected to this repo, branch `main`.
   Build details: preset **React**, App location `app`, Api location `api`, Output location `dist`.
   Azure commits a workflow file; every push to `main` then deploys.
2. **Limit access to you and Jordan.** Static Web App → Role management → Invite: provider *Microsoft Entra ID*, each person's email, role `field`. Open the invite link signed in as that person. Everyone else is turned away.
3. **Add the AI key.** Settings → Environment variables: `ANTHROPIC_API_KEY` (from console.anthropic.com). Optional `MODEL` (defaults to `claude-sonnet-5-5`).
4. **Custom domain** (optional): `app.cadencehometech.com` under Custom domains.

## Install on a phone

- iPhone: open the site in Safari → Share → **Add to Home Screen**.
- Android: open in Chrome → **Install app**.

## Notes

- Fill in the **Catalog** (cost, price, key specs) and **Settings** (labor rate, fees, tax, deposit) before your first real draft. Items without a price show as `[PRICE]`.
- Data stays on each device in this version. Treat a drafted proposal as the record: copy it into the proposal template.
- If drafts time out, move `api/` to a standalone Function App and link it to the Static Web App ("Bring your own functions"), which allows longer requests.

## Next versions

Cloud sync between devices, voice notes with transcription, photos sent to the model, design calculators, install checklists and handoff sheets, and customer e-signature.
