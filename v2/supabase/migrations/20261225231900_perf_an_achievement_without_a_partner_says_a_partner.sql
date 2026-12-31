-- V895: the line of an achievement whose partner is not known reads "Contract signed with a partner: ...", in words, not
-- "with —". An admin may write each category's line, so the word stands where the name would, in any of them.
create or replace function perf.line_of(p_id uuid, p_locale text default 'en') returns text
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
           case when p_locale = 'ar' then c.line_template_ar else c.line_template_en end,
           '{title}', a.title),
           '{organisation}', coalesce(case when p_locale = 'ar' then coalesce(pt.trade_name_ar, pt.trade_name_en)
                                           else pt.trade_name_en end,
                                      case when p_locale = 'ar' then 'شريك' else 'a partner' end)),
           '{count}', a.count::text),
           '{deal_value}', coalesce(pg_catalog.to_char(a.deal_value, 'FM999,999,999,990.00'), '—'))
  from perf.achievement a
  join perf.achievement_category c on c.id = a.category_id
  left join partner.partner pt on pt.id = a.partner_id
  where a.id = p_id
$$;
