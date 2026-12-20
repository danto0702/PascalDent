begin;

-- F0-1: esquema base multi-clínica y feature flags de PascalDent.
-- Toda tabla con datos de clínica lleva clinic_id. RLS se activa en 20261220000002.

-- Todo vive en el esquema pascaldent (proyecto Supabase compartido): nada se crea ni se toca en public.
create schema if not exists pascaldent;
grant usage on schema pascaldent to anon, authenticated;

-- ───────── Catálogos globales (sin clinic_id: los administra el super administrador) ─────────

create table pascaldent.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  -- Precios pendientes de definir por el dueño (COP). Nulos hasta entonces.
  base_price_cop numeric(14,2) check (base_price_cop is null or base_price_cop >= 0),
  included_professionals int not null default 1 check (included_professionals >= 1),
  extra_professional_price_cop numeric(14,2) check (extra_professional_price_cop is null or extra_professional_price_cop >= 0),
  created_at timestamptz not null default now()
);

create table pascaldent.features (
  code text primary key check (code ~ '^[a-z][a-z0-9_]*$'),
  module text not null,
  name text not null,
  description text,
  depends_on text[] not null default '{}'
);

create table pascaldent.plan_features (
  plan_id uuid not null references pascaldent.plans(id) on delete cascade,
  feature_code text not null references pascaldent.features(code) on delete cascade,
  primary key (plan_id, feature_code)
);

create table pascaldent.ui_modes (
  code text primary key,
  name text not null,
  description text
);

create table pascaldent.ui_mode_features (
  mode_code text not null references pascaldent.ui_modes(code) on delete cascade,
  feature_code text not null references pascaldent.features(code) on delete cascade,
  primary key (mode_code, feature_code)
);

-- ───────── Clínicas ─────────

create table pascaldent.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
  plan_id uuid not null references pascaldent.plans(id),
  ui_mode_code text not null default 'completo' references pascaldent.ui_modes(code),
  status text not null default 'activa' check (status in ('activa', 'suspendida', 'cancelada')),
  created_at timestamptz not null default now()
);
create index clinics_plan_idx on pascaldent.clinics (plan_id);

create table pascaldent.branches (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id) on delete cascade,
  name text not null,
  address text,
  phone text,
  created_at timestamptz not null default now(),
  unique (id, clinic_id)
);
create index branches_clinic_idx on pascaldent.branches (clinic_id, name);

create table pascaldent.chairs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id) on delete cascade,
  branch_id uuid not null,
  name text not null,
  created_at timestamptz not null default now(),
  -- La sede debe pertenecer a la misma clínica.
  foreign key (branch_id, clinic_id) references pascaldent.branches(id, clinic_id) on delete cascade
);
create index chairs_clinic_idx on pascaldent.chairs (clinic_id, branch_id);

create table pascaldent.clinic_features (
  clinic_id uuid not null references pascaldent.clinics(id) on delete cascade,
  feature_code text not null references pascaldent.features(code) on delete cascade,
  enabled boolean not null,
  primary key (clinic_id, feature_code)
);

-- ───────── Roles, perfiles y flags por rol/usuario ─────────

-- clinic_id nulo = rol de sistema (visible para todas las clínicas).
create table pascaldent.roles (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references pascaldent.clinics(id) on delete cascade,
  code text not null check (code ~ '^[a-z][a-z0-9_]*$'),
  name text not null,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  check (is_system = (clinic_id is null))
);
create unique index roles_code_uidx on pascaldent.roles (coalesce(clinic_id, '00000000-0000-0000-0000-000000000000'::uuid), code);
create index roles_clinic_idx on pascaldent.roles (clinic_id);

-- clinic_id nulo = valores por defecto de un rol de sistema.
create table pascaldent.role_features (
  role_id uuid not null references pascaldent.roles(id) on delete cascade,
  clinic_id uuid references pascaldent.clinics(id) on delete cascade,
  feature_code text not null references pascaldent.features(code) on delete cascade,
  enabled boolean not null,
  primary key (role_id, feature_code)
);
create index role_features_clinic_idx on pascaldent.role_features (clinic_id);

create table pascaldent.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  clinic_id uuid references pascaldent.clinics(id) on delete cascade,
  role_id uuid references pascaldent.roles(id),
  is_platform_admin boolean not null default false,
  full_name text,
  created_at timestamptz not null default now(),
  -- Un usuario de clínica necesita clínica y rol; el super administrador no pertenece a una clínica.
  check (is_platform_admin or (clinic_id is not null and role_id is not null))
);
create index profiles_clinic_idx on pascaldent.profiles (clinic_id, role_id);

create table pascaldent.user_features (
  user_id uuid not null references auth.users(id) on delete cascade,
  clinic_id uuid not null references pascaldent.clinics(id) on delete cascade,
  feature_code text not null references pascaldent.features(code) on delete cascade,
  enabled boolean not null,
  primary key (user_id, feature_code)
);
create index user_features_clinic_idx on pascaldent.user_features (clinic_id, user_id);

-- ───────── Auditoría (solo se agrega; nunca se modifica ni se borra) ─────────

create table pascaldent.audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid references pascaldent.clinics(id),
  user_id uuid,
  action text not null,
  table_name text,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_clinic_idx on pascaldent.audit_log (clinic_id, created_at desc);

create function pascaldent.audit_log_immutable() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  raise exception 'audit_log es de solo inserción (% bloqueado)', tg_op using errcode = '42501';
end $$;

create trigger audit_log_no_update_delete before update or delete on pascaldent.audit_log
  for each row execute function pascaldent.audit_log_immutable();
create trigger audit_log_no_truncate before truncate on pascaldent.audit_log
  for each statement execute function pascaldent.audit_log_immutable();

commit;
