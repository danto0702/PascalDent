#!/usr/bin/env bash
# Aplica las migraciones en un Postgres local y corre las pruebas SQL (aislamiento RLS y cascada).
# Uso: PGHOST=... PGUSER=postgres supabase/tests/run.sh   (requiere psql y permisos para crear una BD temporal)
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-pascaldent_test}"
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
P="psql -v ON_ERROR_STOP=1 -q -d $DB"
$P -f tests/00_shim_supabase.sql
for f in migrations/*.sql; do echo "== migración $f"; $P -f "$f"; done
for f in tests/0[1-9]_*.sql; do echo "== prueba $f"; $P -f "$f"; done
echo "TODAS LAS PRUEBAS SQL PASARON"
