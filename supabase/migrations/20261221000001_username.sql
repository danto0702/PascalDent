begin;

-- Inicio de sesión con usuario: el correo interno es <usuario>@usuarios.pascaldent.lat.
-- profiles.username guarda el usuario (nulo para cuentas antiguas con correo real).
alter table pascaldent.profiles add column username text;
alter table pascaldent.profiles add constraint profiles_username_format
  check (username is null or username ~ '^[a-z0-9.-]{3,30}$');
alter table pascaldent.profiles add constraint profiles_username_key unique (username);

-- La Edge Function pascaldent-usuarios usa service_role (solo servidor, BYPASSRLS) para crear usuarios.
grant usage on schema pascaldent to service_role;
grant select, insert, update, delete on pascaldent.profiles to service_role;
grant select on pascaldent.clinics, pascaldent.roles to service_role;
grant select, insert on pascaldent.audit_log to service_role;
grant usage, select on all sequences in schema pascaldent to service_role;

commit;
