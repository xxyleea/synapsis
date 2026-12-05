# Synapsis

Fire together. Wire together. One live room where people and AI agents work side by side, and every approved decision becomes memory the whole team and every agent share.

**Approve once. Every agent updates.** In `/try`, the Growth Agent asks which campus to launch at first. Pick "HKU first" and the Growth, Pricing and Code agents each rewrite their own drafts within seconds, each saying whose approval it followed, and the budget conflict clears itself. Nobody copies anything between chats.

![One approval, every agent updates](docs/ripple.gif)

## Run it (no keys needed)

```
npm install
npm run dev
```

Open http://localhost:3000. With no keys, Synapsis runs in **local mode**: state lives in the server's memory (lost on restart) and agents use scripted replies. The whole demo works this way.

- `/try` makes your own copy of the demo server.
- `/s/demo-stage` is the shared stage demo server.

## Add keys (optional)

Copy `.env.example` to `.env.local` and replace the `YOUR_...` values. Each part switches on by itself:

| Keys | What turns on |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Saved state + realtime across server instances, and accounts. Run `supabase/migrations/001_init.sql`, `002_accounts.sql` and `003_grants.sql`, in that order, once in the Supabase SQL editor first. |
| `OPENROUTER_API_KEY` | Live agents for everyone (server key). Members can also paste their own OpenRouter key in Settings; agents they own then run on it. |

Restart `npm run dev` after editing `.env.local`. The top bar shows the mode: Local mode / Saved, and Scripted agents / Live agents.

## Accounts (Supabase mode)

Signing in is optional. Anyone can still join a server with just a name; that seat lives in their browser.

- **Sign in** with an email link (Supabase Auth). A signed-in member's seat follows them to any device, and the home page lists their servers.
- Joining by a name that isn't signed in yet, while signed in, claims that seat for your account.
- A seat tied to an account only acts for that account: nobody else can type the same name and act as them.

To switch it on: in Supabase, turn on **Authentication > Providers > Email**, and under **Authentication > URL Configuration** set the Site URL to the app's public URL (and add it to Redirect URLs). Supabase's built-in email sender is rate-limited; add your own SMTP before real launch.

## How it is built

- Next.js App Router, React, TypeScript. No UI library.
- **Storage:** one versioned JSON document per server (`synapsis_servers`). Writes use optimistic locking with retry. This is a hackathon choice; `docs/userflow.md` describes the normalized tables we move to later.
- **Live updates:** Supabase Realtime broadcast in Supabase mode, Server-Sent Events in local mode, plus a 20s poll as a safety net.
- **Agents:** OpenRouter chat completions. Key order: the agent owner's key, then the server key, then scripted text. A per-server call cap (`SYNAPSIS_MAX_CALLS`) limits spend. Loop breaker: at most 3 agent replies per human action.
- Budget conflicts are checked by rules instantly; `@checkconflict` runs the AI meaning check.

Key files: `src/lib/engine.ts` (all actions and agent logic), `src/lib/store.ts` (storage), `src/components/App.tsx` (UI).
