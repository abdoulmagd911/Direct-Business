-- Sabotage: an-appraisal-record-has-no-rule-of-its-own
-- Breaks: sql:APR-07
-- Expect: reads none of it in Activity, from the start
-- An appraisal's records go by the page alone, like a cycle or a template.
update core.entity set private = false, visible = null where key in ('appraisal', 'appraisal_score', 'appraisal_item_param');
