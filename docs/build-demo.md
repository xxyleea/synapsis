# Live demo: a hackathon team builds Synapsis, with Synapsis

**The story:** Lia (product, business) and Utku (developer) have 48 hours to win a hackathon.
They start an empty Synapsis server. With live AI agents, they pick the idea, the business model,
the pitch deck and the build plan. The idea they land on is Synapsis itself.

Runs on the real model through aicodewith.ai. About 8 minutes.

## 0. Before you go on stage

1. In `synapsis-app/.env.local` add your key, then restart the dev server:
   ```
   AICODEWITH_API_KEY=<your key>
   AICODEWITH_MODEL=claude-sonnet-5-5
   AICODEWITH_BASE_URL=https://api.aicodewith.ai/v1
   ```
   Remove the old `OPENROUTER_*` lines; they are no longer read.
2. Open two windows side by side:
   - **Lia:** `http://localhost:3100`
   - **Utku:** a second browser or a private window. Lia sends the invite link in step 2; Utku swaps `localhost` for `127.0.0.1` in it.
3. Check: the token pill in the top bar reads **Live** after the first agent reply.

## 1. Start the server (Lia)

On the landing page:
- Team name: `Synapsis Hack`
- Keep **Hackathon team** ticked
- Click **Create**, then join as `Lia`

> "Friday 7pm, hackathon starts. Empty server, two people, no idea yet."

## 2. Invite the teammate

Lia: server menu (team name, top left) → **Copy invite link**. Utku opens it and joins as `Utku`.
Both now appear in **Members**. Click Utku's row to open his profile card.

## 3. Create the hackathon channel (Lia)

Click **+** next to Channels:
- Name: `hackathon`
- Goal: `Win the 48h hackathon: idea, business model, pitch deck and demo · budget HK$5k`

> "The goal and the budget go in once. Every agent reads them."

## 4. Split the work

In `#hackathon` click **Split**. The rows are pre-filled:

| Sub-thread | Owner | Due |
|---|---|---|
| ideation | Lia | Sat 12:00 |
| business-model | Lia | Sat 18:00 |
| pitch-deck | Utku | Sun 10:00 |
| build | Utku | Sun 10:00 |

Click **Create 4 sub-threads**. Each one gets its own agent: Ideation, Business, Pitch and Code.

## 5. Ideation, live

Open `↳ ideation`. The Ideation Agent posts first ideas from the model. Steer it toward Synapsis:

`@Ideation our pain: in group projects decisions get lost between Discord, Google Docs and ChatGPT. Pitch a product that fixes that with shared AI agents.`

When it proposes the idea, approve it on the card.

> "That decision is now team memory. Every other agent can see it."

## 6. Budget conflict

The Business and Pitch agents ask for more than HK$5k:
- landing page and Instagram ads, HK$3,000
- a freelance designer for the deck and video, HK$2,800

A **Budget conflict** card appears in `#hackathon` and on **Home**.

- Show Utku's window: he can see it, but Lia owns the channel, so it's her call.
- Lia keeps **business-model**. The Pitch Agent re-plans live to fit the HK$2,000 that's left (for example, Utku makes the deck himself).

**Split view:** open `↳ pitch-deck` → **Side by side** in the top bar. `#hackathon` stays open on the left while you watch the Pitch agent re-plan on the right. (You can also hover any sub-thread in the sidebar → the split icon.) Close it with ×.

## 6b. The Code Agent ships it (code blocks)

Keeping **business-model** approves the HK$3,000 landing page and ads. The Code Agent in `↳ build` picks it up by itself:
1. A **→ Code Agent picked this up** line appears in business-model. Click it to jump to `↳ build`.
2. The **PR #7 · Waitlist landing page** card shows a summary, a preview of the page, and **Read 4 files · edited 3 · ran tests · passed**. Click that line to open the code steps (files and lines changed, test run).
3. **Plain-words change:** Lia types `@Code make the headline say "Your team's decisions, in one place"`. The preview updates, and the copy approval resets.
4. **Two approvals:** Lia clicks **Approve copy & look** (she owns the channel), and Utku clicks **Code** (he owns build). When both are in, it shows **PR #7 merged**, and the decision in Memory shows *shipped*.

> "Non-developers approve what it says and looks like; the developer approves the code. Same card, one flow."

## 7. Business model

Open `↳ business-model` and ask:

`@Business who pays, and how much? Students are broke, so give me a freemium model and one number we can say on stage.`

Approve what you like. Reject one card, so the audience sees that rejected ideas don't enter memory.

## 8. Home: one decision at a time

Click **Home**. *"N decisions in M threads need you."* Work through them with ↵ (approve), ← / → (move) and L (later).

## 9. Pitch deck

Utku opens `↳ pitch-deck`:

`@Pitch write the 6-slide outline: problem, solution, demo, business model, market, ask. Use what we've approved.`

The agent builds on the approved idea and business model. Approve the outline.

## 10. Build, plus an instruction clash

In `↳ build`:
- Lia: `@Code use Supabase for storage`
- Utku: `@Code use Postgres on Render for storage`

The agent stops and asks who to follow. Utku owns build, so he picks.

> "Two people giving an agent opposite orders gets caught, not silently overwritten."

## 11. Nested sub-threads and scoped memory

1. In `↳ build` click **Split**: `frontend` (Utku) and `backend` (Utku).
2. Open `↳ frontend` → **Memory**. It reads build's and the channel's decisions, but not backend's. Toggle off a parent to hide it.
3. Upload a file "For ↳ build and below", for example your README.

## 12. Merge and archive

Open `↳ frontend` → **Merge** → **Merge into ↳ build**.
A summary card lands in build, and frontend moves to the **Archive** at the bottom of the sidebar.

## 13. Export the plan

Go to `#hackathon` → **Merge** → **Export only**. This gives a Markdown spec of every approved decision: the idea, the business model, the deck outline and the stack, each with who approved it.

> "Sunday 10am: that's our submission doc."

## 14. History

Right panel → **History** → *Return to this point* on any step. Nothing is lost.

## Help for visitors

The **?** button (bottom right) opens *Try every feature*: 15 short guides, each with a button that jumps to the right place. It opens by itself on someone's first visit to a server.

## Reset between runs

Create a new server from the landing page; each run starts from scratch. To reuse one, **Settings → Reset demo** clears its messages and decisions.

## If something goes wrong

- **Agents give generic one-liners:** the key or the model id is wrong. Open the token pill to see the last error.
- **No budget conflict:** the sub-threads need "business" and "pitch" in their task and a budget in the channel goal. Use the pre-filled rows.
- **Calls stop:** you reached `SYNAPSIS_MAX_CALLS` (default 150). Raise it in `.env.local`.
