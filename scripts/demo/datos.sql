-- Clínica FICTICIA para demostraciones y para las imágenes de los tutoriales. Personas, documentos, teléfonos y precios inventados.
-- Crea la clínica y sus usuarios; los datos los pone clinica-ejemplo.sql.
-- Se corre sobre una base local ya migrada (ver scripts/demo/LEEME.md). Las fechas son relativas al día en que se corre.
\set ON_ERROR_STOP 1
begin;
\set c '''de0c0000-0000-4000-8000-00000000000c'''
insert into auth.users (id, email) values
  ('de000000-0000-4000-8000-000000000001', 'duena@demo.local'), ('de000000-0000-4000-8000-000000000002', 'doctor@demo.local'), ('de000000-0000-4000-8000-000000000003', 'recepcion@demo.local'),
  ('de000000-0000-4000-8000-000000000004', 'auxiliar@demo.local'), ('de000000-0000-4000-8000-000000000005', 'administra@demo.local'), ('de000000-0000-4000-8000-000000000009', 'plataforma@demo.local');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select :c, 'Clínica de ejemplo', 'clinica-de-ejemplo', id, 'completo' from pascaldent.plans where code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name, username)
select u::uuid, :c, r.id, n, x from (values ('de000000-0000-4000-8000-000000000001', 'owner', 'Marcela Duarte', 'duena'), ('de000000-0000-4000-8000-000000000002', 'profesional', 'Dr. Andrés Rueda', 'doctor'),
  ('de000000-0000-4000-8000-000000000003', 'recepcion', 'Paola Niño', 'recepcion'),
  ('de000000-0000-4000-8000-000000000004', 'auxiliar', 'Yurani Mora', 'auxiliar'), ('de000000-0000-4000-8000-000000000005', 'admin', 'Ramiro Peña', 'administra')) v(u, rol, n, x) join pascaldent.roles r on r.code = rol and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name, username) values ('de000000-0000-4000-8000-000000000009', true, 'Plataforma', 'plataforma');
commit;
