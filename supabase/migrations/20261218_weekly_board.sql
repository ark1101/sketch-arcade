-- The weekly board: for each game, every player's best five days of a Monday to
-- Sunday week added up. Player ids are private (anon can't read the column),
-- so this sums by player inside the database and hands back only initials,
-- totals, days counted and places, plus whether a row is the caller's own.
--
-- Downhill Line scores times, so there more days counted come first, then the
-- lower total. Ties go to whoever got there first. Pulled (hidden) runs never
-- count.
create function public.weekly(p_day date, p_player uuid default null)
returns table (game text, initials text, total integer, days integer, place integer, mine boolean)
language sql stable security definer set search_path = ''
as $$
  with bounds as (
    select date_trunc('week', p_day::timestamp)::date as d0
  ), week as (
    select s.game, s.player, s.score, s.initials, s.created_at,
      row_number() over (
        partition by s.game, s.player
        order by case when s.game = 'downhill' then s.score else -s.score end, s.created_at
      ) as k,
      row_number() over (partition by s.game, s.player order by s.day desc, s.created_at desc) as latest
    from public.scores s, bounds b
    where s.day between b.d0 and b.d0 + 6 and not s.hidden
  ), totals as (
    select w.game, w.player,
      max(w.initials) filter (where w.latest = 1) as initials,
      (sum(w.score) filter (where w.k <= 5))::int as total,
      (count(*) filter (where w.k <= 5))::int as days,
      max(w.created_at) filter (where w.k <= 5) as last_at
    from week w
    group by w.game, w.player
  ), ranked as (
    select t.*,
      row_number() over (
        partition by t.game
        order by case when t.game = 'downhill' then -t.days else 0 end,
          case when t.game = 'downhill' then t.total else -t.total end,
          t.last_at
      ) as place
    from totals t
  )
  select r.game, r.initials, r.total, r.days, r.place::int, coalesce(r.player = p_player, false)
  from ranked r
  where r.place <= 10 or r.player = p_player
  order by r.game, r.place
$$;

revoke all on function public.weekly(date, uuid) from public;
grant execute on function public.weekly(date, uuid) to anon, authenticated;
