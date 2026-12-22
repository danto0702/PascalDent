#!/usr/bin/env bash
# Concurrencia REAL de caja y cobros (F3-2): varias conexiones a la vez contra la misma base, con datos confirmados (commit).
# Lo invoca run.sh con TEST_DB_NAME. Cada conexión es un proceso psql distinto con su propio usuario (claims JWT) y rol authenticated.
set -uo pipefail
DB="${TEST_DB_NAME:?falta TEST_DB_NAME (lo define run.sh)}"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
fallos=0
ok()   { echo "OK: $1"; }
falla(){ echo "FALLA: $1"; fallos=$((fallos + 1)); }
q()    { psql -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
ahora(){ date +%s%N; }

X='aaaaaaaa-0000-0000-0000-00000000000a'
u() { printf 'aaaa000%d-0000-0000-0000-000000000001' "$1"; }   # usuario n (1..9)
pac() { printf 'aaaa100%d-0000-0000-0000-000000000001' "$1"; }  # paciente n (1..9)

# ───── Datos confirmados: clínica, 9 cajeros, 9 pacientes con un presupuesto aceptado de 100.000 cada uno ─────
psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<SQL
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select '$X', 'Clínica Concurrencia', 'clinica-conc', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.services (id, clinic_id, nombre, precio_base) values ('aaaa3000-0000-0000-0000-00000000000a', '$X', 'Servicio concurrente', 100000);
$(for n in 1 2 3 4 5 6 7 8 9; do
  echo "insert into auth.users (id, email) values ('$(u $n)', 'conc$n@test');"
  r=caja; [ "$n" = 9 ] && r=admin
  echo "insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name) select '$(u $n)', '$X', id, 'Cajero $n' from pascaldent.roles where code = '$r' and clinic_id is null;"
  echo "insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos) values ('$(pac $n)', '$X', 'CC', '9000000$n', 'Paciente', 'Número $n');"
done)
SQL
[ $? -eq 0 ] || { echo "FALLA: no se pudieron crear los datos"; exit 1; }

como() { echo "set role authenticated; set request.jwt.claims = '{\"sub\":\"$1\"}';"; }
for n in 1 2 3 4 5 6 7 8 9; do
  # La caja no crea presupuestos: los arma el administrador (usuario 9).
  psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<SQL
$(como "$(u 9)")
select pascaldent.create_treatment_plan('$(pac $n)', '{"items":[{"service_id":"aaaa3000-0000-0000-0000-00000000000a","cantidad":1}]}'::jsonb) as p \gset
select pascaldent.accept_treatment_plan(:'p', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'p')));
SQL
  [ $? -eq 0 ] || { echo "FALLA: no se pudo preparar el paciente $n"; exit 1; }
  [ "$n" = 9 ] && continue
  psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<SQL
$(como "$(u $n)")
select pascaldent.open_cash_session(1000);
SQL
done
item() { q "select id from pascaldent.treatment_plan_items where patient_id = '$(pac $1)'"; }

# ───── 1. Dos cajeros a la vez sobre el MISMO ítem: el segundo espera y luego se rechaza (nunca se cobra de más) ─────
I1="$(item 1)"
cat > "$T/a.sql" <<SQL
$(como "$(u 1)")
begin;
select 'A:' || (pascaldent.register_payment('$(pac 1)', '[{"medio":"efectivo","monto":70000}]', '[{"item_id":"$I1","monto":70000}]', 'conc-ab-0001') ->> 'numero');
select pg_sleep(2.5);
commit;
SQL
cat > "$T/b.sql" <<SQL
$(como "$(u 2)")
select 'B:' || (pascaldent.register_payment('$(pac 1)', '[{"medio":"nequi","monto":70000}]', '[{"item_id":"$I1","monto":70000}]', 'conc-ab-0002') ->> 'numero');
SQL
psql -q -At -d "$DB" -f "$T/a.sql" > "$T/a.out" 2>&1 &
pa=$!
sleep 0.7
tb=$(ahora)
psql -q -At -d "$DB" -f "$T/b.sql" > "$T/b.out" 2>&1
fin_b=$(ahora)
wait $pa
espera_ms=$(( (fin_b - tb) / 1000000 ))
if grep -q "supera el saldo" "$T/b.out"; then ok "dos cajeros sobre el mismo ítem: el segundo se rechaza por saldo"; else falla "el segundo cajero no fue rechazado: $(cat "$T/b.out")"; fi
if [ "$espera_ms" -ge 1200 ]; then ok "el segundo cajero esperó a que el primero confirmara (${espera_ms} ms): hay bloqueo real por paciente"; else falla "el segundo cajero no esperó (${espera_ms} ms)"; fi
[ "$(q "select coalesce(sum(monto), 0) from pascaldent.payment_allocations where item_id = '$I1' and estado = 'activa'")" = "70000" ] && ok "el ítem quedó con 70.000 pagados (no 140.000)" || falla "el ítem quedó mal pagado"
[ "$(q "select count(*) from pascaldent.payments where patient_id = '$(pac 1)'")" = "1" ] && ok "un solo pago confirmado" || falla "hay más de un pago"

# ───── 2. Consecutivo del recibo: 7 cobros a la vez + uno que se revierte, sin saltos ni duplicados ─────
for n in 2 3 4 5 6 7 8; do
  cat > "$T/c$n.sql" <<SQL
$(como "$(u $n)")
begin;
select pascaldent.register_payment('$(pac $n)', '[{"medio":"efectivo","monto":10000}]', null, 'conc-num-000$n');
select pg_sleep(0.4);
commit;
SQL
  psql -q -At -d "$DB" -f "$T/c$n.sql" > "$T/c$n.out" 2>&1 &
done
# Un cobro que se deshace: el número que tomó no se pierde.
cat > "$T/roll.sql" <<SQL
$(como "$(u 9)")
select pascaldent.open_cash_session(0);
begin;
select pascaldent.register_payment('$(pac 9)', '[{"medio":"efectivo","monto":10000}]', null, 'conc-num-roll1');
select pg_sleep(0.3);
rollback;
SQL
psql -q -At -d "$DB" -f "$T/roll.sql" > "$T/roll.out" 2>&1 &
wait
mal=$(cat "$T"/c?.out | grep -ci "error" || true)
[ "$mal" = "0" ] && ok "los 7 cobros simultáneos terminaron sin error" || falla "hubo errores en cobros simultáneos: $(cat "$T"/c?.out)"
res=$(q "select count(*) || '/' || count(distinct numero) || '/' || min(numero) || '/' || max(numero) from pascaldent.receipts where clinic_id = '$X'")
# Recibos: 1 del escenario 1 + 7 de este escenario = 8 con números 1..8.
[ "$res" = "8/8/1/8" ] && ok "consecutivo sin saltos ni duplicados bajo concurrencia (recibos 1 a 8; el cobro revertido no consumió número)" || falla "consecutivo roto: $res"
[ "$(q "select count(*) from pascaldent.payments where idempotency_key = 'conc-num-roll1'")" = "0" ] && ok "el cobro revertido no dejó rastro" || falla "el cobro revertido dejó datos"

# ───── 3. Doble toque: dos envíos con la misma llave al mismo tiempo cobran una sola vez ─────
for k in 1 2; do
  cat > "$T/d$k.sql" <<SQL
$(como "$(u 9)")
select pascaldent.register_payment('$(pac 9)', '[{"medio":"efectivo","monto":25000}]', null, 'conc-doble-0001') ->> 'repetido';
SQL
  psql -q -At -d "$DB" -f "$T/d$k.sql" > "$T/d$k.out" 2>&1 &
done
wait
[ "$(q "select count(*) from pascaldent.payments where idempotency_key = 'conc-doble-0001'")" = "1" ] && ok "doble toque: un solo cobro" || falla "doble toque cobró más de una vez: $(cat "$T"/d?.out)"
[ "$(cat "$T"/d1.out "$T"/d2.out | grep -v '^$' | sort | tr '\n' ',')" = "false,true," ] && ok "uno cobró y el otro recibió el mismo recibo (repetido)" || falla "respuestas inesperadas: $(cat "$T"/d?.out)"
[ "$(q "select count(*) from pascaldent.receipts where patient_id = '$(pac 9)'")" = "1" ] && ok "un solo recibo para el doble toque" || falla "recibos duplicados"
[ "$(q "select sum(monto) from pascaldent.cash_movements where payment_id = (select id from pascaldent.payments where idempotency_key = 'conc-doble-0001')")" = "25000" ] && ok "la caja registró 25.000 una sola vez" || falla "la caja registró de más"

# ───── 4. Anular el mismo pago desde dos conexiones: una anula y la otra recibe «ya anulado» ─────
PAGO="$(q "select id from pascaldent.payments where idempotency_key = 'conc-doble-0001'")"
for k in 1 2; do
  cat > "$T/v$k.sql" <<SQL
$(como "$(u 9)")
select 'ok' from pascaldent.void_payment('$PAGO', 'Anulación simultánea de prueba');
SQL
  psql -q -At -d "$DB" -f "$T/v$k.sql" > "$T/v$k.out" 2>&1 &
done
wait
anul=$(cat "$T"/v1.out "$T"/v2.out | grep -c "^ok$" || true); rech=$(cat "$T"/v1.out "$T"/v2.out | grep -c "ya está anulado" || true)
[ "$anul" = "1" ] && [ "$rech" = "1" ] && ok "anulación simultánea: una se aplicó y la otra se rechazó" || falla "anulación simultánea: ok=$anul rechazos=$rech ($(cat "$T"/v?.out))"
[ "$(q "select count(*) from pascaldent.cash_movements where payment_id = '$PAGO' and origen = 'anulacion'")" = "1" ] && ok "el contra-movimiento de caja se registró una sola vez" || falla "contra-movimientos duplicados"

# ───── Invariantes finales de dinero ─────
inv=$(q "select count(*) from pascaldent.payments p where p.clinic_id = '$X' and (p.total <> (select coalesce(sum(monto),0) from pascaldent.payment_lines where payment_id = p.id) or p.total <> p.asignado + p.a_favor)")
[ "$inv" = "0" ] && ok "invariante: total = medios = asignado + a favor en todos los pagos" || falla "invariante de pagos roto"
inv=$(q "select count(*) from pascaldent.treatment_plan_items i where i.clinic_id = '$X' and i.total < (select coalesce(sum(monto),0) from pascaldent.payment_allocations where item_id = i.id and estado = 'activa')")
[ "$inv" = "0" ] && ok "invariante: ningún ítem cobrado de más" || falla "ítem cobrado de más"

if [ "$fallos" -gt 0 ]; then echo "CONCURRENCIA: $fallos fallos"; exit 1; fi
echo "CONCURRENCIA: TODO OK"
