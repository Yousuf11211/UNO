# UNO

A private multiplayer color-matching game for 2–8 friends. React, Motion, Tailwind CSS and Vite serve the interface. A Cloudflare Worker routes each six-digit room code to a SQLite-backed Durable Object that owns the match.

## Local play

Use Node.js 24 and npm. From the repository root, run the following commands.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:8787. To play as two people on one computer, use two different browser profiles or use one normal window and one private window. Tabs in the same profile share a seat. Joining the same room in another tab moves your connection there.

The first local start generates an ignored `.dev.vars` containing a random six-digit `CHEAT_PIN`. Read that file locally to use it or set your own value there. Restart Wrangler after changing it. Keep the PIN out of client environment variables, URLs, screenshots, Git and chat.

## Cloudflare deployment

See [the deployment guide](DEPLOYMENT.md) for free-tier limits, setup, secrets, checks and release commands. The local Worker and dry run do not publish the game.

## Play

- Pick an avatar, type or roll a nickname and create a game. A private room is unlisted. Anyone with its code can join before play starts. Public lobbies also appear under Join Game.
- The host can change settings and remove players in the lobby. Everyone else must be connected and ready. Editing rules clears readiness.
- Open **Room chat** in the top bar to type a message or tap a quick reply. Tap the arrow for more replies. New messages briefly appear above the sender’s avatar. Read the full text in chat. The host can turn off bubbles in **House rules**. A badge counts unread messages. Chat stays available during play and between rounds. The turn timer keeps running. Each player can see up to 50 recent messages sent since they joined, including after reconnecting. Messages expire with the room. Each player can send up to five messages per ten seconds, with a 200-character limit per message.
- The deal proceeds face down in seat order. After the last arrival, a shared ten-second preparation period begins. At zero each player sees only their own hand. Bright cards are legal on your turn. Drag cards onto the discard pile. Taps only inspect. With a keyboard, select with Enter or Space, then press P to confirm. Use the grid control for large hands and scroll vertically along the edges. Sorting is local.
- Match the active color, number or symbol. Black cards and wilds let you choose a color. Draw one to pass. Skip jumps a player. Reverse changes direction and acts like skip with two players.
- Stack +2 on +2 or +4 on +4 in any color by default. The host can turn off stacking or allow mixed +2 and +4 stacks in **House rules**. Tap **DRAW** once per card. The first tap commits you to the penalty, and the final draw ends your turn.
- By default a final +2 or +4 keeps the round open until the stack is paid. In a two-player game, if your opponent stacks another +2 on your last +2, you draw four and play continues. After payment, the first player who emptied their hand and still has no cards wins. Turning off final-card stacking or all stacking makes the last card win immediately. Other final cards always win immediately.
- An expired turn normally passes without a draw. An unpaid penalty stays with that seat, combines with any new penalty on its next turn and must then be drawn without stacking. During a final stack, a timeout draws the remaining penalty automatically. Each manual penalty draw resets the clock. Penalties have a 30-second limit in untimed rooms. Disconnected debtors get up to 15 seconds to reconnect before the turn passes.
- When a play leaves one card, press **Call UNO**. By default, the server rejects **Forgot to say UNO** reports for the first three seconds. After that, the first valid call or report wins. A successful report costs the player two cards by default. The next play, draw, bonus draw or turn timeout closes the opportunity. The host can disable the three-second protection in **House rules** or turn off catches by setting **Missed call** to **Off**.
- Play Again lets the host start another deal when everyone is online. Return to Lobby resets the round and keeps seats.
- Match color and number for a Match Token. Hold up to two. Spend one for a bonus draw without yielding the turn. The host may disable tokens or configure a one-to-three-card draw.
- The 112-card deck has two copies of each regular color’s numbers, +2, reverse and skip, plus four black wilds and four black wild +4s. Expanded mode adds all remaining artwork once.
- When the last available draw is taken, the server shuffles older discards into the pile and retains the active discard and chosen color. A private reservation stays with its owner. Penalties stop at the number available. Empty draws pass. A full cycle of passes with no draw or legal move ends the round. Fewest cards wins, breaking ties in seat order.
- Offline auto-draw applies only to ordinary turns. After five seconds offline the seat draws one and passes if the regular clock has not expired. With both settings off, ordinary turns wait for that player. A connected player inherits hosting after a 30-second host absence. Rooms expire after six hours without player activity.

## Private controls

New private rooms allow access when the server has a six-digit secret. Set the Worker variable `PRIVATE_CONTROLS` to `off` to disable it. Public rooms always reject access. In a private room activate the UNO emblem five times in four seconds by tapping, clicking or using the keyboard. The gesture settings are in `src/main.tsx`. Repeat the gesture to reopen. All privileges are checked on the server. Five failures per client IP in a minute block further attempts until that window ends.

One seat can hold powers. Choose starting cards in the lobby and leave slots empty to fill randomly. During preparation, choose a slot and then its replacement. The next slot is selected automatically. In play, search the available pile by color, number or action. Add cards, return all but the last card, replace a selected card even off turn, or reserve a specific instance for your next draw. The preview shows the next five unreserved cards, top first. Reveal hands is optional.

Closing hides the panel and retains the reservation. Reset cancels the reservation and clears unstarted selections. Lock also requires entering the PIN again. The seat stays reserved across refreshes and rematches. A scoped HttpOnly cookie recovers the seat. Clearing cookies or moving to another browser loses that credential.

## Verification

```sh
npm test
npx playwright install --with-deps chromium
npm run test:e2e
node scripts/check-persistence.mjs
npx wrangler deploy --dry-run
```

The browser suite builds the app, starts an isolated local Worker on port 8788 and uses independent Chromium contexts, including mobile emulation. Run it with the default single worker because the PIN lockout test shares the local IP with the other sessions. The optional persistence script restarts a second isolated local Worker over HTTPS. GitHub Actions runs the unit, browser and dry-run checks on pushes and pull requests. The workflow does not publish the game.

## Code and artwork

- `src/game.ts` owns rules, transfers, turn handling and seat-specific projections. Each action mutates an isolated snapshot. The server persists a snapshot only on success.
- `src/presentation.ts` schedules flights from the shared deal deadline and presents confirmed moves. Reconnecting clients resume the current deal or use the latest snapshot.
- `worker/index.ts` handles room allocation, session cookies, WebSockets, alarms, public listings and PIN validation.
- `src/cards.json` maps all 75 logical IDs to source files and public paths. `scripts/cards.mjs` accepts PNG, WebP and SVG names. Run `npm run assets -- --verify` to regenerate and compare PNG scanlines.
- `Individual/` holds the supplied 965 × 1507 RGBA PNG originals. Delivery files retain resolution, channel depth, metadata and identical scanlines with lossless IDAT compression. No license file, blank templates or back was present in the supplied directory. No license is inferred for those assets. Confirm distribution rights before publishing. The UNO back and emblem are in `public/back.svg` and `public/uno.svg`.
