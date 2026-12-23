-- Sabotage: no-answer-yet-is-never-said
-- Breaks: sql:ASK-06
-- Expect: two working days without an answer are said
-- The days pass and the asker is told nothing.
CREATE OR REPLACE FUNCTION work.ask_unanswered(c core.comment)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  today date := core.riyadh_today();
  d date := case when c.asked_again_at is null then c.answer_by end;
  n int := coalesce((core.setting_at('work.ask_no_answer_days', null, today) #>> '{}')::int, 2);
begin
  if not c.question_open then
    return false;
  end if;
  if d is null then
    d := core.riyadh_day(coalesce(c.asked_again_at, c.created_at));
    for i in 1 .. n loop
      d := core.next_working_day(d);
    end loop;
  end if;
  return false;
end
$function$;
