-- Sabotage: a-move-up-moves-nothing
-- Breaks: sql:APR-04
-- Expect: and now comes first
-- Move up no longer swaps the two places.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.template_node_move(uuid, uuid, text)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'ids[swap] := p_id;') = 0 then
    raise exception 'sabotage out of date: the swap moved';
  end if;
  execute pg_catalog.replace(src, 'ids[swap] := p_id;', 'ids[swap] := ids[swap];');
end
$$;
