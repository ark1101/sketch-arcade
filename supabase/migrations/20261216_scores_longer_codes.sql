-- Live games log every input, so a long, busy run can pass 4000 characters.
alter table public.scores drop constraint scores_code_check;
alter table public.scores add constraint scores_code_check check (char_length(code) <= 8000);
