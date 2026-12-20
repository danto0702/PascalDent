# PascalDent

SaaS de gestión para consultorios odontológicos (Colombia). Next.js (App Router) + TypeScript estricto + Tailwind + Supabase, como PWA (es-CO). Ver el plan en [`docs/PLAN.md`](docs/PLAN.md).

## Requisitos
- Node.js 22+ y npm
- Para las pruebas SQL: PostgreSQL 15+ con `psql` (o la Supabase CLI con Docker para el stack completo)

## Cómo correr
```bash
npm install
cp .env.example .env.local   # completa la URL y la clave pública de Supabase
npm run dev                  # http://localhost:3000
```

| Comando | Qué hace |
|---|---|
| `npm run build` | Compila para producción |
| `npm run lint` | ESLint |
| `npm test` | Vitest (cascada de feature flags, bloqueo de rutas) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test:sql` | Aplica las migraciones en un Postgres local y corre las pruebas SQL (RLS y cascada) |

## Base de datos (Supabase)
Migraciones en `supabase/migrations/` (orden numérico):
1. `…000001_schema_base.sql` — clinics, branches, chairs, plans, features, plan_features, clinic_features, roles, role_features, profiles, user_features, ui_modes, ui_mode_features y `audit_log` (solo inserción).
2. `…000002_rls_y_funciones.sql` — `current_clinic_id()`, `is_platform_admin()`, `feature_enabled(clinic, user, code)` y RLS (activada y forzada) en todas las tablas.
3. `…000003_seed_catalogo.sql` — catálogo de features del MVP, planes `basico`/`pro`/`premium`, modos `simple`/`estandar`/`completo` y roles de sistema.

Con la Supabase CLI y Docker: `npx supabase start` y `npx supabase db reset`. Sin Docker: `npm run test:sql` (usa `psql` con un usuario que pueda crear bases; ver `supabase/tests/run.sh`). `supabase/tests/00_shim_supabase.sql` solo imita roles y `auth.uid()` en Postgres plano.

### Cascada de feature flags
Plan (techo) → clínica (o modo de interfaz si no hay fila) → rol → usuario. Gana el nivel más específico con valor explícito, nunca más allá del plan, y todas las `depends_on` deben estar habilitadas. Se implementa igual en tres sitios: SQL (`feature_enabled`), `src/lib/features.ts` (UI) y `requireFeature(code)` en `src/lib/features.server.ts` (rutas, llama a la función SQL). Un test comprueba que el catálogo de TypeScript coincide con el seed.

Los roles de sistema solo siembran restricciones (`enabled = false`), para que apagar un módulo a nivel de clínica siga funcionando.

## PWA
`src/app/manifest.ts` (nombre PascalDent, `es-CO`), `public/sw.js` (página `/offline` cuando no hay red; no cachea datos) y registro en `src/components/register-sw.tsx` (solo en producción). Los íconos son provisionales hasta definir la identidad visual.

## Seguridad
Sin secretos en el repositorio: `.env*` está ignorado salvo `.env.example`. Toda tabla de clínica lleva `clinic_id` y RLS.
