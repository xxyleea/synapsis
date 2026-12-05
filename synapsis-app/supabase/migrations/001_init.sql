-- Synapsis: one versioned JSON document per server (hackathon build).
-- Run this once in the Supabase SQL editor.
create table if not exists public.synapsis_servers (
  slug        text primary key,
  state       jsonb       not null,
  version     integer     not null default 1,
  updated_at  timestamptz not null default now()
);

-- Row Level Security on, with no policies: only the server (service role key)
-- can read or write. Browsers never touch this table; they only listen to
-- the Realtime broadcast channel "synapsis:<slug>".
alter table public.synapsis_servers enable row level security;
