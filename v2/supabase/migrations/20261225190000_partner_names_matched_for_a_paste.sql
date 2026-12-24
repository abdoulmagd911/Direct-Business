-- Landing 95 (tracker row 80; V780): the Past work grid on Achievements asks which organisation each pasted name is.
-- Like core.people_match: every name in one call, each answered exactly one, none or several, never a guess. Trade
-- names come first, then official names (V77); folded, so every spelling of a name is one. Both sides count (an MoU is
-- signed with a supplier as often as with a partner), and an organisation the asker may not see answers as none. A
-- merged organisation is left out: the one it was merged into answers.
create function partner.names_match(p_names text[]) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  return coalesce((
    with asked as (
      select distinct n as name, norm.fold(n) as folded from pg_catalog.unnest(coalesce(p_names, '{}')) n
      where norm.fold(n) <> ''
    ), known as materialized (
      select p.id, x.kind, norm.fold(x.name) as folded
      from partner.partner p
      cross join lateral (values (1, p.trade_name_en), (1, p.trade_name_ar), (2, p.official_name_en),
                                 (2, p.official_name_ar)) x (kind, name)
      where p.deleted_at is null and p.merged_into_id is null and x.name is not null
    ), hit as (
      select distinct a.name, k.kind, k.id from asked a join known k on k.folded = a.folded
      where authz.can_see_as(me, 'partner.partner', k.id)
    ), best as (
      select h.name, pg_catalog.array_agg(h.id) as ids from hit h
      where h.kind = (select min(b.kind) from hit b where b.name = h.name)
      group by h.name
    )
    select pg_catalog.jsonb_object_agg(a.name, case
        when b.ids is null then pg_catalog.jsonb_build_object('kind', 'none')
        when pg_catalog.cardinality(b.ids) = 1 then pg_catalog.jsonb_build_object('kind', 'one', 'id', b.ids[1])
        else pg_catalog.jsonb_build_object('kind', 'many') end)
    from asked a left join best b on b.name = a.name), '{}'::jsonb);
end
$$;
revoke all on function partner.names_match(text[]) from public;
grant execute on function partner.names_match(text[]) to authenticated;

create function api.partner_names_match(p_names text[]) returns jsonb
language sql stable security invoker set search_path = '' as $$ select partner.names_match(p_names) $$;
revoke all on function api.partner_names_match(text[]) from public;
grant execute on function api.partner_names_match(text[]) to authenticated;
