#!/usr/bin/env bash
# GitHub-hosted CI only. Avoid apt update on runners that already contain
# Chromium's native libraries; still require a real browser launch.
set -euo pipefail
case "${1:-}" in
  @finance/admin|@finance/api|@finance/web) scope="$1" ;;
  *) echo "Unsupported Playwright workspace" >&2; exit 2 ;;
esac
smoke() {
  pnpm --filter "$scope" exec node --input-type=module -e 'import {chromium} from "@playwright/test"; const browser=await chromium.launch(); try {const page=await browser.newPage(); await page.setContent("<h1>CI</h1>"); if(await page.locator("h1").textContent()!=="CI") throw new Error("CHROMIUM_SMOKE_FAILED");} finally {await browser.close();}'
}
pnpm --filter "$scope" exec playwright install chromium
if ! smoke; then
  pnpm --filter "$scope" exec playwright install --with-deps chromium
  smoke
fi
