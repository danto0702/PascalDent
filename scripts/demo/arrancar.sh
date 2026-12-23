#!/usr/bin/env bash
# SOLO DESARROLLO LOCAL: base ficticia + PostgREST + puerta de sesiones. Ver scripts/demo/LEEME.md.
# Uso: POSTGREST=/ruta/postgrest scripts/demo/arrancar.sh   (requiere Postgres local; se ejecuta como un usuario con acceso a «postgres»)
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=pascaldent_demo
sudo_pg() { su postgres -c "psql -v ON_ERROR_STOP=1 -q -d $1"; }
echo "drop database if exists $DB; " | sudo_pg postgres; echo "create database $DB" | sudo_pg postgres
sudo_pg $DB < supabase/tests/00_shim_supabase.sql
for f in supabase/migrations/*.sql; do sudo_pg $DB < "$f"; done
{ echo "create temp table t(codigo text,descripcion text,capitulo text,grupo text,subgrupo text,categoria text,es_odontologico boolean,notas text,version text,vigencia_desde date);"
  echo "copy t from stdin with (format csv, header);"; tr -d '\r' < supabase/data/cups_2026_res2706.csv; echo '\.'
  echo "insert into pascaldent.cups_versions (id,resolucion,vigencia_desde,cantidad,estado,published_at) select 'de300000-0000-4000-8000-000000000001', min(version), min(vigencia_desde), count(*), 'vigente', now() from t;"
  echo "insert into pascaldent.cups_catalog (codigo,descripcion,capitulo,grupo,subgrupo,categoria,es_odontologico,notas,vigencia_desde,version_id,activo) select codigo,descripcion,capitulo,grupo,subgrupo,categoria,es_odontologico,notas,vigencia_desde,'de300000-0000-4000-8000-000000000001',true from t;"; } | sudo_pg $DB
{ echo "create temp table t(codigo text,nombre text,descripcion text,habilitado text,aplica_sexo smallint,edad_min smallint,edad_max smallint,capitulo text,es_odontologico text);"
  echo "copy t from stdin with (format csv, header);"; tr -d '\r' < supabase/data/cie10_sispro.csv; echo '\.'
  echo "insert into pascaldent.cie10_catalog (codigo,nombre,descripcion,capitulo,aplica_sexo,edad_min,edad_max,es_odontologico,activo) select codigo,nombre,descripcion,capitulo,aplica_sexo,edad_min,edad_max,es_odontologico='True',habilitado='True' from t;"; } | sudo_pg $DB
sudo_pg $DB < scripts/demo/datos.sql
sudo_pg $DB < scripts/demo/clinica-ejemplo.sql
sudo_pg $DB <<'S'
do $$ begin if not exists (select 1 from pg_roles where rolname = 'demo_rest') then create role demo_rest login noinherit password 'demo-local'; end if; end $$;
grant anon, authenticated, service_role to demo_rest;
S
PGRST_DB_URI="postgres://demo_rest:demo-local@127.0.0.1:5432/$DB" PGRST_DB_SCHEMAS=pascaldent PGRST_DB_ANON_ROLE=anon PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=54322 \
  PGRST_JWT_SECRET=clave-local-de-demostracion-sin-valor-real-000 "${POSTGREST:-postgrest}" &
node scripts/demo/puerta.mjs &
wait
