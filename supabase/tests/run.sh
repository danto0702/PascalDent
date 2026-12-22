#!/usr/bin/env bash
# Aplica las migraciones en un Postgres local y corre las pruebas SQL (aislamiento RLS y cascada).
# Uso: PGHOST=... PGUSER=postgres supabase/tests/run.sh   (requiere psql y permisos para crear una BD temporal)
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-pascaldent_test}"
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
ANTES="$(mktemp)"; DESPUES="$(mktemp)"; trap 'rm -f "$ANTES" "$DESPUES"' EXIT
P="psql -v ON_ERROR_STOP=1 -q -d $DB"
$P -f tests/00_shim_supabase.sql
$P -At -f tests/snapshot_objetos.sql > "$ANTES"
for f in migrations/*.sql; do echo "== migración $f"; $P -f "$f"; done
# Prueba: las migraciones no crean ni cambian nada fuera de pascaldent (public y auth quedan idénticos).
$P -At -f tests/snapshot_objetos.sql > "$DESPUES"
if ! diff -u "$ANTES" "$DESPUES"; then echo "FALLO: las migraciones modificaron objetos fuera de pascaldent"; exit 1; fi
echo "OK: sin objetos nuevos ni cambios fuera de pascaldent ($(wc -l < "$ANTES") objetos vigilados)"
for f in tests/0[1-9]_*.sql tests/[1-9][0-9]_*.sql; do echo "== prueba $f"; $P -f "$f"; done
# Concurrencia real (varias conexiones, datos confirmados): scripts tests/NN_*.sh.
export TEST_DB_NAME="$DB"
for f in tests/[1-9][0-9]_*.sh; do [ -e "$f" ] || continue; echo "== prueba $f"; bash "$f"; done
echo "TODAS LAS PRUEBAS SQL PASARON"
