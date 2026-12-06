# Synapsis: demo script

*Written 4 Dec 2026 against branch `synapsis-app-ui`. Part A is the 2-minute stage demo. Part B is a full walkthrough of every feature (about 10 minutes) for judges' questions, rehearsal or a recorded video.*

## Setup

### Run it
```
cd synapsis-app
npm run dev        # serves on http://localhost:3100
```
- **Two people, one machine:** open `http://localhost:3100/s/demo-stage` in one window and `http://127.0.0.1:3100/s/demo-stage` in another. They are different origins, so each keeps its own login. Join as **Lia** in the first and **Utku** in the second.
- **On stage:** two laptops on the deployed URL plus the projector. Lia's laptop goes on the projector.
- **Fresh start:** Settings (⚙) → *Reset demo*, or use `/try`, which gives a new copy each time.

### Live AI or scripted
- **Scripted (no key):** everything works and replies are fixed. The token meter shows *Scripted*.
- **Live:** put an OpenRouter key in `.env.local` (see "Connecting a real model" at the end), restart `npm run dev`, and the meter shows *Live*. The first finding from each agent stays a fixture, so the conflicts happen every time.

### Who is who
| | Role | Owns |
|---|---|---|
| **Lia** | Marketing, not a developer | `#launch` (the channel), `↳ growth` |
| **Utku** | Developer | `↳ pricing`, `↳ build` |

The agents are the Coordinator (whole server), Growth Agent, Pricing Agent (*joins in when relevant*) and **Code Agent** (scripted in the demo; no code runs).

### Before going on stage
- [ ] Reset the demo. Both laptops have joined, and the projector shows Lia's **Home**.
- [ ] Optional: drop `brief.md` (2–3 lines about the campus app) into **Memory → Files and notes**.
- [ ] Token meter reads *Live* if you're using a key.

---

## Part A · Stage demo (2:30)

| t | Who | Do (exact input) | What the audience sees | Line to say |
|---|---|---|---|---|
| 0:00 | Slide | "Before": 3 AI chat tabs → copy-paste into a doc → conflict found at 2am | The problem | "Every teammate has their own AI. Nobody's AIs talk to each other." |
| 0:10 | Lia | In `#launch`: `@Coordinator split this into growth, pricing and build` → **Create sub-threads** | 3 sub-threads appear with owners; agents start typing; the sidebar shows status dots | "One goal, split into parallel work. Each piece has a person and an agent." |
| 0:20 | (agents) | — | Growth Agent posts 3 proposals, including *referral codes* | |
| 0:25 | (Code Agent) | — | **Time conflict:** "Referral codes need about 6 days to build. Launch is Friday." The plan and the repo side by side | "The developer's agent read the marketing plan against the codebase. Nobody had to ask." |
| 0:35 | Lia | Home → **Launch without, add in week 2** (↵) | Toast + sparks; referral codes move to week 2 in memory | "Lia isn't a developer, but she can make this call. It's in days, not code." |
| 0:45 | Utku | In `#launch`: `@Growth start with HKU only, then expand if sign-ups hit 500` | Growth Agent replies in `↳ growth`, "steered from #launch by Utku" | **1 · Steer anyone's agent from anywhere** |
| 0:55 | (agent) | — | ⚠ **Budget conflict:** HK$35k + HK$25k = HK$60k of HK$50k, on Lia's Home | **2 · Conflicts show up as they happen** |
| 1:05 | Lia | **Keep growth** (↵) | Growth goes into memory, meter 35/50. Pricing Agent re-plans straight away: student pricing pilot, HK$15k | **3 · An approval changes what the other agents do** |
| 1:20 | Utku | Home → **Approve** the student pricing pilot | Meter 50/50. Code Agent: "picked this up in ↳ build" | |
| 1:30 | (Code Agent) | — | **PR #42**. Lia sees a preview of the signup page; Utku sees files and tests | "Same card, two readings: the result for Lia, the code for Utku." |
| 1:40 | Lia | In `#launch`: `@Code make the signup page say "HKU students: first month HK$0"` | The preview updates; the copy approval resets | **4 · A marketer changes the product in plain words** |
| 1:50 | Lia, Utku | Lia: **Approve copy & look**. Utku: **Approve code** | "PR #42 merged · copy Lia, code Utku" | |
| 2:00 | Utku | `/agent Pitch` then `@Pitch what's our plan?` | A brand-new agent answers from memory only. The plan card lists each decision with its source and approver, and "shipped in PR #42" | **5 · Wire together** |
| 2:15 | Lia | Top bar **Merge** → **Merge into #launch** | Report: Kept / Not decided / Rejected / In conflict. The sub-threads fold back into #launch as one summary card and show "merged" in the sidebar. **Export as Markdown** on the card | "The work comes back together, with receipts. No lock-in: paste it into Docs, Discord or GitHub." |
| 2:25 | Slide | *Fire together. Wire together.* + QR to `/try` | Judges try it | |

**If it runs over:** cut 0:45 (steering) or 1:40 (plain-words change). Don't cut the time conflict or the PR. They're the developer and non-developer story.
**If something lags:** the budget conflict depends on `DEMO_PRICING_DELAY_MS` (stage 18s, `/try` 7s) and the time conflict on `DEMO_BUILD_DELAY_MS` (stage 6s, `/try` 3.5s). Set either in `.env.local` to match your pacing.

---

## Part B · Full walkthrough (every feature)

Run it on `/try` or a reset `demo-stage`, as Lia (window 1) and Utku (window 2).

### 1. Joining and the layout
1. Open the link → the join screen shows the server name and goal. Click **I'm Lia** (or type a new name and press **Join**).
2. Point out the layout: server rail · channels with sub-threads · centre · right panel (**Members / Memory / History**).
3. The top bar has the **token meter** (click it: per-agent usage, model, Live/Scripted, storage), **Split**, **Merge** and **⋯**.
4. Server menu (click the team name) → **Copy invite link**.

### 2. Goal and split
1. In a blank server: `/goal Launch our campus app · budget HK$50k`. The budget becomes a cap.
2. **Split** button → dialog: name, task, owner and an optional **Due** date per row → **Create**. Or `@Coordinator split this into …` → **Create sub-threads** / **Change it** / **Cancel**.
3. Sidebar: each sub-thread has a **status dot** (green pulse working · orange waiting on a decision · red in conflict · green done). The **badge** counts decisions: orange if they're yours, grey if a teammate's.
4. A sub-thread header shows the task, owner, deadline ("due Fri") and agent.

### 2b. Channels and nested sub-threads
1. **+** next to *Channels* → **New channel** (name, optional goal with a budget). You own it.
2. **Split** works on a sub-thread too: ↳ growth → ↳ hku, ↳ cuhk. The sidebar shows the tree; the **▸** caret hides what's under a chat (its badge then counts everything below, with "+N").
3. **Memory follows the tree.** An agent reads its own chat, its parents and its sub-threads, never its siblings. A decision in ↳ growth reaches ↳ hku and ↳ cuhk; one in ↳ hku doesn't reach ↳ cuhk.
4. In a sub-thread, **Memory → Context** lists its parents with a switch each, to stop reading one. Files can be added **For the whole team** or **For this chat and below**.
5. **Members** shows only the people and agents in that chat's chain; **Show all** reveals the rest.
6. Merging a sub-thread folds it into its parent (a chat with sub-threads gathers them into itself). Merged sub-threads move to **Archive** at the bottom of the sidebar, closed until you open it.

### 3. Home: one decision at a time
1. **Home** shows a greeting, "N decisions in M threads need you" and which agents are writing right now.
2. The big card is your oldest open decision. Keys: **↵** confirm · **← →** choose · **L** later.
3. Lists below it: **Also waiting** (yours), **Saved for later**, **Waiting on teammates** (theirs, still clickable to look).
4. When nothing needs you: "Nothing needs you" (teammates still deciding) or "All caught up", with stats and **Wrap up & merge**.

### 4. Proposals (findings)
1. Inline in a sub-thread: **Approve** · **Edit** (then *Save & approve*) · **Reject** · **Later**.
2. The **AI suggests** line gives keep or reject with a reason (budget arithmetic in scripted mode).
3. Approving shows a toast "Saved to team memory · N decisions" with sparks, and the Memory tab pulses.
4. Only the owner sees the buttons. Everyone else sees "Waiting on X. They decide this because they own …".

### 5. Conflicts (four kinds)
| Kind | How to trigger it | Who decides |
|---|---|---|
| **Budget** | Proposals in a channel go over its cap | Channel owner |
| **Time** | The Code Agent flags a draft that can't be built before the deadline | Channel owner |
| **Instruction clash** | Two people steer one agent opposite ways: Lia `@Pricing use aggressive discounts`, then Utku `@Pricing keep premium pricing` | Sub-thread owner. The agent pauses until then |
| **Meaning (AI check)** | `@checkconflict` in a channel (needs a live key) | Channel owner |

- The card is posted in the channel **and** in each sub-thread involved ("Lia decides in #launch"). Once settled it reads "✓ Resolved by Lia · …".
- **Keep both for now** leaves it open, and it shows again in the merge report.
- After a budget choice, the losing agent **re-plans** to fit what's left, and both windows get an "X re-planned" toast.

### 6. Steering agents
1. From any channel: `@Growth …`. The reply lands in the agent's sub-thread with "steered from #launch by Utku", and a jump line appears where you typed it.
2. Composer: `@` autocompletes people, agents and `@checkconflict`. `/` lists commands.
3. Members → each agent's switch: **On @mention** vs **Joins in** (relevant). With *Joins in*, an agent revises its draft as soon as a related decision is approved.

### 7. Code Agent (developers and non-developers)
1. `↳ build`, owned by Utku (developer) with the Code Agent.
2. **Time conflict:** see 5.
3. **PR card:** after the student pricing is approved → PR #42 with two approvals:
   - Lia (copy and look) sees the summary, a one-line step summary and the preview.
   - Utku (code) sees the steps open: files with +/− lines and `npm test`.
   - Each person can only approve their own half. Each half shows on that person's Home.
4. **Plain words:** `@Code make the signup page say "…"` → the preview changes and the copy approval resets.
5. **Receipts:** "shipped in PR #42" in the plan card, the history and the export.

### 8. Memory
1. **Decided:** every approved decision with its source link, author, approver and time. The budget ring shows approved spend against the cap.
2. **Files and notes:** **Upload file** (or drag onto the panel) for `.md .txt .csv .json` and other text files, up to 60k characters each and 20 files. **Add a note** to paste text, for example a PDF's contents.
   - Every agent reads them with each call, next to the approved decisions.
   - The **Agents read it** switch pauses a file: agents skip it, but it isn't deleted. **×** removes it. Both are logged in History.
3. **Outdated** list: decisions that were replaced.
4. **Export decisions** → Markdown → **Copy** / **Download .md**.

### 9. History
1. Every approval, rejection, conflict, split, merge, file and PR approval: who did it and when.
2. Hover an entry → **Return to this point**. Decision states roll back, and the restore is logged too.

### 10. Merge report
1. **Merge** in the top bar (channel or sub-thread), `/merge`, or **Wrap up & merge** on Home.
2. Sections: **Kept · Not decided** (Keep / Reject / Later, pre-filled from the AI suggestion) **· Rejected · In conflict** (Decide now).
3. Tick **send back** on items, write a note → the agent reworks them.
4. **Re-run** clears your choices. **Skip for now** closes it. **Export only** opens the Markdown without merging.
5. **Merge into #launch** applies your choices, posts a summary card in the channel (each sub-thread's kept decisions, with links back) and marks those sub-threads **merged**: dimmed in the sidebar, still readable, with a banner and **Reopen**. Sending items back to a sub-thread reopens it too. The card has **Export as Markdown**.

### 11. New agents and catch-up
1. `/agent Pitch` creates an agent that starts from memory only. `@Pitch what's our plan?` → an answer plus a plan card with receipts.
2. Settings → paste your own OpenRouter key and **create an agent** (name, model, instructions, reply mode). Your key is never sent to other members.
3. Join late, or come back after being away → a private "Welcome back, here's what happened" summary.
4. A sub-thread's **⋯** menu → **Hand over** to another person.

### 12. Mobile
Resize below 760px: the sidebar and right panel become slide-overs. Home and the cards stack.

---

## Connecting a real model

Synapsis calls models through **OpenRouter**, so any model works (Claude by default).

1. Get a key at openrouter.ai → *Keys* (add a few dollars of credit; the demo uses cents).
2. Open `synapsis-app/.env.local` and set:
   ```
   OPENROUTER_API_KEY=sk-or-...           # your key, pasted by you
   OPENROUTER_MODEL=anthropic/claude-sonnet-4.5   # any OpenRouter model id
   SYNAPSIS_MAX_CALLS=150                 # per-server cap; scripted fallback after that
   ```
3. Restart `npm run dev`. The token meter switches to **Live** and counts tokens and cost per agent.
4. **On Render:** add the same variables under the service's *Environment* and redeploy.
5. **Without a server key:** each person can paste their own key in **Settings → Your AI key**. Agents they create use it. The key stays on the server and is never sent to other browsers.

What becomes live: steering replies, re-plans, AI suggestions, the Pitch and Coordinator answers, `@checkconflict`, and agents reading uploaded files. What stays scripted on purpose: each agent's first finding (so the conflicts always happen) and the Code Agent's PR (no code runs). If a call fails or times out, that reply falls back to scripted text and the meter shows the error.
