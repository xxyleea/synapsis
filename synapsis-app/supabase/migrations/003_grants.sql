-- Let the server's key (service_role / secret) use the Synapsis tables.
-- Newer Supabase projects don't grant API roles access to tables made in the SQL editor,
-- which shows up as "permission denied for table synapsis_servers". Run once, after 001 and 002.
-- Browsers still can't touch these tables: RLS stays on, with no policies for anon or authenticated.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.synapsis_servers to service_role;
grant select, insert, update, delete on public.synapsis_members to service_role;
