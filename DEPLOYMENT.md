# Deploying UNO to Cloudflare Workers Free

## Local verification

1. Install Node.js 24 with npm. Run these commands at the project root in one operating system. Native packages in `node_modules` differ between Windows and Linux. Use a separate checkout when switching platforms. The lockfile pins Wrangler. No global CLI is required.

   ```sh
   npm ci
   npm run assets -- --verify
   npm test
   npx playwright install --with-deps chromium
   npm run test:e2e
   npm run build
   node scripts/check-persistence.mjs
   npx wrangler deploy --dry-run
   ```

2. Check the dry run lists `env.ROOMS (Room)` and `env.HUB (Hub)`. Local tests use an isolated SQLite directory and an ignored local PIN. The restart check uses HTTPS on loopback port 8792, trusts the local development certificate in the test browser, and verifies that two seats recover their hands and turn after restarting Wrangler. The dry run checks bundling and bindings. It cannot confirm account permissions, edge behavior, deployed secrets or production traffic.

## Release steps for the operator

3. Use a Workers Free account. In **Workers & Pages**, register the account's `workers.dev` subdomain if prompted. In `wrangler.jsonc` confirm the name `fliprush` is unused in this account or choose a different name before the first deployment. Keep that name for updates. Keep the compatibility date, entry point `worker/index.ts`, both bindings and the `v1` migration with `new_sqlite_classes` for **Room** and **Hub**. Wrangler creates both SQLite namespaces on the first deploy. Hub uses the SQLite-backed key-value API. Room stores a JSON snapshot in a SQLite table. No D1, KV namespace, R2 bucket, Pages site or external socket server is needed.

4. Sign in and verify the target account.

   ```sh
   npx wrangler login
   npx wrangler whoami
   ```

   If multiple accounts are available, select the intended one or set `CLOUDFLARE_ACCOUNT_ID` in the deployment shell. Confirm permission to publish Workers and manage Durable Objects. The application needs no frontend environment variables.

5. For the full private-room feature set, create an ignored file named `.env.fliprush` at the project root. Include only the line `CHEAT_PIN=NNNNNN`, replacing the placeholder with six private digits. Keep it out of Git, `public/`, `dist/`, `VITE_*` and Wrangler's plaintext configuration. The local `.dev.vars` is separate. The optional Worker variable `PRIVATE_CONTROLS=off` disables the feature. Leave it unset for normal operation. Standard multiplayer works without either variable.

6. **Only when ready to publish**, run the following from the verified build. The [Wrangler deploy command](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy) uploads the secret together with the Worker and static assets.

   ```sh
   npx wrangler deploy --secrets-file .env.fliprush
   npx wrangler secret list
   ```

   Keep the PIN in a secure store and remove the temporary plaintext file. Check the secret name appears in the list. To rotate it later, run `npx wrangler secret put CHEAT_PIN` and enter the new six digits at the prompt. Rotation affects future unlocks. Existing authorized seats persist. For subsequent code releases with the secret already configured, use `npm run deploy`. See [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

7. Copy the HTTPS URL printed by Wrangler, usually `https://fliprush.<account-subdomain>.workers.dev`. It is also under the Worker's **Settings → Domains & Routes**. The root serves the Vite app. Static assets are served from `dist/` and `/api/*` runs the Worker first. Keep SPA fallback and same-origin routing enabled. If using a custom domain later, share links from that domain consistently. Cookies and seat recovery are scoped to the original hostname and room path.

## Checks after deployment

8. Open `/api/health` on the public origin and expect JSON with `ok` true. Create a private room and verify the six-digit code. Open its `/?join=123456` invitation with the actual code in a second browser profile or phone. Check for a successful WebSocket upgrade at `wss://<host>/api/room/<code>` and a secure HttpOnly seat cookie. Verify both players see the same counts, active turn, preparation deadline and penalty. Refresh one player during a partial draw and check `/?room=<code>` restores the seat without duplicate draws. Test real Safari and Android Chrome with touch dragging and a large expanded hand.

9. Confirm HTML revalidates, hashed JS/CSS use immutable one-year caching, card faces cache for seven days and the two branded SVGs revalidate. Check that API requests bypass static fallback. Do not cache room responses or override WebSocket upgrades. Share the URL only after checking the supplied artwork's distribution permissions.

## Free-tier capacity

The architecture fits Workers Free for light play. Actual usage depends on traffic and other projects in the account.

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) include 100,000 Worker requests per day, 10 ms CPU per HTTP invocation, 128 MB memory, 20,000 assets per version and 25 MiB per file. [Static asset requests](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) are free. API requests invoke the Worker.
- [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) lists 100,000 requests and 13,000 GB-s of duration daily, 5 million SQLite rows read and 100,000 written daily, and 5 GB total storage. The Free plan requires SQLite. Incoming WebSocket messages count at 20 per request for billing. Upgrades, RPC and alarms also contribute. Room sockets use hibernation and automatic ping replies.
- A saved move writes a room snapshot and schedules an alarm. Alarm writes count too. Manual draws each save separately. Monitor Worker errors and CPU, Durable Object requests, duration, reads, writes and storage in Cloudflare. Free-tier exhaustion can interrupt matches until daily limits reset at 00:00 UTC. Six hours without activity expires a room. This game has no permanent match archive.
