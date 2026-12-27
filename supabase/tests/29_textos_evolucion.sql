-- Textos listos de la evolución: privados de cada profesional, solo de su clínica, con tope y sin escribir en solo consulta.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check(n text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALLA: %', n; end if; raise notice 'OK: %', n; end $$;
create function pg_temp.falla(q text) returns text language plpgsql as $$
declare s text; h text; begin execute q; return 'pasó'; exception when others then get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint; return coalesce(nullif(h, ''), s); end $$;
create function pg_temp.soy(u int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', '29000000-0000-4000-8000-00000000000' || u)::text, true) $$;

insert into auth.users (id, email) select ('29000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@textos' from generate_series(1, 4) n;
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select v.i::uuid, v.s, v.s, p.id, 'completo' from pascaldent.plans p,
  (values ('29a00000-0000-4000-8000-00000000000a', 'textos-a'), ('29b00000-0000-4000-8000-00000000000b', 'textos-b')) v(i, s) where p.code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id)
select ('29000000-0000-4000-8000-00000000000' || v.u)::uuid, v.c::uuid, r.id from (values (1, '29a00000-0000-4000-8000-00000000000a', 'owner'), (2, '29a00000-0000-4000-8000-00000000000a', 'profesional'),
  (3, '29a00000-0000-4000-8000-00000000000a', 'recepcion'), (4, '29b00000-0000-4000-8000-00000000000b', 'owner')) v(u, c, r) join pascaldent.roles r on r.code = v.r and r.clinic_id is null;

set local role authenticated;
select pg_temp.soy(1);
insert into pascaldent.evolution_snippets (titulo, formato, subjetivo) values ('Mi resina', 'soap', 'Diente ___');
select pg_temp.check('el dueño ve el suyo', (select count(*) = 1 from pascaldent.evolution_snippets));
select pg_temp.check('no repite nombre', pg_temp.falla($q$insert into pascaldent.evolution_snippets (titulo, formato, subjetivo) values (' mi RESINA ', 'soap', 'x')$q$) = '23505');
select pg_temp.check('no guarda uno vacío', pg_temp.falla($q$insert into pascaldent.evolution_snippets (titulo, formato) values ('Vacío', 'soap')$q$) = '23514');
select pg_temp.check('no se edita', pg_temp.falla($q$update pascaldent.evolution_snippets set titulo = 'Otro'$q$) = '42501');
select pg_temp.soy(2);
select pg_temp.check('un colega no lo ve', (select count(*) = 0 from pascaldent.evolution_snippets));
delete from pascaldent.evolution_snippets;
select pg_temp.check('no crea a nombre de otro', pg_temp.falla($q$insert into pascaldent.evolution_snippets (titulo, formato, subjetivo, user_id) values ('Ajeno', 'soap', 'x', '29000000-0000-4000-8000-000000000001')$q$) = '42501');
insert into pascaldent.evolution_snippets (titulo, formato, nota_libre) select 'Texto ' || n, 'libre', 'x' from generate_series(1, 40) n;
select pg_temp.check('tope de 40', pg_temp.falla($q$insert into pascaldent.evolution_snippets (titulo, formato, nota_libre) values ('Texto 41', 'libre', 'x')$q$) = 'tope_textos');
select pg_temp.soy(3);
select pg_temp.check('recepción no crea', pg_temp.falla($q$insert into pascaldent.evolution_snippets (titulo, formato, subjetivo) values ('Recepción', 'soap', 'x')$q$) = '42501');
select pg_temp.soy(4);
select pg_temp.check('otra clínica no ve ni crea en la ajena', (select count(*) = 0 from pascaldent.evolution_snippets)
  and pg_temp.falla($q$insert into pascaldent.evolution_snippets (titulo, formato, subjetivo, clinic_id) values ('Cruce', 'soap', 'x', '29a00000-0000-4000-8000-00000000000a')$q$) = '42501');
select pg_temp.soy(1);
select pg_temp.check('el colega no pudo borrarlo', (select count(*) = 1 from pascaldent.evolution_snippets));
delete from pascaldent.evolution_snippets;
select pg_temp.check('quien lo creó sí', (select count(*) = 0 from pascaldent.evolution_snippets));
reset role;
select pg_temp.check('sin sesión no hay acceso', not has_table_privilege('anon', 'pascaldent.evolution_snippets', 'select'));
rollback;
