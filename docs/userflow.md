# Synapsis: user flow (hackathon build)

*Updated 4 Dec 2026 with the team's product decisions ([concept.md §7](concept.md#7-product-decisions-team-4-dec)). Story: "from alone with a chatbot to a team thinking together". Tagline: **Fire together. Wire together.** This replaces deck slide 10 (MVP scope) and is the spec for Phase 3.*

## Design rules
1. **One server, live corners.** Discord-like: channels and sub-threads that everyone can see and jump into. Nothing is hidden until the end.
2. **Approving is lighter than copy-paste.** One click (✓) right where a finding appears, and you can always skip it for now.
3. **Agree as you go, then merge.** Conflicts are flagged as they appear, and approvals are small and constant. A readable merge report at the end catches anything skipped, and can be skipped too.
4. **The AI suggests, humans decide** (by default). Agents treat only approved decisions as fact.
5. **Every decision has receipts:** sub-thread, message, agent, who approved it, when. Everything is in the history and can be undone.
6. **Never locked in.** One click exports approved decisions as Markdown.
7. **Honest.** A visible *Live / Scripted* badge, and fixed demo replies are labelled.

## Words we use
- **Server**: a team's space (one per team or project).
- **Channel**: a topic inside a server, e.g. `#launch`.
- **Sub-thread**: a task inside a channel, with an owner (person or agent), a status and a deadline. This is the concept's "branch".
- **Finding**: something an agent or person proposes in a sub-thread (a decision, recommendation, risk or open question), with an optional tag and amount (`budget HK$35,000`).
- **Decision**: an approved finding. It goes into **Memory**, together with files and data.

## The core flow

```mermaid
flowchart TD
  A[Scan QR / open link] --> B[Type your name → join server]
  B --> C{Channel has a goal?}
  C -- no --> D["/goal Launch our campus app · budget HK$50k"]
  D --> E["@Coordinator split this → proposed sub-threads with owners → Confirm"]
  C -- yes --> F[Channel: sub-thread list with live status + chat + Memory panel]
  E --> F
  F --> G[Agents and people post findings in sub-threads]
  G --> H[Anyone steers any agent with @ from anywhere]
  G --> R{Instant rule check: caps / opposite instructions}
  R -- clash --> J[Conflict card: both options side by side → owner decides, or group vote]
  G -. checkpoint or @checkconflict .-> X[AI conflict check] --> J
  G --> K[✓ Approve now · or skip]
  J --> K
  K --> L[Decision → Memory, with receipts · logged in history]
  L --> M[Agents set to 'reply when relevant' revise right away]
  M --> R
  F --> W[Merge sub-thread / channel → readable merge report: kept · rejected · in conflict]
  W --> K
  L --> N["New agent: what's our plan? → answers only from approved decisions"]
  L --> O[Export decisions → Markdown]
  L --> V[History → return to a checkpoint]
  B -. coming back .-> P["What happened while I was gone?" per channel / sub-thread]
```

## Screens

### S0 · Join
- **Purpose:** get a judge into a server in under 10 seconds.
- **Components:** server name + channel goal preview, a name field (existing names shown as chips), **Join**. Two entry links: `/s/demo-stage` (the server we present in) and `/try` (gives each visitor **their own fresh copy** of the demo server, so judges can't break the stage one).
- **Auth:** Supabase anonymous sign-in. No password, no email.

### S1 · Server (Discord-like layout)

| Server rail | Channel sidebar | Centre | Right panel (tabs) |
|---|---|---|---|
| Server icons + "New server" | Channels; under each channel its **sub-threads** with a status dot (working / waiting on you / conflict / done), owner avatar and deadline | Channel or sub-thread chat | **Members** (people and agents, online/offline, role) · **Memory** (decisions, files, data, budget meter, Export) · **History** |

- **Sub-thread list in the channel:** at the top of a channel, a row of task cards, one per sub-thread: name, owner, status, deadline, and its latest line live. Click to open it, or open it **side by side** with the channel (split view).
- **Composer:** `@` autocompletes people and agents in **any** sub-thread (steer from anywhere). `/` lists commands: `/goal`, `/split`, `/agent`, `/merge`, `/summary`, `/export`, `/help`. `@checkconflict` runs an AI conflict check now.
- **Header:** goal, *Live / Scripted* badge, a token and cost meter, **Share** (QR + link), and a **settings** gear (see S8).
- **Empty state:** "Set a goal: `/goal …`. Add a budget or deadline and Synapsis will keep the team inside it."

### S2 · Sub-thread (a task)
- **Header:** task, **owner** (person or agent), **status**, **deadline**, members, **Hand over** (choose a person or agent; the full context moves with it, using today's `handoff()`), **Merge**.
- Same chat UI. Anyone can join with one click. A message here that @mentions an agent from another sub-thread still reaches it, and shows in **both** places as "steered from #growth by Lia".
- **Memory picker:** approved decisions are **always** included (shown locked). Files and data are toggles: the AI pre-selects the relevant ones, you adjust, and the token meter updates live.

### S3 · Finding card (inline, echoed as a one-line pulse in the channel)
```
┌ Recommendation · budget HK$35,000 ─────────────── Growth Agent · #growth ┐
│ Campus ambassadors at HKU first, then CUHK and HKUST.                      │
│ AI suggests: keep (fits the goal; HK$15k left after this)                  │
│ [✓ Approve]  [✎ Edit]  [Not now]  [✕ Reject]           draft · 14:02      │
└────────────────────────────────────────────────────────────────────────────┘
```
- **✓ Approve:** one click. The card turns green, "Approved by Lia · 14:03", and the decision lands in Memory. A ✓ reaction on the pulse in the channel does the same.
- **Not now:** the card stays a draft and shows up again in the merge report.
- **✎ Edit**, then approve: the edit is kept in the decision's record. **✕ Reject:** kept in history with the reason.
- **AI suggests** line: a short keep/reject suggestion with a reason. If the server setting is *AI decides*, the AI applies it and the card says "Kept by AI · undo".

### S4 · Conflict card (in the channel **and** in each sub-thread involved)
- **Instant rule checks** run on every new finding, cost nothing and need no AI:
  1. **Budget / time:** approved + draft amounts for a tag go over the channel's cap.
  2. **Instructions:** two people give one agent opposite instructions (today's `topics()` rules). The agent pauses.
- **AI checks** find conflicts in meaning. They run at checkpoints (a sub-thread marks a milestone, someone saves to memory, every N messages) and whenever anyone types `@checkconflict`.
- **Layout:** both options **side by side**, each with its sub-thread, owner and source message:
  > ⚠ **Budget conflict:** #growth HK$35k + #pricing HK$25k = **HK$60k** of HK$50k
  > | #growth · Growth Agent: Ambassadors, HK$35k | #pricing · Pricing Agent: 50% discount, HK$25k |
  > [Keep growth, ask Pricing to fit HK$15k] [Keep pricing, ask Growth to fit HK$25k] [Keep both for now]
- **Who decides:** the **owner** by default (the channel owner for a cross-sub-thread conflict, the sub-thread owner inside one). Setting: **group vote**. Then the card shows votes and closes at a majority.
- Choosing one approves it **and** sends the steering message to the other agent. *Keep both for now* leaves it open, and it shows up again in the merge report.

### S5 · Merge report (`/merge` or the **Merge** button on a sub-thread or channel)
A readable report, not a raw dump:
```
Merge · #launch · 3 sub-threads
KEPT (2)        Campus ambassadors at HKU, HK$35k   why: fits budget, approved by Lia       → #growth msg 17
                Student pricing pilot, HK$15k        why: revised to fit, approved by Utku   → #pricing msg 24
NOT DECIDED (1) Run a launch event in week 2         AI suggests: keep                     → #growth msg 21   [✓] [✕] [skip]
REJECTED (1)    50% discount campaign, HK$25k        why: over budget, replaced              → #pricing msg 12
IN CONFLICT (0)
[Accept selected]  [Re-run]  [Send back to sub-thread…]  [Skip for now]
```
- Accept part of it (e.g. 3 of 5), **re-run** it after more work, **send items back** to a sub-thread with a note, or skip the whole thing.

### S6 · Memory + History + Export
- **Memory tab:** decisions (always shared), files and data (private / channel / server level). Each item shows its source chip (`#growth · msg 17 · Growth Agent`), who added or approved it, and when. Items can be marked **outdated**, archived or deleted.
- **History tab:** every memory change and agent action in order (who or which agent did what, when, and which memory each agent read). **Return to a checkpoint** restores memory to that point; the undo is logged too. This also works as a contribution record for group projects.
- **Export:** Markdown with receipts, **Copy** and **Download .md**.

### S7 · Agent profile (click any agent in Members)
Owner, model (from the owner's API key), instructions, role, which channels it can see, which memory it can access, and its **reply mode** (below).

### S8 · Settings (server and channel)
| setting | default | option |
|---|---|---|
| Who approves findings | Humans | AI decides (humans can undo) |
| Who decides conflicts | Owner | Group vote |
| Agent reply mode (per agent, can be overridden per channel) | Only when @mentioned or assigned | When relevant |
| AI conflict check | At checkpoints + `@checkconflict` | Every N messages (set N) |
| AI key | Bring your own key (OpenRouter) | Synapsis-included usage (the demo server uses ours) |

## Agent rules (what makes "wire together" real)
- **Agents always read** everything in the channels they can see. Whether they **reply** depends on their reply mode.
- **The "when relevant" check is deterministic**, not another AI call. An agent replies when it's @mentioned or assigned, **or** when a new approved decision or conflict shares a tag with its task, **or** when a finding in its own sub-thread is rejected or sent back. Nothing else.
- **Loop breaker:** an agent's message never triggers another agent's *relevance* reply. At most **3 agent replies per human action**. An agent→agent @mention chain stops after 2 hops and posts "waiting for a person".
- **Context sent with every call:** the goal and caps, **all approved decisions** (as facts), the selected files and data, its sub-thread's recent messages, and other sub-threads' drafts **labelled unapproved**.
- **New agents** (`/agent Pitch`) start from Memory only. "What's our plan?" answers only from approved decisions, and the card shows each decision's source and approver.

## The 2-minute judge demo (stage script)
Server `demo-stage`, channel `#launch`, seeded with two people: **Lia** (owns the channel and #growth) and **Utku** (owns #pricing). In the demo server, **Pricing Agent's reply mode is "when relevant"**. Two laptops on stage, one each, plus the projector, so the audience can see it's multiplayer.

| t | Who | Action (exact input) | What the audience sees | Moment |
|---|---|---|---|---|
| 0:00 | Slide | **"Before":** 3 AI chat tabs → copy-paste into a Google Doc → "conflict found at 2am" (10-second animation) | The pain everyone knows | Before |
| 0:10 | Lia | Goal is already set: `Launch our campus app at 3 universities · budget HK$50k`. Types `@Coordinator split this into growth and pricing` → **Confirm** | Two sub-threads appear with owners (Lia: #growth, Utku: #pricing), and their agents start typing | Fire together |
| 0:25 | (agent) | Growth Agent posts *Campus ambassadors at HKU, CUHK, HKUST, HK$35k* | Finding card with "AI suggests: keep" | |
| 0:35 | Utku (from #launch) | `@Growth start with HKU only, then expand if sign-ups hit 500` | Growth Agent replies in #growth "steered by Utku", and its finding updates | **1 · Live steering** |
| 0:50 | (agent) | Pricing Agent posts *First-month 50% discount campaign, HK$25k* | ⚠ **Budget conflict** card: both options side by side, 35k + 25k = 60k / 50k | **2 · Live conflict** |
| 1:05 | Lia (owner) | Clicks **[Keep growth, ask Pricing to fit HK$15k]** | Growth turns green and lands in Memory; meter reads 35/50. Pricing Agent replies at once: "Team approved HK$35k for growth, so I have HK$15k. Revised: student pricing pilot, HK$15k" | **3 · Approve → the other agent uses it** |
| 1:20 | Utku | Clicks **✓** on the revised pricing finding | Meter reads 50/50, and the conflict shows "Resolved by Lia" | |
| 1:30 | Utku | `/agent Pitch` then `@Pitch what's our plan?` | A brand-new agent answers in 2 sentences, with a plan card listing both decisions, their sources and approvers | **4 · Wire together** |
| 1:45 | Lia | `/merge` → **Accept selected** → **Export** | Merge report: kept 2, rejected 1, not decided 1 (skipped); then Markdown with receipts, "paste into Discord, Docs or GitHub" | No lock-in |
| 2:00 | Slide | *Fire together. Wire together.* + QR to `/try` | Judges try it on their phones | |

**Real vs scripted:** each sub-thread agent's **first finding** (text and amount) is a **fixture**, so the conflict happens every time. Everything after that is generated **live by Claude**: steering replies, the revised finding, AI suggestions, the Pitch answer and the reasons in the merge report. It falls back to scripted text when there's no key, a call times out, or the cap is hit. Conflict detection is real arithmetic. The badge and a small "fixture" label keep us honest.

**Judge path (`/try`):** QR → name → their own copy of the demo server with the sub-threads already running → a hint bar: *"1. Steer an agent with @ · 2. Approve a finding with ✓ · 3. Ask @Coordinator what's our plan?"*

## Data model (Supabase / Postgres)

| table | key columns |
|---|---|
| `servers` | id, slug, name, settings jsonb (approval_mode, conflict_mode, ai_check_every_n, key_mode), is_template |
| `members` | server_id, user_id (Supabase anon), display_name, role, last_seen |
| `channels` | id, server_id, name, goal, caps jsonb (`{"budget":50000,"currency":"HKD"}`), owner_id, settings jsonb |
| `threads` | id, channel_id, name, task, owner_kind, owner_id, status (`working/waiting/conflict/done`), deadline, created_by |
| `agents` | id, server_id, name, handle, owner_id, model, instructions, role, reply_mode (`mention/relevant`), visible_channels uuid[], memory_scope, instr jsonb |
| `messages` | id, channel_id, thread_id (null = channel), author_kind (`person/agent/system`), author_id, text, card jsonb, reply_to, steered_from, visible_to, created_at |
| `findings` | id, thread_id, agent_id, message_id, kind, text, tag, amount, status (`draft/approved/rejected/skipped/superseded`), ai_suggestion jsonb, decided_by, decided_at, edited_text, is_fixture |
| `memory_items` | id, server_id, level (`private/channel/server`), channel_id, kind (`decision/file/data`), finding_id, title, body, outdated, archived, added_by, created_at |
| `conflicts` | id, channel_id, kind (`budget/instruction/ai`), tag, finding_ids uuid[], state (`open/kept_both/resolved`), mode (`owner/vote`), votes jsonb, resolution, resolved_by |
| `history` | id, server_id, actor_kind, actor_id, action, target_table, target_id, before jsonb, after jsonb, memory_read uuid[], created_at |
| `checkpoints` | id, server_id, label, history_id, created_by, created_at |
| `agent_calls` | id, server_id, agent_id, tokens_in, tokens_out, cost, ok, created_at (the cap and the token meter) |

"Decisions" = `findings` with status `approved`, mirrored into `memory_items`. **Return to a checkpoint** replays `history` backwards to `checkpoints.history_id`. Realtime is on `messages`, `findings`, `conflicts`, `threads`, `agents`, `memory_items`. Members of a server can read and write its rows; agent writes go through server routes using the service role.

## Proposed build scope for today (to confirm)
The full feature set is the product; today we build the slice the demo needs. Everything is already in the data model, so nothing has to be redone later.

**Build today:** join + QR, `/try` copies, one server with Discord-like layout (channels, sub-threads, members online/offline), `/goal` with a cap, Coordinator split into sub-threads with owners, @-steering across sub-threads, finding cards (✓ / ✎ / Not now / ✕) with an AI suggestion line, instant budget and instruction conflicts with side-by-side cards and owner decides, `@checkconflict`, reply-mode toggle + relevance check + loop breaker, Memory panel (decisions) with budget meter, `/merge` report, `/agent` + "what's our plan?", catch-up, History tab + return to a checkpoint, Export, Live/Scripted badge, token meter, per-server cap, reset demo, **bring your own agent**: paste an OpenRouter key, then create an agent with a name, model, instructions and reply mode (a basic agent profile). The key stays on the server and is never sent to other members' browsers; full key safety comes later.

**Roadmap (show on a slide, don't build today):** multiple servers per user, roles and permissions, deadlines enforced with reminders, files and data uploads + AI-suggested memory picker (pgvector), agent permissions (which channels and memory each agent can access), MCP tools for agents, group-vote mode, the *AI decides* setting, AI checks every N messages, many agents per team at scale, voice, emoji and themes.

**Later, not in the proposal:** safe API key handling (whose key pays, encryption, spending caps) and prompt-injection protection for shared files.

**Changed from the current prototype:** merging stays, but `/merge` now opens the **merge report** instead of the old merge-request modal. Most items are already approved during the work, so the report mostly confirms them and asks about what was skipped. Merging no longer archives the sub-thread (you can send items back to it). Removed: `/merge @A @B` agent merging.
