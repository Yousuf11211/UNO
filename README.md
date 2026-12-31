# UNO — Real-Time Multiplayer Card Game

> **Play a round with 2–8 friends in the browser.**
>
> Share a six-digit room code, choose your house rules, and race to empty your hand. Save a +2 for the last turn if you dare. Your opponent can send it right back.

![Players](https://img.shields.io/badge/players-2%E2%80%938-7544f5.svg)
![Client](https://img.shields.io/badge/React-19-087ea4.svg)
![Runtime](https://img.shields.io/badge/Node.js-24-339933.svg)
![Backend](https://img.shields.io/badge/Cloudflare-Workers-f38020.svg)
![Storage](https://img.shields.io/badge/storage-SQLite-044a64.svg)

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Gameplay and house rules](#gameplay-and-house-rules)
- [Installation](#installation)
- [Essential commands](#essential-commands)
- [Usage and web interface](#usage-and-web-interface)
- [Security and troubleshooting](#security-and-troubleshooting)
- [Technology stack](#technology-stack)
- [Educational value](#educational-value)
- [Contributing](#contributing)
- [License](#license)
- [Disclaimer](#disclaimer)
- [Acknowledgments](#acknowledgments)
- [Contact and support](#contact-and-support)
- [Additional resources](#additional-resources)

---

## Overview

UNO is a multiplayer card game for desktop and mobile browsers. Pick a nickname and avatar, then host a room or join a friend. Each player sees their own hand, the shared discard pile, the active color, and how many cards everyone else holds.

The server checks each move and saves the match after it accepts an action. If you refresh during a draw penalty, you can return to the same seat and finish drawing the cards you still owe.

---

## Features

- **Public and unlisted rooms.** Browse open public lobbies or invite friends with a link or room code.
- **Custom house rules.** Choose the starting hand size, turn timer, stacking rules, missed-call penalty, and deck.
- **Live room chat.** Type a message or choose from ten quick replies. New messages appear in speech bubbles above the sender’s avatar for 4.5 seconds.
- **Flexible hand controls.** Drag cards with a mouse or touchscreen, play with the keyboard, or expand a large hand into a scrollable grid.
- **Rematches.** Deal another round with the same players or return to the lobby to adjust the rules.

---

## Architecture

```text
Players’ browsers · React + TypeScript
          ↕ HTTP and WebSockets
Cloudflare Worker
          ├── Static assets · Vite build
          ├── Hub Durable Object · public room directory
          └── Room Durable Object · one per room code
                    ├── Game rules, turns and timers
                    ├── Player-specific updates
                    └── SQLite · match snapshot and room chat
```

The [Worker](worker/index.ts) routes each room code to its own Durable Object. The room rejects moves from an earlier round or game revision. The [game engine](src/game.ts) checks whose turn it is and which cards are legal. After a move, the room sends each browser an updated view over its WebSocket connection.

Chat travels over the same connection. Sending a message leaves the hand, game revision, and turn deadline unchanged.

---

## Gameplay and House Rules

Match the active color, number, or symbol. A wild lets you choose the next color. Skip jumps over the next player. Reverse changes direction and gives you another turn in a two-player game.

Hosts can adjust these settings in **Create Game** or **Room settings**. Expand **House rules** for stacking, UNO protection, chat bubbles, and other options.

| Setting | Default | How it works |
| --- | --- | --- |
| Room size | 4 seats | Choose a limit from 2 to 8 players. |
| Starting hand | 7 cards | Deal 3–10 cards per player. |
| Turn timer | 30 seconds | Choose a timed turn or unlimited play. Draw penalties still have a 30-second timer in unlimited rooms. |
| Stacking | On | Play +2 on +2 or +4 on +4 in any color to pass the total along. |
| Mixed stacking | Off | Enable it to combine +2 and +4 in the same stack. |
| Final-card stacking | On | A final +2 or +4 keeps the round open until the penalty is settled. |
| UNO protection | 1 second | Opponents must wait before reporting a missed call. |
| Missed call | Draw 2 | Set the penalty to 1–3 cards or turn catches off. |
| Match Tokens | Draw 1 | Match both color and number to earn a token. Hold up to two. Spend one to draw and keep your turn when you owe no penalty. The host can set the bonus to 1–3 cards or turn it off. |
| Deck | Classic, 112 cards | The expanded deck includes all 75 card designs. |
| Chat bubbles | On | Turn off the pop-ups while keeping room chat available. |
| Offline auto-draw | On | After five seconds offline, a player on an ordinary turn draws one and passes if the turn timer has not already expired. |

### What happens when your last card is a +2?

Suppose you play your last +2 in a two-player game. Your opponent can draw two, giving you the win, or stack another +2. If they stack and still have cards left, you draw four and the game continues. If their +2 was also their last card, they win once you finish drawing.

In a longer chain, the first player who emptied their hand and still has no cards after payment wins. Turning off stacking or final-card stacking makes the last card win immediately.

### Drawing, timeouts, and reshuffles

- Tap **DRAW** once per card. The first tap commits you to the penalty. Each draw resets the timer, and the last draw ends your turn.
- If a normal penalty times out, the unpaid amount follows you to your next turn and cannot be stacked. During a final stack, the server draws the remaining penalty automatically.
- When the draw pile runs out, older discards are shuffled back in. Players keep their hands, the top discard stays in place, and the active color stays the same.
- If nobody can draw or play for a full cycle of passes, the player with the fewest cards wins. Seat order breaks ties.

---

## Installation

Install Git, Node.js 24, and npm. Run the following commands in a terminal.

1. **Clone the repository and install dependencies.**

   ```sh
   git clone https://github.com/Yousuf11211/UNO.git
   cd UNO
   npm ci
   ```

2. **Build and start the local game.**

   ```sh
   npm run dev
   ```

3. **Open [the local game](http://127.0.0.1:8787).** To try a two-player round on one computer, use two browser profiles or one regular window and one incognito window. Two tabs in the same profile share a seat.

Wrangler runs the Worker and SQLite-backed rooms locally. The development command builds the frontend before starting the server. Run it again after editing the frontend to serve a fresh build.

---

## Essential Commands

Run these commands from the repository root.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Build the game and serve it locally on port 8787. |
| `npm run build` | Prepare card assets, type-check the client and Worker, and build the frontend into `dist/`. |
| `npm run assets -- --verify` | Rebuild the card assets and verify PNG scanlines against the originals. |
| `npm test` | Run the game rules and hand layout tests. |
| `npx playwright install --with-deps chromium` | Install Chromium and its dependencies for browser tests. |
| `npm run test:e2e` | Build the app and run multiplayer browser tests on port 8788. |
| `node scripts/check-persistence.mjs` | After a build, verify seat, hand, and turn recovery across a local Worker restart. |
| `npx wrangler deploy --dry-run` | Check the Worker bundle and bindings locally after a build. |
| `npm run deploy` | Build and **publish** the game to the configured Cloudflare account. |

Review the [deployment guide](DEPLOYMENT.md) before publishing. The [GitHub Actions workflow](.github/workflows/check.yml) runs tests and a deployment dry run on pushes and pull requests.

---

## Usage and Web Interface

1. **Create or join a room.** Choose a nickname and avatar. Select **Create Game** to host or **Join Game** to enter a code or browse public rooms.
2. **Gather the players.** Share the invitation link. Guests select **Ready up**, then the host selects **Start Game**. Changing settings clears readiness.
3. **Inspect your hand.** After the face-down deal, a shared ten-second countdown runs before the cards turn over. Use **Sort** or **Expand hand** to organize your view.
4. **Take a turn.** Bright cards are playable. Drag one onto the discard pile. A tap selects a card for inspection. With a keyboard, select it with **Enter** or **Space**, then press **P** to play. Draw one card to pass an ordinary turn.
5. **Call UNO.** When a play leaves you with one card, press **Call UNO**. The server rejects **Forgot to say UNO** reports during the first second by default. After that, the first valid call or report wins. The next play, draw, or timeout closes the opportunity.
6. **Chat with the room.** Open the speech icon in the top bar. Type a message or tap the arrow for more replies, including “I’ve got a +2!” The badge counts unread messages. Your turn timer keeps running while you chat.
7. **Start another round.** Choose **Play Again** for another deal or **Return to Lobby** to change the room settings.

---

## Security and Troubleshooting

An unlisted room stays out of the public directory. Anyone with its code can join while seats are available in the lobby. Share invitations only with the players you want to invite.

| Symptom | What to check |
| --- | --- |
| The second tab takes over the first player’s seat. | Use a separate browser profile for each player. |
| You cannot recover your seat. | Reopen the same room on the original hostname and browser profile. Clearing site cookies removes the seat credential. Rooms expire after six hours of inactivity. |
| **Start Game** is disabled. | You need at least two players. All seats must be online, and every guest must select **Ready up** after the last settings change. |
| A move is rejected because the game updated. | Check the current turn and hand before trying again. The server rejects moves sent against an older game state. |
| Chat is missing earlier messages. | Each player can see up to 50 recent messages sent since they joined. Messages expire with the room. |
| Chat asks you to slow down. | Each player can send five messages per ten seconds. Each message can contain up to 200 characters. |
| The local build fails after switching between Windows and WSL. | Run `npm ci` in the environment that will run the game. Use separate checkouts if you regularly switch platforms. |

---

## Technology Stack

| Component | Technologies |
| --- | --- |
| Browser interface | React 19, TypeScript, Tailwind CSS, Motion, Lucide |
| Multiplayer server | Cloudflare Workers, Durable Objects, WebSockets |
| Persistence | SQLite |
| Build and development | Node.js 24, npm, Vite, Wrangler |
| Testing and automation | Vitest, Playwright, GitHub Actions |

---

## Educational Value

Trace a stacked draw through the code. [Hand controls](src/hand.tsx) capture the play, the [Worker](worker/index.ts) checks the request, and the [game engine](src/game.ts) updates the penalty. The [presentation layer](src/presentation.ts) animates the confirmed move. The [multiplayer tests](tests/matches.spec.ts) show how the same turn looks to two browsers and what happens when one reconnects.

---

## Contributing

For a rule change, describe the starting hands, turn order, actions, and expected result. Add a regression test in [tests/game.test.ts](tests/game.test.ts). For interface changes, include the browser and screen size and check both touch and keyboard controls.

Run `npm test` and `npm run test:e2e` before opening a pull request. Keep the default single-worker browser test configuration.

---

## License

This repository has no top-level license file. Third-party dependencies carry their own licenses.

---

## Disclaimer

This is an independent game project. Confirm permission to use the supplied card artwork and branding before distributing or publishing a build.

---

## Acknowledgments

The original card faces are in [Individual](Individual/). The [asset script](scripts/cards.mjs) prepares them for the browser. Outfit and Luckiest Guy provide the typography, and Lucide supplies the interface icons.

---

## Contact and Support

[Open a GitHub issue](https://github.com/Yousuf11211/UNO/issues) with the number of players, house rules, browser, and steps to reproduce the problem. Include what you expected and what happened. Hide room codes, invitation links, and chat messages in screenshots.

---

## Additional Resources

- [Deployment guide](DEPLOYMENT.md)
- [Worker configuration](wrangler.jsonc)
- [Room and chat tests](tests/rooms.spec.ts)
- [Card artwork manifest](src/cards.json)
- [Continuous integration workflow](.github/workflows/check.yml)

---

<div align="center">

**UNO · Real-time multiplayer for 2–8 players**

</div>
