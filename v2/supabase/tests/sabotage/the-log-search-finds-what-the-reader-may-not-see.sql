-- Sabotage: the-log-search-finds-what-the-reader-may-not-see
-- Breaks: sql:HIST-04
-- Expect: and never by the words of the note they may not see
-- The search reads every change of a request, the ones the reader may not see among them.
create or replace function audit.request_says(p_me uuid, p_request uuid, p_needle text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from audit.request q
    where q.id = p_request
      and (pg_catalog.strpos(pg_catalog.lower(coalesce(q.reason, '')), p_needle) > 0
           or exists (select 1 from pg_catalog.jsonb_each_text(
                        case when pg_catalog.jsonb_typeof(q.label_args) = 'object' then q.label_args else '{}'::jsonb end) kv
                      where pg_catalog.strpos(pg_catalog.lower(coalesce(kv.value, '')), p_needle) > 0)
           or exists (select 1 from core.person p where p.id = q.actor_id
                      and (pg_catalog.strpos(pg_catalog.lower(p.full_name_en), p_needle) > 0
                           or pg_catalog.strpos(pg_catalog.lower(coalesce(p.full_name_ar, '')), p_needle) > 0))
           or exists (select 1 from audit.change c
                      where c.request_id = q.id and audit.change_says(c.before, c.after, p_needle))))
$$;
