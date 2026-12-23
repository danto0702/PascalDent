# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Esquema `pascaldent` (proyecto compartido)

Este proyecto Supabase lo comparten otros productos. Todas las tablas, funciones, triggers y políticas de PascalDent viven en el esquema `pascaldent`; las migraciones no crean ni modifican nada en `public` ni en otros esquemas (solo referencian `auth.users` y `auth.uid()`).

**Paso obligatorio tras aplicar las migraciones:** en el panel de Supabase, Project Settings > API > "Exposed schemas", agregar `pascaldent` (junto a los que ya haya, sin quitarlos). Sin esto PostgREST responde 406/PGRST106 a todas las consultas y `.rpc`. Los clientes de `src/lib/supabase/` ya usan `db: { schema: "pascaldent" }`.

Permisos: `anon` solo tiene `usage` sobre el esquema (no lee tablas); `authenticated` tiene select/insert/update/delete sobre las tablas, siempre filtrado por Row Level Security, y `execute` sobre `feature_enabled`, `current_clinic_id`, `is_platform_admin` e `is_clinic_admin`.

Pruebas SQL (Postgres local, incluye la comprobación de que no se crea ningún objeto fuera de `pascaldent`): `su postgres -c "$PWD/supabase/tests/run.sh"`.

Usuarios (migración 20261221000001): `pascaldent.profiles.username` (único, minúsculas/números/punto/guion, 3 a 30). El correo interno de una cuenta es `<usuario>@usuarios.pascaldent.pascalia.lat`; el login acepta «usuario o correo». No hay segundo factor: el acceso es usuario y contraseña y las cuentas las crea el super administrador.

Edge Function `supabase/functions/pascaldent-usuarios/index.ts` (crear, restablecer contraseña, desactivar). Verifica el JWT y `is_platform_admin`; usa `SUPABASE_SERVICE_ROLE_KEY` (la inyecta la plataforma, nunca va en el repositorio). La migración le da a `service_role` los permisos mínimos sobre `pascaldent`. Despliegue: `supabase functions deploy pascaldent-usuarios --project-ref <ref>`.

Pacientes (migración 20261221000002): `pascaldent.patients` (RLS forzada, solo la propia clínica y solo con la feature `pacientes`; sin permiso ni política DELETE: se inactiva), auditoría de altas y cambios en `audit_log`, `pascaldent.patient_field_config` (campos visibles y obligatorios por clínica, sembrada al crear cada clínica) y `pascaldent.search_patients()` (búsqueda tolerante con paginación por cursor). Usa las extensiones `pg_trgm` y `unaccent` en el esquema `extensions` (Supabase ya lo trae; la migración las crea si faltan). La importación desde Excel inserta con `ON CONFLICT DO NOTHING` y no necesita UPDATE.

Agenda (migración 20261221000003): `professionals`, `clinic_agenda_settings` (zona, duración, intervalo 5/10/15/20/30, política de sobrecupo preguntar/permitir/bloquear, plantilla de WhatsApp), `work_hours` (varios tramos por día; por profesional opcional; se guarda con `save_work_hours`), `schedule_blocks`, `visit_reasons`, `appointments` (la base valida choques y sobrecupo con `appointment_conflicts`, error P0001 con pista `conflicto` o `bloqueado`), `appointment_status_log`, `holidays_co` (festivos 2026 y 2027). RLS por clínica y feature `agenda`; configuración solo owner/admin; sin DELETE. La sede y el sillón principales los crea `ensure_default_branch()` al abrir la agenda.

Historia clínica y odontograma (migración 20261221000004): `clinical_records` (una por paciente), `anamnesis_versions` (cada edición es una versión nueva), `odontogram_entries` (solo inserción; «anular» agrega una entrada que anula, con motivo) y `clinical_addenda` (notas aclaratorias ligadas a cualquier registro). Trigger que bloquea UPDATE, DELETE y TRUNCATE incluso al dueño de la tabla (Res. 1995 de 1999). Leen owner, admin, profesional y asistente; escriben owner, admin y profesional; recepción y caja no leen la historia (solo ven `patients.alertas_medicas`, que actualiza cada versión de anamnesis). Exige `historia_clinica` (y `odontograma` para el odontograma). Auditoría: `log_record_access(patient_id)` (la app la llama al abrir o imprimir la historia) y un registro en `audit_log` por cada escritura (solo identificadores, sin copiar el contenido clínico). `odontogram_state(patient, fecha, inicial)` devuelve el estado por diente y superficie a una fecha. Catálogo global `odontogram_conditions` con las 18 condiciones estándar.

Catálogo CUPS por versiones: `cups_versions` (resolución, vigencia, estado borrador/vigente/reemplazada), `cups_version_items` (borrador) y `cups_catalog` (códigos; nunca se borran, los que desaparecen quedan `activo = false` con `vigencia_hasta`). Solo el super administrador escribe; se publica con `publish_cups_version()` (transaccional) tras revisar `cups_version_diff()`. Las entradas del odontograma guardan `cups_codigo` y `cups_version_id` (lo fija la base): opcional en «plan», obligatorio en «realizado» cuando el catálogo tiene datos, y solo códigos activos de la versión vigente. Se entrega vacío; el archivo de referencia está en `supabase/data/cups_2026_res2706.csv` y se carga desde /admin/cups (CSV, XLSX o PDF; el PDF se lee en el servidor con pdfjs-dist).
