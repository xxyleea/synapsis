# Synapsis: working prototype

A real, multi-user version of Synapsis. Everyone on the same Wi-Fi opens the same room in their browser, sees every message live, and works with AI agents that split work into branches. Only the findings the team approves in a merge request go into shared memory.

- **Real-time collaboration:** one Node.js server holds the shared state and pushes every change to every open browser.
- **Real AI agents:** with an Anthropic API key, agents run on Claude (`claude-opus-5-5`, low effort for speed). Without a key, they fall back to scripted replies so the demo still works.

## Run it

Requires Node.js 18 or newer.

```bash
cd synapsis-live
npm install
```

Optional, for live Claude agents (PowerShell):

```powershell
$env:ANTHROPIC_API_KEY = "your key"
```

Then start the server:

```bash
npm start
```

The terminal prints two addresses:

- **This laptop:** `http://localhost:3000`
- **Same Wi-Fi:** `http://<your-ip>:3000`. Teammates open this one on their own laptops or phones. If Windows asks about the firewall, allow access on private networks.

The top bar shows **Live Claude agents** or **Scripted agents**, so you always know which mode you're in.

## Try it (2 minutes)

1. Each person opens the link and picks their name.
2. Set the goal: `/goal Ship the Synapsis demo and a 5-minute pitch by 14:00`
3. Split it: `/split demo, deck, research` (or just `/split`, and the Coordinator proposes the tasks itself when Claude is on). Click **Confirm split**, then **Create these threads**.
4. Agents post their first findings in each thread. Click **Split view** to see two threads side by side.
5. Ping an agent: `@Deck make the slides monochrome`. If a teammate then says `@Deck keep the neon green style`, the agent stops and asks the team to choose.
6. Merge: `/merge Demo` opens the AI merge request. Tick what to keep and click **Merge selected**. Conflicting items (for example, two branches each claiming 3 of the 5 minutes) must be resolved first.
7. Ask `@Coordinator what's our plan?`. It answers only from approved decisions.
8. Anyone who joins late gets a private catch-up summary.

Type `/help` in the chat for all commands.

## Settings

| Variable | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | not set | Turns on live Claude agents |
| `SYNAPSIS_MODEL` | `claude-opus-5-5` | Claude model the agents use |
| `PORT` | `3000` | Port the server listens on |

## Limits (it's a prototype)

- State lives in memory: restarting the server starts a fresh room.
- No accounts or passwords: anyone on the network who has the link can join and pick any name.
- Instruction conflicts are detected with simple keyword rules (deck style, pricing style, database, login). Budget and time conflicts between branches rely on the agents tagging their findings.
- The token counter is a placeholder, not real billing.
- In one browser, all tabs share the same saved name. To act as two people on one laptop, use two different browsers, or switch with the **You are** menu.
