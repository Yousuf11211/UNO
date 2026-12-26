# FlipRush

A private multiplayer color-matching game for 2–8 friends. React, Motion, Tailwind CSS and Vite serve the interface. A Cloudflare Worker routes each six-digit room code to a SQLite-backed Durable Object that owns the match.

## Local play

Use Node.js 24 and npm. From the repository root, run the following commands.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:8787. To play as two people on one computer, use two different browser profiles or use one normal window and one private window. Tabs in the same profile share a seat. Joining the same room in another tab moves your connection there.

The first local start generates an ignored `.dev.vars` containing a random six-digit `CHEAT_PIN`. Read that file locally to use it or set your own value there. Restart Wrangler after changing it. Keep the PIN out of client environment variables, URLs, screenshots, Git and chat.

## Deploy a room server

Use a Cloudflare account with Workers enabled. Choose a unique Worker name in `wrangler.jsonc` if needed. Run these commands in order.

```sh
npx wrangler login
npm run deploy
npx wrangler secret put CHEAT_PIN
```

Enter exactly six digits at the Wrangler prompt. Standard games work without a secret. The PIN is global to this deployment and distinct from room codes. Change it with the same command. A change affects future unlocks. It does not revoke a seat already authorized in a room.

Use the resulting HTTPS address on phones and desktops. Create a room there and share the invitation from its lobby. Localhost links work only on the local device. One deployment serves both static files and same-origin WebSockets. The initial migration provisions both Durable Object classes. No separate database or paid API is needed.

SQLite-backed objects and hibernatable sockets are designed for light private use on Workers Free. Counts depend on traffic, connections, game length and persistence. Check [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) before running larger events.

## Play

- Pick an avatar, type or roll a nickname and create a game. A private room is unlisted. Anyone with its code can join before play starts. Public lobbies also appear under Join Game.
- The host can change settings and remove players in the lobby. Everyone else must be connected and ready. Editing rules clears readiness.
- Match the active color, number or symbol. Black cards and wilds let you choose a color. Draw one to pass. Skip jumps a player. Reverse changes direction and acts like skip with two players.
- Draw penalties normally apply immediately and skip the recipient. With stacking enabled, play another +2 or +4 to pass the total along or draw the debt.
- Toggle **Last card!** before going from two cards to one. The default missed-call penalty is two cards. Play the last card to win. Rematches return to the lobby.
- Match color and number for a Match Token. Hold up to two. Spend one for a bonus draw without yielding the turn. The host may disable tokens or configure a one-to-three-card draw.
- The 112-card deck has two copies of each regular color’s numbers, +2, reverse and skip, plus four black wilds and four black wild +4s. Expanded mode adds all remaining artwork once.
- When the last available draw is taken, the server shuffles older discards into the pile and retains the active discard and chosen color. A private reservation stays with its owner. Penalties stop at the number available. Empty draws pass. A full cycle of passes with no draw or legal move ends the round. Fewest cards wins, breaking ties in seat order.
- With auto-draw enabled a disconnected player gets up to five seconds on their turn. Turning off both the timer and auto-draw means play waits for that player. A connected player inherits hosting after a 30-second host absence. Rooms expire after six hours without player activity.

## Private controls

Enable **Secret PIN powers** in a private lobby. All guests see a warning. Use the key button in the header to enter the PIN. Five failures per client IP in a minute block further attempts until that window ends.

One seat can hold powers. Choose starting cards in the lobby and leave slots empty to fill randomly. In play, search the available pile by color, number or action. Add cards, return all but the last card, replace a selected card even off turn, or reserve a specific instance for your next draw. The preview shows the next five unreserved cards, top first. Reveal hands is optional.

Closing hides the panel and retains the reservation. Reset cancels the reservation and clears unstarted selections. Lock also requires entering the PIN again. The seat stays reserved across refreshes and rematches. A scoped HttpOnly cookie recovers the seat. Clearing cookies or moving to another browser loses that credential.

## Verification

```sh
npm test
npx playwright install --with-deps chromium
npm run test:e2e
npx wrangler deploy --dry-run
```

The browser suite builds the app, starts an isolated local Worker on port 8788 and uses independent Chromium contexts, including mobile emulation. GitHub Actions runs these checks on pushes and pull requests. The workflow does not publish the game.

## Code and artwork

- `src/game.ts` owns rules, transfers, turn handling and seat-specific projections. Each action mutates an isolated snapshot. The server persists a snapshot only on success.
- `worker/index.ts` handles room allocation, session cookies, WebSockets, alarms, public listings and PIN validation.
- `src/cards.json` maps all 75 logical IDs to source files and public paths. `scripts/cards.mjs` accepts PNG, WebP and SVG names. Run `npm run assets -- --verify` to regenerate and compare PNG scanlines.
- `Individual/` holds the supplied 965 × 1507 RGBA PNG originals. Delivery files retain resolution, channel depth, metadata and identical scanlines with lossless IDAT compression. No license file, blank templates or back was present in the supplied directory. No license is inferred for those assets. Confirm distribution rights before publishing. The original lightning back is in `public/back.svg`.
