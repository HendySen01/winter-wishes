-- Use a dedicated read-only session after pausing traffic and maintenance.
-- psql -XAtq -v ON_ERROR_STOP=1 -f scripts/ops/manual.sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SELECT row_to_json(snapshot) AS snapshot FROM (
SELECT to_char(current_timestamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
(SELECT json_agg(tablename ORDER BY tablename) FROM pg_tables WHERE schemaname='public') AS names,
(SELECT json_build_object('last_value',last_value::text,'is_called',is_called) FROM public.wish_interaction_seq_seq) AS sequence,
json_build_object('user',(SELECT coalesce(json_agg(t),'[]')::text FROM public."user" t),
'account',(SELECT coalesce(json_agg(t),'[]')::text FROM public."account" t),
'session','[]'::text,
'verification','[]'::text,
'rateLimit',(SELECT coalesce(json_agg(t),'[]')::text FROM public."rateLimit" t),
'wish_migrations',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_migrations" t),
'wish_gift',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_gift" t),
'wish_media',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_media" t),
'wish_gift_media',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_gift_media" t),
'wish_publication',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_publication" t),
'wish_publication_media',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_publication_media" t),
'wish_share_policy',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_share_policy" t),
'wish_interaction',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_interaction" t),
'wish_budget',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_budget" t),
'wish_sign_out',(SELECT coalesce(json_agg(t),'[]')::text FROM public."wish_sign_out" t)) AS rows
) AS snapshot;
COMMIT;
