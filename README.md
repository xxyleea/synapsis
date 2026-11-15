# Synapsis

> 🚧 **Work in progress.** This is an early prototype built for Nova Youth 2026 (HKU). Expect rough edges, missing features and things that change.

**Synapsis is a multiplayer AI workspace.** Instead of everyone on a team using their own AI chat and stitching results together by hand, the whole team and a set of shared AI agents work in one live room.

![Synapsis prototype: two threads side by side with agents posting findings](synapsis-deck/shots/shot2.png)

## The idea

- **One shared room.** Everyone sees every prompt and every AI answer in real time.
- **Threads as branches.** Work splits into threads where agents work in parallel, like branches in Git, without needing Git.
- **Conflict detection.** If two teammates give an agent opposite instructions, it stops and asks the team to decide.
- **AI merge requests.** The team reviews and approves which findings become shared memory, and every agent reads from that memory afterwards.

## What's in this repo

| Folder | What it is |
|---|---|
| [`synapsis-live/`](synapsis-live) | Working prototype: a real-time Node.js server and browser client. Agents run on Claude when an API key is set, or fall back to scripted replies. |
| [`synapsis-demo/`](synapsis-demo) | Single-file, fully scripted demo of the experience. Open `index.html` in a browser, no setup needed. |
| [`synapsis-deck/`](synapsis-deck) | The pitch deck ([PDF](synapsis-deck/Synapsis_Pitch_Deck.pdf)) and product screenshots. |

## Run the prototype

Requires Node.js 18 or newer.

```bash
cd synapsis-live
npm install
npm start
```

Then open `http://localhost:3000`. Teammates on the same Wi-Fi can join using the network address the server prints.

To use live Claude agents, set `ANTHROPIC_API_KEY` before `npm start`. Without it, agents use scripted replies so the demo still works. See [`synapsis-live/README.md`](synapsis-live/README.md) for a two-minute walkthrough and all the settings.

## Screenshots

<details>
<summary>More screenshots</summary>

![](synapsis-deck/shots/shot1.png)
![](synapsis-deck/shots/shot3.png)
![](synapsis-deck/shots/shot4.png)
![](synapsis-deck/shots/shot5.png)
![](synapsis-deck/shots/shot6.png)
![](synapsis-deck/shots/shot7.png)
![](synapsis-deck/shots/shot8.png)

</details>

## Status and known limits

- State lives in memory: restarting the server starts a fresh room.
- No accounts or authentication yet.
- Instruction-conflict detection uses simple keyword rules for now.
- The token counter is a placeholder.

## Team

Built by Jongree, Lia and Utku.
