-- Huella de los objetos de los esquemas ajenos (public y auth): clases, funciones, tipos, triggers, políticas y permisos.
select 'clase ' || n.nspname || '.' || c.relname || ' ' || c.relkind::text || ' ' || coalesce(c.relacl::text, '') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'auth')
union all select 'func ' || n.nspname || '.' || p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text, '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'auth')
union all select 'tipo ' || n.nspname || '.' || t.typname from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname in ('public', 'auth')
union all select 'trigger ' || tg.tgrelid::regclass::text || ' ' || tg.tgname from pg_trigger tg join pg_class c on c.oid = tg.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'auth') and not tg.tgisinternal
union all select 'politica ' || schemaname || '.' || tablename || ' ' || policyname from pg_policies where schemaname in ('public', 'auth')
union all select 'esquema ' || nspname || ' ' || coalesce(nspacl::text, '') from pg_namespace where nspname in ('public', 'auth')
order by 1;
