-- Board housekeeping: a way to pull an entry off the board, and a rate limit
-- for the submit function.

-- Pull an entry (offensive initials that slip past the list, or a bot) with
--   update public.scores set hidden = true where id = <id>;
-- It stays in the table, so the same player can't sign that day again, but
-- nobody sees it and it doesn't count towards anyone's place.
alter table public.scores add column hidden boolean not null default false;

drop policy "anyone can read scores" on public.scores;
create policy "anyone can read shown scores" on public.scores
  for select to anon, authenticated using (not hidden);

-- Every call to submit notes who asked (a hash of their address, never the
-- address itself) so a script can't keep the replays busy. Only the server
-- function can see or touch this table.
create table public.submit_attempts (
  key text not null,
  at timestamptz not null default now()
);
create index submit_attempts_key on public.submit_attempts (key, at);
create index submit_attempts_at on public.submit_attempts (at);
alter table public.submit_attempts enable row level security;
revoke all on public.submit_attempts from anon, authenticated;

-- Notes one attempt and says how many this key made in the last minute.
-- Attempts older than an hour are thrown away as it goes.
create function public.submit_attempt(p_key text)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare n integer;
begin
  delete from public.submit_attempts where at < now() - interval '1 hour';
  insert into public.submit_attempts (key) values (p_key);
  select count(*) into n from public.submit_attempts
    where key = p_key and at > now() - interval '1 minute';
  return n;
end
$$;

revoke all on function public.submit_attempt(text) from public, anon, authenticated;
grant execute on function public.submit_attempt(text) to service_role;
