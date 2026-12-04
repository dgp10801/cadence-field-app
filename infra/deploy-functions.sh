#!/usr/bin/env bash
# Deploys functions/ to the Function App. Run in Cloud Shell from the repo root after pulling changes:
#   RG=<resource group> FUNC=<function app name> bash infra/deploy-functions.sh
set -euo pipefail
: "${RG:?Set RG}"; : "${FUNC:?Set FUNC}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
cp -r "$ROOT/functions/." "$TMP/"
rm -rf "$TMP/node_modules"
(cd "$TMP" && npm ci --omit=dev --no-audit --no-fund >/dev/null && zip -qr "$TMP.zip" . -x "*.test.js")
az functionapp deployment source config-zip -g "$RG" -n "$FUNC" --src "$TMP.zip" -o none
rm -rf "$TMP" "$TMP.zip"
echo "Deployed functions to $FUNC"
