select 'col' t, table_name||'.'||column_name||':'||data_type||':'||is_nullable k from information_schema.columns where table_schema='public'
union all select 'fun', p.proname||'('||pg_get_function_identity_arguments(p.oid)||'):'||md5(regexp_replace(pg_get_functiondef(p.oid),'\s+',' ','g')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
union all select 'pol', tablename||'.'||policyname||':'||cmd||':'||coalesce(qual,'') from pg_policies where schemaname in ('public','storage')
union all select 'rls', relname||':'||relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where nspname='public' and relkind='r'
union all select 'grant', table_name||':'||privilege_type from information_schema.role_table_grants where grantee='authenticated' and table_schema='public'
union all select 'con', conrelid::regclass||'.'||conname from pg_constraint c join pg_namespace n on n.oid=c.connamespace where nspname='public'
union all select 'cron', jobname||':'||schedule||':'||command from cron.job
union all select 'view', table_name||':'||md5(regexp_replace(view_definition,'\s+',' ','g')) from information_schema.views where table_schema='public'
union all select 'trg', event_object_table||'.'||trigger_name from information_schema.triggers where trigger_schema='public';
