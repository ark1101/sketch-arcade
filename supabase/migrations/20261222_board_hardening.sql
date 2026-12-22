-- Closes three small gaps found in a review of the board. Nothing here changes
-- what the page or the submit function call, so it can be applied on its own.

-- 1. The rate limit counted only attempts that had already been saved, so a
-- burst sent all at once saw none of each other and every one got through.
-- Attempts by the same key now queue up behind a lock, one after the other.
-- An address far over the limit is still refused, but stops adding rows.
create or replace function public.submit_attempt(p_key text)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  -- Attempts older than an hour are thrown away as it goes. Rows another call
  -- is already throwing away are left to it, so calls never wait on each other.
  delete from public.submit_attempts where ctid = any (array(
    select a.ctid from public.submit_attempts a
    where a.at < now() - interval '1 hour'
    limit 1000 for update skip locked
  ));
  -- clock_timestamp, not now: this call may have waited for the lock.
  select count(*) into n from public.submit_attempts
    where key = p_key and at > clock_timestamp() - interval '1 minute';
  if n < 100 then
    insert into public.submit_attempts (key, at) values (p_key, clock_timestamp());
  end if;
  return n + 1;
end
$$;
revoke all on function public.submit_attempt(text) from public, anon, authenticated;
grant execute on function public.submit_attempt(text) to service_role;

-- 2. The hub reads every game's day and week at once (leaders, weekly), and
-- there was no index that starts with the day: each visit read the whole table.
create index if not exists scores_day on public.scores (day);

-- 3. Supabase hands new tables' sequences to visitors by default. The API has
-- no way to reach this one, but there's no reason for them to have it.
revoke all on sequence public.scores_id_seq from anon, authenticated;
