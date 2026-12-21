# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Esquema `pascaldent` (proyecto compartido)

Este proyecto Supabase lo comparten otros productos. Todas las tablas, funciones, triggers y políticas de PascalDent viven en el esquema `pascaldent`; las migraciones no crean ni modifican nada en `public` ni en otros esquemas (solo referencian `auth.users` y `auth.uid()`).

**Paso obligatorio tras aplicar las migraciones:** en el panel de Supabase, Project Settings > API > "Exposed schemas", agregar `pascaldent` (junto a los que ya haya, sin quitarlos). Sin esto PostgREST responde 406/PGRST106 a todas las consultas y `.rpc`. Los clientes de `src/lib/supabase/` ya usan `db: { schema: "pascaldent" }`.

Permisos: `anon` solo tiene `usage` sobre el esquema (no lee tablas); `authenticated` tiene select/insert/update/delete sobre las tablas, siempre filtrado por Row Level Security, y `execute` sobre `feature_enabled`, `current_clinic_id`, `is_platform_admin` e `is_clinic_admin`.

Pruebas SQL (Postgres local, incluye la comprobación de que no se crea ningún objeto fuera de `pascaldent`): `su postgres -c "$PWD/supabase/tests/run.sh"`.

Segundo factor (migración 20261220000004): `pascaldent.is_aal2()` lee `auth.jwt()->>'aal'`. Las políticas de escritura de platform_admin y clinic_admin exigen aal2; las lecturas siguen con aal1. Aplicar esta migración en la base real solo después de que el super administrador y los dueños tengan su 2FA activa (flujo /seguridad/activar-2fa); de lo contrario quedarían sin poder escribir.

