-- Lamplighter joins the board.
alter table public.scores drop constraint scores_game_check;
alter table public.scores add constraint scores_game_check
  check (game in ('frame-job','firebreak','snowplow','herd','downhill','ant-trail','tide-moat','minnow','floodlight','lamplighter'));
