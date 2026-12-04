# Cadence Field

Installable web app (PWA) for Cadence Home Technology walkthroughs: client details, discovery questions, room-by-room notes and photos, and an AI-drafted good/better/best proposal built only from your own catalog and pricing.

- `app/` – React + Vite PWA, deployed by the Static Web App workflow. Works offline: everything saves on the device first.
- `functions/` – Azure Function App, linked to the Static Web App as its `/api` backend:
  - **Sync**: jobs, photos, catalog and settings in one storage account, so everyone signed in shares the same walkthroughs and prices. Latest save wins, per job.
  - **Drafts**: the phone starts a draft and checks back every few seconds; a queue-triggered worker calls the model, so drafts can take minutes. The model picks items, quantities and hours; the code does all pricing.
- `infra/` – Cloud Shell scripts to create and deploy the backend.

## Setup (one time)

1. **Static Web App** (Standard plan) connected to this repo, branch `main`: App location `app`, Api location empty, Output `dist`.
2. **Invite people**: Static Web App → Role management → Invite, provider *Microsoft Entra ID*, each person's sign-in address (their UPN, not an alias), role `field`.
3. **Backend**: in Azure Cloud Shell (Bash):

   ```bash
   git clone https://github.com/dgp10801/cadence-field-app && cd cadence-field-app
   RG=<resource group of the static web app> SWA=<static web app name> bash infra/setup.sh
   ```

   It asks for your Claude API key, creates a storage account and a Flex Consumption Function App, deploys `functions/`, and links it to the Static Web App. Optional: `LOCATION=` (default `centralus`), `MODEL=`.

## Deploying changes

- `app/` deploys on every push to `main` (GitHub Actions).
- `functions/`: pull the latest in Cloud Shell, then `RG=<rg> FUNC=<function app> bash infra/deploy-functions.sh` (the names are printed at the end of setup).

## Settings on the Function App

| Name | Value |
| --- | --- |
| `DATA_STORAGE` | Storage account connection string (set by setup) |
| `ANTHROPIC_API_KEY` | Claude API key from the Claude Console |
| `MODEL` | Optional; defaults to `claude-sonnet-5-5` |

## Install on a phone

- iPhone: open the site in Safari → Share → **Add to Home Screen**.
- Android: open in Chrome → **Install app**.

## Notes

- The badge in the top bar shows sync state; tap it to sync now. Walkthroughs made offline upload when the phone is back online.
- Fill in the **Catalog** (cost, price, key specs) and **Settings** (labor rate, fees, tax, deposit) before your first real draft. Items without a price show as `[PRICE]`.
- Logs: turn on Application Insights for the Function App.

## Next versions

Voice notes with transcription, photos sent to the model, design calculators, install checklists and handoff sheets, and customer e-signature.
