-- The shared hi-score table, as applied to the Supabase project.
-- One row per finished daily puzzle. Rows are written only by the `submit`
-- edge function, after it replays the run from its share code.
create table public.scores (
  id bigint generated always as identity primary key,
  game text not null check (game in ('frame-job','firebreak','snowplow','herd','downhill','ant-trail','tide-moat','minnow')),
  day date not null,
  score integer not null,
  initials text not null check (initials ~ '^[A-Z]{3}$'),
  code text not null check (char_length(code) <= 4000),
  player uuid not null,
  created_at timestamptz not null default now(),
  unique (game, day, player),
  unique (game, day, code)
);

create index scores_board on public.scores (game, day, score desc);
create index scores_all_time on public.scores (game, score desc);

alter table public.scores enable row level security;

create policy "anyone can read scores" on public.scores
  for select to anon, authenticated using (true);

-- Visitors may read the board but never the player ids, and may not write.
revoke all on public.scores from anon, authenticated;
grant select (id, game, day, score, initials, code, created_at) on public.scores to anon, authenticated;

-- The top three of every game on one day, for the hub. Downhill is a time,
-- so lower wins there.
create function public.leaders(p_day date)
returns table (game text, initials text, score integer, code text, place integer)
language sql stable security invoker set search_path = ''
as $$
  select t.game, t.initials, t.score, t.code, t.place::int
  from (
    select s.game, s.initials, s.score, s.code,
      row_number() over (
        partition by s.game
        order by case when s.game = 'downhill' then s.score else -s.score end, s.created_at
      ) as place
    from public.scores s
    where s.day = p_day
  ) t
  where t.place <= 3
  order by t.game, t.place
$$;

revoke all on function public.leaders(date) from public;
grant execute on function public.leaders(date) to anon, authenticated;
