# Cadence Field

Installable web app (PWA) for Cadence Home Technology walkthroughs: client details, discovery questions, room-by-room notes and photos, and an AI-drafted good/better/best proposal built only from your own catalog and pricing.

- `app/` – React + Vite PWA, deployed by the Static Web App workflow. Works offline: everything saves on the device first.
- `functions/` – Azure Function App, linked to the Static Web App as its `/api` backend:
  - **Sync**: jobs, photos, catalog and settings in one storage account, so everyone signed in shares the same walkthroughs and prices. Latest save wins, per job.
  - **Drafts**: the phone starts a draft and checks back every few seconds; a queue-triggered worker calls the model, so drafts can take minutes. The model picks items, quantities and hours; the code does all pricing with the job and shared settings.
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
- Fill in the **Catalog** (cost, price, key specs) and **Settings** (installer and helper rates, minimum, design fee, tax and markup) before your first real draft. Items without a price show as `[PRICE]`.
- Logs: turn on Application Insights for the Function App.

## Pricing and rollout

Run `node --test functions/test/*.test.cjs` at the repository root. The proposal checks workflow also builds the app and tests a phone walkthrough using simulated network routes. All fixtures use synthetic rates.

After release approval, update the Functions backend and the PWA together. Use the existing separate deployment steps above. A version mismatch prevents new quotes from using outdated pricing. Reopen installed apps after the update. Existing drafts remain readable and need to be regenerated before sharing. To roll back, restore both prior versions together.

1. Confirm the shared rates, minimum and equipment tax input in Settings before the first new draft. Use the customer billing rate for helpers. Existing percentage-deposit values are ignored.
2. On Proposal, enter helper hours and consumables outside the equipment list, including explicit zeros. Leave installer hours blank to estimate or enter a known allowance. Override individual tiers as needed. Customer prices take precedence over cost plus markup. Job markup takes precedence over the shared default.
3. Check the package selection in Discovery. For a theater, media room or pre-wire job, record only the design payment already received. The configured design fee is a shortcut. Changing it does not alter a recorded payment.
4. Review each option. Equipment plus labor and supplies is floored at the job minimum before equipment tax. Each new draft starts at 50% of the pre-tax subtotal, capped at the unpaid total. Adjust individual options locally in five-point steps up to 100%. Coverage compares the deposit alone against dealer costs, supplies and the additional upfront portion of budgeted costs. Enter zero explicitly if none. Blank inputs or missing dealer costs leave coverage pending. Review warnings before sharing. Deploy pricing version 4 with the app and regenerate older drafts. The design payment and deposit each reduce the final balance once. Verify tax inputs and scope before sending.
5. Correct unresolved pricing checks and draft again. Copy and download are disabled on incomplete drafts or after pricing, package, catalog or rate changes.

## Next versions

Voice notes with transcription, photos sent to the model, design calculators, install checklists and handoff sheets, and customer e-signature.

## Quote workflow

Start in Catalog. Review the optional manufacturer references, then apply the selection.
Existing matching entries are skipped. Verify each model, authorization, price per selling
unit, availability and specs before use. The references contain no distributor records.
Public model references include [UniFi](https://techspecs.ui.com/),
[Sonos](https://www.sonos.com/en-us/shop), [Denon](https://www.denon.com/en-us/category/av-receivers/),
[Klipsch](https://www.klipsch.com/reference-premiere-speaker-series) and
[Epson](https://epson.com/home-theater-3lcd-hd-4k-projectors).

Export a backup first. Import authorized JSON backups or UTF-8 CSV using the provided headers.
Use plain USD numbers. Omit columns to preserve data on update. Blank cost or price clears it.
Review matches by ID, supplier and SKU, brand and model within supplier, or name within supplier.
Conflicts and batches above the 500-product catalog limit stop before saving.
Avoid simultaneous edits on other devices because cloud sync replaces the full catalog.
Never use restricted portal data. The design service receives eligible product names,
specs and selling prices. Keep private supplier information out of customer-facing fields.

Enter installer and helper costs separately from billing rates. Include all travel costs
in the trip estimate. Direct costs are internal and sync with the walkthrough. Compare
pre-tax sales with equipment, labor, travel, pass-through supplies and other direct costs.
Missing inputs leave profit pending. Compare listed capacity by option, then confirm
per-room routing, per-port power, speaker loads and compatibility manually.
Review the customer PDF before sharing it. Standard PDF fonts support Western Latin text.
Reopen Field after updating both Azure Functions and the PWA. Regenerate prior drafts.

Run the Node and browser tests as above and run `node app/check.mjs` after installing app
dependencies. The optional first argument writes a fictional example PDF locally.
