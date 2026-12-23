# Sprig • meal journal

Personal, single-household PWA. The public GitHub Pages folder is docs. No account data, plan exports, credentials, telemetry or third-party runtime requests are bundled. Each installation starts empty. The owner chooses their own Cloudflare Worker. This project has no dependency on a PC remaining online.

## Local preview and tests

Run `python -m http.server 8000 --bind 127.0.0.1 --directory docs` from the project root, then visit http://127.0.0.1:8000/. Use localhost or HTTPS for Web Crypto and offline caching. Change the service worker cache version for every shell release.

- Node 22+ • `node tests/worker.mjs` uses in-memory storage, a simulated clock and a fake push endpoint.
- Python with Playwright and Chrome • `python tests/browser.py` uses a synthetic serving. Optionally pass the private plan path for a 28-entry integration test. Set CHROME_PATH if necessary. Mock pairing is isolated to fresh contexts. This is not an iPhone delivery test.

## Free deployment

1. Publish only generic source from a public GitHub Free repository. Select Settings → Pages → Deploy from a branch → main → /docs. Never put private imports inside the repository. Keep every page on the same origin trusted, including sibling GitHub Pages projects. Prefer a dedicated origin for stronger separation.
2. Use a personal Workers Free account with no upgrade. Check worker/wrangler.toml ORIGIN against the exact HTTPS Pages origin, without a path. Set the VAPID contact in worker/index.mjs to a valid owner URL for a different project. The Worker uses one SQLite Durable Object, alarms and a workers.dev address. No paid plan, external database, third-party relay or scheduled build is needed. Free quotas are shared and exhaustion can stop reminders.
3. Run `node tools/setup.mjs` once on a trusted computer. Keep the owner token and Worker secrets in the generated home directory outside git. Back them up privately. The encryption key is separate. Using an authenticated Wrangler CLI in worker/, confirm the personal account, deploy the initially closed Worker, and use `wrangler secret bulk <absolute-path-to-secrets.json>` for OWNER_HASH and VAPID. Check the deployment and bindings. Never paste secrets into logs, chat, Pages, code, or the repo.
4. On the owner device, import the private plan under Devices and connect the Worker with owner.txt using Connect owner. Store the displayed recovery key in a password manager separately from encrypted backups. The owner token alone cannot decrypt a lost journal.
5. On iPhone install from Safari with Share → Add to Home Screen. Open from that icon and pair with the Worker URL and a one-use code from Devices on the owner. The QR opens a URL fragment, which Safari may open separately from the installed app. Prefer manual paste in that case. Grant push on the installed app, then test. Confirm that a logged serving appears across devices and test 2h and 4h delivery with the app closed. Check Focus settings and network. Verify scheduling after editing or skipping a meal.

## Behavior and privacy

- Today keeps one dish per slot per planned date. Choose a recipe or enter your own. The first log snapshots the nutrients and cost. Edit planned servings before logging. Log snacks as one sitting. Missing answers are excluded from averages. A time defaults to the current local minute.
- Preferences match comma-separated terms literally. Recipe order adds 0.15 per matching favorite to a taste score starting with two neutral votes, and subtracts 6 for any avoid match. This cannot validate allergens. Timers run in the visible page. Follow package directions.
- Groceries uses manual prices and stock. Required packs round up. Editing the menu does not automatically recalculate the shopping list. Spending compares payments to the selected month's baseline. Waste is already included in purchases. Insights show taste, takeout urges and fullness per cost and calorie. Exported CSV is plaintext.
- The browser encrypts the journal with its own random AES-256-GCM key and fresh IVs. Pairing uses a fresh 32-byte secret, a domain-separated HKDF ticket, and a separately wrapped journal key. The Worker stores the ticket hash and wrapped key for one redemption with 10-minute validity. Only the owner invites or revokes. Revocation stops future access and pushes but cannot erase another device's previous copy. Protect installed devices. Browser storage contains the local key and device token. This does not protect against malicious same-origin scripts or an unlocked browser.
- The Worker sees the authenticated request, encrypted data size, scheduling timestamps, device IDs and push endpoints. Push requests are VAPID-signed and empty. The service worker displays a generic check-in and opens Reminders. Simultaneous reminders share one alert. Late or missed delivery is possible. Offline changes queue until reopening or reconnecting. Check for a synced indicator before closing.
- On revision mismatch, merge per record by edit timestamp with a nonce tie break. Two edits to the same meal can overwrite each other. Use one tab per device. Keep clocks accurate. Archive before reaching 400,000 encoded characters or 80 pending alerts. Use Devices to download an encrypted backup and restore with its original key. Keep personal JSON outside the publish tree.

QR library adapted from qrcode-terminal's bundled Kazuhiko Arase QRCode code, with local module wrappers. See docs/qr-license.txt.
