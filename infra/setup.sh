#!/usr/bin/env bash
# One-time setup for the Cadence Field backend. Run in Azure Cloud Shell (Bash) from the repo root:
#   git clone https://github.com/dgp10801/cadence-field-app && cd cadence-field-app
#   RG=<resource group of the static web app> SWA=<static web app name> bash infra/setup.sh
# Creates a storage account and a Flex Consumption Function App, deploys functions/, and links it to the
# Static Web App as its /api backend. Safe to re-run: existing resources are reused.
set -euo pipefail

: "${RG:?Set RG to the resource group that holds the Static Web App}"
: "${SWA:?Set SWA to the Static Web App name}"
LOCATION="${LOCATION:-centralus}"
SA="${SA:-cadencefield$(echo -n "$RG$SWA" | md5sum | cut -c1-8)}"
FUNC="${FUNC:-cadence-field-api-$(echo -n "$RG$SWA" | md5sum | cut -c1-6)}"

if [ -z "${ANTHROPIC_API_KEY:-}" ]; then
  read -rsp "Paste your Claude API key (input hidden): " ANTHROPIC_API_KEY; echo
fi

echo "Storage account: $SA"
az storage account create -g "$RG" -n "$SA" -l "$LOCATION" --sku Standard_LRS --kind StorageV2 \
  --min-tls-version TLS1_2 --allow-blob-public-access false -o none
CONN=$(az storage account show-connection-string -g "$RG" -n "$SA" --query connectionString -o tsv)

echo "Function App: $FUNC"
if ! az functionapp show -g "$RG" -n "$FUNC" -o none 2>/dev/null; then
  az functionapp create -g "$RG" -n "$FUNC" --storage-account "$SA" \
    --flexconsumption-location "$LOCATION" --runtime node --runtime-version 20 -o none
fi
az functionapp config appsettings set -g "$RG" -n "$FUNC" -o none --settings \
  DATA_STORAGE="$CONN" ANTHROPIC_API_KEY="$ANTHROPIC_API_KEY" MODEL="${MODEL:-claude-sonnet-5-5}"

RG="$RG" FUNC="$FUNC" bash "$(dirname "$0")/deploy-functions.sh"

echo "Linking $FUNC to $SWA as its /api backend"
FUNC_ID=$(az functionapp show -g "$RG" -n "$FUNC" --query id -o tsv)
az staticwebapp backends link -n "$SWA" -g "$RG" --backend-resource-id "$FUNC_ID" --backend-region "$LOCATION" -o none

cat <<DONE

Done. Note these for future deploys:
  RG=$RG FUNC=$FUNC bash infra/deploy-functions.sh

You can now remove ANTHROPIC_API_KEY from the Static Web App's settings; the Function App has it.
DONE
