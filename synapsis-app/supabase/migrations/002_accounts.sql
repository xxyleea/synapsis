-- Synapsis accounts: which servers each signed-in user belongs to.
-- Run once in the Supabase SQL editor, after 001_init.sql.
-- Sign-in itself uses Supabase Auth (email link); turn on the Email provider in
-- Authentication > Providers, and add the app's URL under Authentication > URL Configuration.
create table if not exists public.synapsis_members (
  user_id     uuid        not null references auth.users (id) on delete cascade,
  slug        text        not null references public.synapsis_servers (slug) on delete cascade,
  person_id   text        not null,
  server_name text        not null default '',
  last_seen   timestamptz not null default now(),
  primary key (user_id, slug)
);
create index if not exists synapsis_members_user on public.synapsis_members (user_id, last_seen desc);

-- Same rule as servers: only the server (service role key) reads or writes.
alter table public.synapsis_members enable row level security;
