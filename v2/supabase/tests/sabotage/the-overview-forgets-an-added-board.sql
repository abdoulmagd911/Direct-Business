-- Sabotage: the-overview-forgets-an-added-board
-- Breaks: sql:OVW-03
-- Expect: a board an admin adds has its block
-- Only the boards the app came with have a block (V720).
create or replace function overview.start_blocks()
returns table (view text, kind text, page text, width text, rows int, shown boolean, sort int, title_en text, title_ar text)
language sql stable security definer set search_path = ''
as $$
  select b.view, b.kind, b.page, b.width, b.rows, b.shown,
         (pg_catalog.row_number() over (partition by b.view order by b.o, b.n, b.kind))::int, b.title_en, b.title_ar
  from (
    select f.view, f.kind, f.page, f.width, f.rows, f.shown, f.o, 0 as n, null::text as title_en, null::text as title_ar
    from (values
      ('team', 'today',        'tasks',    'half', 3, true,  1),
      ('team', 'waits',        null,       'half', 5, true,  2),
      ('team', 'kpi_pace',     'kpis',     'half', 6, true,  3),
      ('team', 'team_load',    'tasks',    'half', 6, true,  5),
      ('team', 'reports',      'reports',  'half', 4, true,  6),
      ('team', 'projects',     'projects', 'half', 5, false, 8),
      ('team', 'achievements', 'kpis',     'half', 5, false, 9),
      ('team', 'finance',      'finance',  'half', 3, false, 10),
      ('team', 'figures',      'overview', 'full', 7, false, 11),
      ('me',   'today',        'tasks',    'half', 4, true,  1),
      ('me',   'my_kpis',      'appraisal','half', 5, true,  2),
      ('me',   'waits',        null,       'half', 5, true,  3),
      ('me',   'my_pipeline',  'pipeline', 'half', 5, true,  4),
      ('me',   'projects',     'projects', 'half', 5, true,  5),
      ('me',   'achievements', 'kpis',     'half', 5, false, 6),
      ('me',   'kpi_pace',     'kpis',     'half', 6, false, 7),
      ('me',   'reports',      'reports',  'half', 4, false, 8)
    ) f (view, kind, page, width, rows, shown, o)
    union all
    -- the tenders' board is the one the page starts with (board 40); the others wait in Hidden, one press away
    select 'team', 'board:' || p.key, 'pipeline', 'half', 8, p.base = 'tender', case when p.base = 'tender' then 4 else 7 end,
           p.sort, p.name_en, p.name_ar
    from pipeline.board p where p.deleted_at is null and p.key in ('corporate', 'tender', 'partnership')
  ) b
$$;
