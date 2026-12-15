-- Sabotage: a-manager-changes-a-plan-status
-- Breaks: sql:PCE-04
-- Expect: a manager does not change a plan's status
-- Anyone with a level on KPIs changes a plan's status.
create or replace function perf.plan_set_status(p_id uuid, p_status text, p_version int default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('kpis', 'full');
  pl perf.plan;
  req uuid;
begin
  if p_status is null or p_status not in ('draft', 'active', 'closed') then
    raise exception using errcode = 'P0001', message = 'plan.status_invalid', detail = coalesce(p_status, '');
  end if;
  select * into pl from perf.plan p where p.id = p_id and p.deleted_at is null for update;
  if pl.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  perform core.check_version('perf.plan', p_id, p_version, array['status']);
  if not ((pl.status = 'draft' and p_status = 'active')
          or (pl.status = 'active' and p_status = 'closed')
          or (pl.status = 'closed' and p_status = 'active')) then
    raise exception using errcode = 'P0001', message = 'plan.status_invalid',
      detail = pl.status || ' > ' || p_status;
  end if;
  req := audit.begin('ui', case p_status when 'active' then case when pl.status = 'closed' then 'plan.reopened'
                                                             else 'plan.activated' end
                                         else 'plan.closed' end,
                     pg_catalog.jsonb_build_object('plan', p_id, 'year', pl.year, 'from', pl.status));
  update perf.plan x set
    status = p_status,
    activated_at = case when p_status = 'active' and pl.status = 'draft' then pg_catalog.now() else x.activated_at end,
    closed_at = case when p_status = 'closed' then pg_catalog.now() else null end
  where x.id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'status', p_status,
    'version', (select x.version from perf.plan x where x.id = p_id), 'request_id', req);
end
$$;
