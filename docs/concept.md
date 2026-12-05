# Synapsis: concept and value proposition (hackathon edition)

*Draft 4 Dec 2026, for the team checkpoint. Inputs: the pitch deck, judge feedback from the first pitch, the 14 Nov board / buyer panel / CFO work (in the private `founder/` folder), and a fresh competitor check (`founder/competitors.md`).*

## The big idea
**We're changing how people use AI: from everyone alone with their own chatbot to a team thinking together with AI.**

This is what the judges responded to in the first pitch ("a revolution in how people interact with AI, especially in teams"). Lead with it.

- **Today:** each person has a private AI chat. Output gets copied into Google Docs or Discord, there are ten disconnected copies from different AIs, and the reasoning is lost. When teams do split work (the GitHub way), everyone works apart and then fights conflicts at the end. That's working in parallel and merging, not collaborating.
- **Synapsis:** the team and its AI agents work in one live room. Everyone sees what every agent is doing as it happens and can steer it. Conflicts show up the moment they appear, and agreement builds up as you go, not in one painful merge at the end.

AI stops being a private assistant and becomes **a teammate in the room**.

## What changed since the deck, and why
- **The judges liked the shift in behaviour, not the merge tool.** So the story is "live team AI", and merging is one part of how it works.
- **"Replace your Claude/ChatGPT subscription" doesn't sell.** In the 14 Nov tests, 0 of 20 simulated buyers would cancel their own AI plan, and the cost model loses money on heavy users.
- **The board's "strongest version"** is *the room where a team's AI work becomes agreed decisions*.
- **The market moved in November:** Cursor made Projects multiplayer and Slack added agent channels, and YC funded Roma and FlashDrive. All of them focus on agents, code or storage. None of them makes AI a live team activity where humans decide.

## 1. First customer

| segment | pain shows up often | demo in 2 min | judges recognise it | will pay | pilots at the event | total /15 |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Student / hackathon project teams | 3 | 3 | 3 | 1 | 3 | **13** |
| Early-stage startup & small agency teams | 3 | 2 | 2 | 3 | 2 | **12** |
| Consulting teams | 2 | 2 | 1 | 3 | 1 | 9 |
| Research teams | 2 | 1 | 1 | 2 | 1 | 7 |

**Decision (team, 4 Dec):** we **start with hackathon teams, startups and small agencies** (3–6 people who make decisions together every week). Hackathon teams are the free way in (demo-able, and the judges are this user); startups and agencies are the first paying teams. After that we scale out (research/uni teams, larger companies, general users); the order past the starting point is decided later. AI agents are **not** a customer segment.

## 2. Value proposition
- **Job to be done:** "When my team works on something with AI, let us actually do it **together**, and end up with one plan we all agreed on, without copy-pasting or re-reading everyone's chats."
- **Top pains**
  1. *Copy-paste chaos:* AI output gets pasted into Docs or Discord, leaving ten disconnected copies, and nobody knows which version won.
  2. *Parallel, then painful merge:* people work apart and only discover conflicts at the end.
  3. *Lost reasoning and forgetful agents:* the why is stuck in someone's private chat, and every new AI chat starts from zero.
- **Gains:** one live room for people and agents, conflicts caught early, decisions with their source and approver, and agents that already know what the team agreed.
- **Promise (one sentence):** *Synapsis lets your team think together with AI: one live room where people and agents work side by side, and every agreed decision becomes memory the whole team and every agent shares.*
- **Tagline:** ***Fire together. Wire together.*** This is the neuroscience rule behind learning (Hebb's rule: "neurons that fire together, wire together"), and it fits the name Synapsis. *Fire together* = people and agents working live in one room. *Wire together* = what the team approves becomes shared memory every agent reads.
  - Supporting line: *"One team. One mind."*
  - Problem-side line: *"Stop merging. Start collaborating."* (for the GitHub / copy-paste contrast)
  - Backups: *"Where your team's ideas connect."* (a synapse is literally a connection point) / *"Neurons don't take turns."* (against "work apart, merge later")
- **Before / after**
  - *Before:* three people, three private chats, a pasted wall of text in Google Docs, conflicts found the night before the deadline, and the next AI chat knows none of it.
  - *After:* the team sets a goal in one room → work branches into corners everyone can see live → a teammate steers another branch's agent mid-task → a conflict ("these plans add up to $60k on a $50k budget") pops up the moment it happens → good findings get approved on the spot, and other agents use them immediately → a brand-new agent knows exactly what the team agreed, with sources.

## 3. Market uniqueness

### How it works: live branches, constant small merges
Branches are not "go away and come back later". They're **corners of the same room**.

| | GitHub-style (parallel, then merge) | Synapsis (live collaboration) |
|---|---|---|
| Branches | Hidden until the end | Live and visible to everyone the whole time; anyone can jump in |
| Conflicts | Found at merge time, painful | Flagged **the moment** they appear (instant rule checks), plus deeper AI checks at checkpoints or on `@checkconflict` |
| Merge | One big event at the end | **Small and constant**: approve a finding the moment it's good, with one click (or skip it for now). When the work is done, a **readable merge report** asks again about anything skipped, and can be skipped too |
| Feeling | Working alone together | Working together, in different corners of one room |

### Humans decide, agents don't
Most "multiplayer AI" today means **agents working with agents**: Cursor's coordinator agents talk to each other, Roma's agents hand off tasks, FlashDrive's agents pass files. Humans hand out work or watch. In Synapsis, **people and agents share the room, and only people decide what becomes true.** The AI suggests what to keep or reject; humans decide by default (a server setting can hand that to the AI). Line: *"Agents work together. Humans decide."*

Scale (many agents, one shared drive) is where Synapsis can grow later, not what we pitch. The pitch is **humans and AI working together**, not tooling for agents to work with each other.

### Where everyone else stops

| | live shared room | visible branches | human-approved decisions | non-code work | agents read only approved memory |
|---|:-:|:-:|:-:|:-:|:-:|
| ChatGPT / Claude (single-player at heart) | partial | – | – | ✓ | – (anything uploaded) |
| Slack agents / Code channels | ✓ | – | ✓ (code) | – | – |
| Cursor Projects | ✓ | ✓ | ✓ (PRs, at the end) | – | partial |
| Notion AI | ✓ | – | – | ✓ | – |
| GPTree / mixus | partial | ✓ | – (unreviewed) | ✓ | – |
| Roma (YC F26) | ✓ | – | partial (draft review) | ✓ | – (action log) |
| FlashDrive (YC F26) | ✓ | – | – (automatic file merge) | partial | – (every file) |
| **Synapsis** | ✓ | ✓ | ✓ (as you go) | ✓ | ✓ |

Others either keep AI **single-player** (ChatGPT, Claude), let **agents collaborate with agents** (Roma, FlashDrive, Cursor), or **merge at the end** (GitHub, Cursor PRs). Synapsis makes AI **a live team activity, with humans deciding as they go**.

**Combine, don't claim to do everything.** Others each solved one piece of multiplayer AI: the room (Slack, ChatGPT group chats), the branches (Cursor, GPTree) or the memory (Claude Projects, FlashDrive). We connect them and put humans in charge. We are *not* a better Slack or Cursor; we don't match their depth. Long term, findings come in from those tools and approved decisions go back out to them.

### The edge, in one line
**We decide what agents are allowed to treat as true, while the team works.**
1. Only what the team approved goes into agent context.
2. Every decision keeps a record of where it came from and who approved it. (Roma already says "every decision, on the record" for agent actions, so always say **approved decisions**.)
3. Conflicts between branches are flagged live, not at the end.
4. It works with any model or tool.
5. Coders and non-coders work in one room, with no Git.

### Why now
YC's Fall 2026 batch funded two "multiplayer agents" companies: [Roma](https://www.ycombinator.com/companies/roma) (*execution*, a task list for agents) and [FlashDrive](https://www.ycombinator.com/companies/flashdrive) (*storage*, a shared drive for agents). Both are about agents working with agents. Neither makes it a live activity for human teams, and neither decides what is true. Agents now produce output faster than teams can agree on it.

**Lines for the stage:**
- *"We're changing how people use AI: from alone with a chatbot to a team thinking together."*
- *"Fire together. Wire together."*
- *"Stop merging. Start collaborating."*
- *"Roma tells agents what to do. FlashDrive gives them somewhere to put it. Synapsis is where the team decides, together, as the work happens."*

**Biggest threat:** Cursor extending beyond code, or Claude/ChatGPT adding team rooms with an approval step. **Our answer:** model-neutral, export everything (Discord, GitHub, Docs), and the growing history of approved decisions is what makes teams stay.

## 4. Business model (team decision, 4 Dec; numbers to be redone)
- **Bring your own AI key (preferred), or use ours.** Teams plug in their own API key, so we don't resell AI and don't carry its cost. Teams without a key can use AI usage included by Synapsis, billed as top-ups.
- **What people pay for:** the **room and the team's approved decision history**, ready to use with no setup. It's *not* a fee for server costs. "You could build this yourself" is true of any chat app; what you can't rebuild is your team's history of who decided what, from where.
- **Free hackathon room:** one server, up to 5 people. This is the way in.
- **Team plan:** per seat. **Later:** organisation plan (admin, SSO, decision audit export).
- **To redo after this concept is final:** the founder board, buyer panel and CFO numbers in `founder/`. They assumed AI included at HK$120/seat, which no longer holds.

## 5. The magic moments (what the demo has to land)
The agreement happens **during** the work, not at the end:
1. **Live steering:** a teammate steers another branch's agent mid-task, and everyone sees it.
2. **Live conflict:** the moment one branch's plan breaks the budget the other branch is using, a conflict card appears in the room.
3. **Approve on the spot:** a teammate approves a finding in one click, and the other branch's agent uses it immediately.
4. **The payoff:** a brand-new agent answers *"what's our plan?"* using only the approved decisions, each with its source and approver.

## 6. Pressure test: the biggest risk to fold in
From the 14 Nov board: **"Leaving Discord, Docs and GitHub is a big ask, and trust is low."** For the hackathon:
- The demo runs on a **real hosted URL with persistent rooms** (not "a hackathon demo in memory").
- Show **export**: the approved decisions as Markdown, one click, ready to paste into Discord, Docs or GitHub. (Small to build, and it answers "will I be locked in?")
- Be honest on stage about what's scripted.

## 7. Product decisions (team, 4 Dec)
Agreed after comparing this concept with the teammate feature list. The full spec is in [userflow.md](userflow.md).

| topic | decision |
|---|---|
| Look | **Discord-like:** servers, channels, sub-threads, a member list showing who's online/offline (people and agents), and roles. Voice, emoji and themes come later |
| Work | Ask an agent to **split** a big task into **sub-threads**. Each sub-thread is a task with an owner (person or agent), a status and a deadline, and can be handed to someone else with its full context |
| Approving | **One click as you go**, and you can skip ("not now"). At the end, a **readable merge report** (kept / rejected / in conflict, each with a reason and a link back) asks again; you can still skip. You can accept part of it, re-run it, or push it back to a sub-thread |
| Who decides | The **AI suggests** keep or reject. **Humans decide** by default; a setting lets the AI decide |
| Conflicts | **Rule checks run instantly** on every finding (budget/time caps, opposite instructions). **AI checks** run at checkpoints (a milestone, a save to memory, every N messages) and on demand with **`@checkconflict`**. Both options are shown side by side. The **owner** decides by default; **group vote** is a setting |
| Agent replies | Agents **always read**. A per-agent / per-channel **toggle** sets whether they reply: *only when @mentioned or assigned*, or *when relevant*. "Relevant" is a deterministic check (e.g. a new decision shares a tag with the agent's task), not another AI call. A **loop breaker** stops agents from replying to each other endlessly |
| Memory | **Approved decisions are always in every agent's context** (channel or server level, never private). **Files and data are selectable**: the AI suggests the relevant ones, the user adjusts, and a live token and cost meter shows the effect. Memory levels: private, channel, server. Old items can be marked outdated, archived or deleted |
| History | A **version history** of memory, with **return to a checkpoint** (undo a bad decision). It's the same log as the activity record (who or which agent did what, when, and which memory each agent read), which also works as a contribution record for group projects |
| Agents | **Agent profiles:** owner, model (from the owner's key), instructions, role, which channels it can see, which memory it can access |
| Catch-up | "What happened while I was gone?" for each channel and sub-thread |
| Later, not in the proposal | Safe API key handling (whose key pays, encryption, spending caps) and prompt-injection protection for shared files |

## Team checkpoint: agree on these three before Phase 2
1. **Story:** "We're changing how people use AI: from alone with a chatbot to a team thinking together." Tagline: *Fire together. Wire together.*
2. **Customer:** start with hackathon teams, startups and small agencies; scale out later. *(Decided 4 Dec.)*
3. **Magic moments:** live steering → live conflict → approve on the spot → a new agent answers only from approved decisions, with sources.
