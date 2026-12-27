-- my_context() responde exactamente lo mismo que las consultas que reemplaza, para cada persona, y no deja ver nada ajeno.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check(n text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALLA: %', n; end if; raise notice 'OK: %', n; end $$;
create function pg_temp.soy(u int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', '30000000-0000-4000-8000-00000000000' || u)::text, true) $$;

insert into auth.users (id, email) select ('30000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@contexto' from generate_series(1, 9) n;
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code, status) select v.i::uuid, v.s, v.s, p.id, v.m, v.e from pascaldent.plans p,
  (values ('30a00000-0000-4000-8000-00000000000a', 'ctx-a', 'completo', 'activa'), ('30b00000-0000-4000-8000-00000000000b', 'ctx-b', 'simple', 'activa'), ('30c00000-0000-4000-8000-00000000000c', 'ctx-c', 'completo', 'suspendida')) v(i, s, m, e) where p.code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select ('30000000-0000-4000-8000-00000000000' || v.u)::uuid, v.c::uuid, r.id, 'Persona ' || v.u from (values (1, '30a00000-0000-4000-8000-00000000000a', 'owner'), (2, '30a00000-0000-4000-8000-00000000000a', 'admin'),
  (3, '30a00000-0000-4000-8000-00000000000a', 'profesional'), (4, '30a00000-0000-4000-8000-00000000000a', 'recepcion'), (5, '30a00000-0000-4000-8000-00000000000a', 'auxiliar'),
  (6, '30b00000-0000-4000-8000-00000000000b', 'owner'), (7, '30c00000-0000-4000-8000-00000000000c', 'owner')) v(u, c, r) join pascaldent.roles r on r.code = v.r and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name) values ('30000000-0000-4000-8000-000000000008', true, 'Plataforma');
insert into pascaldent.user_features (user_id, clinic_id, feature_code, enabled) values ('30000000-0000-4000-8000-000000000004', '30a00000-0000-4000-8000-00000000000a', 'caja', false);

set local role authenticated;
do $$
declare u int; c jsonb; uid uuid;
begin
  for u in 1..8 loop
    perform pg_temp.soy(u); uid := auth.uid(); c := pascaldent.my_context();
    perform pg_temp.check('persona ' || u || ': perfil y rol', (select c->>'user_id' = p.user_id::text and (c->>'clinic_id') is not distinct from p.clinic_id::text and (c->>'role_code') is not distinct from r.code
      and (c->>'is_platform_admin')::boolean = p.is_platform_admin and c->>'full_name' = p.full_name from pascaldent.profiles p left join pascaldent.roles r on r.id = p.role_id where p.user_id = uid));
    perform pg_temp.check('persona ' || u || ': cada función coincide', not exists (select 1 from pascaldent.features f
      where coalesce((c->'funciones'->>f.code)::boolean, false) <> coalesce(pascaldent.feature_enabled((c->>'clinic_id')::uuid, uid, f.code), false)));
    perform pg_temp.check('persona ' || u || ': permisos', (c->>'admin_clinica')::boolean = pascaldent.is_clinic_admin() and (c->>'atiende')::boolean = pascaldent.atiende_pacientes()
      and (c->>'firma_recepcion')::boolean = pascaldent.can_reception_sign() and (c->>'llena_rips')::boolean = pascaldent.can_fill_patient_rips() and (c->>'solo_consulta')::boolean = pascaldent.solo_consulta());
    perform pg_temp.check('persona ' || u || ': suscripción', nullif(c->'suscripcion', 'null'::jsonb) is not distinct from pascaldent.my_subscription());
    perform pg_temp.check('persona ' || u || ': clínica', (select nullif(c->'clinica', 'null'::jsonb) is not distinct from (select jsonb_build_object('name', x.name, 'ui_mode_code', x.ui_mode_code) from pascaldent.clinics x where x.id = (c->>'clinic_id')::uuid)));
  end loop;
end $$;
select pg_temp.soy(4);
select pg_temp.check('lo apagado a una persona sale apagado', (pascaldent.my_context()->'funciones'->>'caja')::boolean is false);
select pg_temp.check('recepción no recibe la suscripción', nullif(pascaldent.my_context()->'suscripcion', 'null'::jsonb) is null);
select pg_temp.soy(7);
select pg_temp.check('clínica suspendida: sin clínica y todo apagado', pascaldent.my_context()->'clinica' = 'null'::jsonb and not exists (select 1 from jsonb_each_text(pascaldent.my_context()->'funciones') where value = 'true'));
select pg_temp.soy(9);
select pg_temp.check('cuenta sin perfil: nada', pascaldent.my_context() is null);
reset role;
select pg_temp.check('sin sesión no se puede llamar', not has_function_privilege('anon', 'pascaldent.my_context()', 'execute'));
rollback;
