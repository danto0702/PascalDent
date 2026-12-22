#!/usr/bin/env bash
# Concurrencia REAL de RIPS (F4-2b): dos conexiones intentan incluir la misma atención a la vez. Solo una lo logra.
set -uo pipefail
DB="${TEST_DB_NAME:?falta TEST_DB_NAME (lo define run.sh)}"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
fallos=0
ok()   { echo "OK: $1"; }
falla(){ echo "FALLA: $1"; fallos=$((fallos + 1)); }
q()    { psql -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }

X='cccccccc-0000-0000-0000-00000000000c'
U='cccc0001-0000-0000-0000-000000000001'
B='cccc0002-0000-0000-0000-000000000001'
P='cccc0003-0000-0000-0000-000000000001'
como="set role authenticated; set request.jwt.claims = '{\"sub\":\"$U\"}';"

psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<SQL
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select '$X', 'Clínica RIPS conc', 'clinica-rips-conc', id, 'completo' from pascaldent.plans where code = 'premium';
insert into auth.users (id, email) values ('$U', 'rips-conc@test');
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name) select '$U', '$X', id, 'Dueño' from pascaldent.roles where code = 'owner' and clinic_id is null;
insert into pascaldent.branches (id, clinic_id, name) values ('$B', '$X', 'Sede');
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos) values ('$P', '$X', 'CC', '97000001', 'Paciente', 'Concurrente');
$como
select pascaldent.create_clinical_evolution('$P', '{"formato":"libre","nota_libre":"Ficticia","diagnosticos":[{"tipo":"principal","descripcion":"Dx"}],"procedimientos":[{"descripcion":"Ficticio"}]}'::jsonb);
SQL
[ $? -eq 0 ] || { echo "FALLA: no se pudieron crear los datos"; exit 1; }
PROC="$(q "select id from pascaldent.evolution_procedures where patient_id = '$P'")"
enc() { echo "{\"branch_id\":\"$B\",\"num_factura\":\"$1\",\"fecha_factura\":\"2026-12-01\",\"total_factura\":0,\"periodo_desde\":\"2026-12-01\",\"periodo_hasta\":\"2026-12-31\"}"; }

cat > "$T/a.sql" <<SQL
$como
begin;
select 'creado' from pascaldent.rips_create_draft('$(enc CONC-1)'::jsonb, array['$PROC']::uuid[]);
select pg_sleep(2);
commit;
SQL
cat > "$T/b.sql" <<SQL
$como
select 'creado' from pascaldent.rips_create_draft('$(enc CONC-2)'::jsonb, array['$PROC']::uuid[]);
SQL
psql -q -At -d "$DB" -f "$T/a.sql" > "$T/a.out" 2>&1 &
pa=$!
sleep 0.6
psql -q -At -d "$DB" -f "$T/b.sql" > "$T/b.out" 2>&1
wait $pa
grep -q "^creado$" "$T/a.out" && ok "la primera conexión crea el RIPS" || falla "la primera no creó: $(cat "$T/a.out")"
grep -q "ya está en otro RIPS" "$T/b.out" && ok "la segunda espera y se rechaza" || falla "la segunda no fue rechazada: $(cat "$T/b.out")"
[ "$(q "select count(*) from pascaldent.rips_lines where procedure_id = '$PROC' and vigente")" = "1" ] && ok "la atención quedó en un solo documento" || falla "atención duplicada"

if [ "$fallos" -gt 0 ]; then echo "CONCURRENCIA RIPS: $fallos fallos"; exit 1; fi
echo "CONCURRENCIA RIPS: TODO OK"
