-- Floodlight's arcade run joins the board, and long share codes fit.

-- The unique (game, day, code) key indexed the whole code, and a btree entry
-- can't be bigger than about 2.7 kB, so any run with a longer code was turned
-- away with an error. The same rule now indexes a hash of the code instead.
alter table public.scores drop constraint scores_game_day_code_key;
create unique index scores_game_day_code_hash on public.scores (game, day, md5(code));

alter table public.scores drop constraint scores_game_check;
alter table public.scores add constraint scores_game_check
  check (game in ('frame-job','firebreak','snowplow','herd','downhill','ant-trail','tide-moat','minnow','floodlight'));

-- An arcade run is fifteen fights' worth of inputs, so Floodlight's codes run longer.
alter table public.scores drop constraint scores_code_check;
alter table public.scores add constraint scores_code_check
  check (char_length(code) <= case when game = 'floodlight' then 40000 else 8000 end);
