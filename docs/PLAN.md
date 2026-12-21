# PascalDent — Plan de desarrollo

Software de gestión para consultorios odontológicos, vendido como suscripción (SaaS) en Colombia.
Referencia funcional: Dentalink (198 pantallazos revisados). Diferenciadores: **interfaz configurable por el super administrador** y **cobros flexibles**.

## 1. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Modelo | SaaS multi-clínica; meta inicial más de 100 clínicas |
| Super administrador | El dueño de la plataforma (consola propia) |
| Plataformas | PWA primero; Android/iOS después con Capacitor (mismo código) |
| País | Colombia: COP, RIPS, CUPS, CIE-10/11, Ley 1581, Res. 1995/1999 |
| Pagos | Wompi + QR/transferencia directa a la cuenta de cada clínica (configurable) |
| WhatsApp MVP | Enlaces wa.me con plantillas (API de Meta en fase 2) |
| Suscripción | Planes Básico/Pro/Premium: precio base con 1 profesional + cobro por profesional adicional |
| Migración | No se migra desde Dentalink; solo importación de pacientes desde Excel |
| Sin conexión | MVP en línea; la PWA guarda en caché agenda y fichas para consulta (solo lectura) |

## 2. Arquitectura

- **Frontend:** Next.js (App Router) + TypeScript + Tailwind, PWA (service worker, manifest). Capacitor en fase 2.
- **Backend:** Supabase: Postgres, Auth (usuario y contraseña; las cuentas las crea el super administrador mediante una Edge Function), Storage para radiografías, consentimientos y PDF, Edge Functions para webhooks de Wompi, PDF y tareas.
- **Multi-clínica:** tabla `clinics`; todas las tablas llevan `clinic_id`; **Row Level Security** obligatoria en cada tabla, basada en la clínica del usuario (claim del JWT).
- **Escalabilidad:** índices compuestos `(clinic_id, …)`, paginación por cursor, particionado por fecha en `audit_log` y `payments` cuando crezcan, réplicas de lectura para reportes.
- **Despliegue:** Vercel o Railway (frontend), Supabase (datos). Entornos dev / staging / prod.

### Interruptores de funciones (feature flags) — núcleo del producto
Se evalúan en cascada; gana el nivel más específico, siempre dentro de lo que permite el plan:
1. **Plan** (lo que la clínica compró) → 2. **Clínica** (lo que el super administrador o el dueño activan) → 3. **Perfil/rol** → 4. **Usuario**.
- Catálogo `features` (código, módulo, descripción, dependencias; p. ej. RIPS requiere listas de precios con CUPS).
- **Modos de interfaz** predefinidos (Simple / Estándar / Completo) = conjuntos de flags.
- Se aplican en **tres capas:** menú/UI (ocultar), rutas (bloquear) y base de datos (RLS/funciones validan el flag). Nunca solo en la UI.

## 3. Modelo de datos (resumen)

`clinics, branches, chairs, plans, plan_features, clinic_features, roles, role_permissions, users, user_features, audit_log`
`patients, patient_fields_config, medical_history, odontogram_states, clinical_notes, prescriptions, consent_templates, consents (firma + hash), attachments`
`specialties, visit_reasons, services, price_lists, price_items (CUPS), agreements (convenios)`
`appointments, appointment_statuses, schedules, blocks`
`treatment_plans, plan_items, quotes`
`cash_registers, cash_sessions, payments, payment_allocations, receipts (consecutivo por clínica), credit_balances, installment_plans, adjustments, voids`
`rips_batches, subscriptions, subscription_invoices`

**Cobros flexibles:** un `payment` (con N medios de pago) se reparte entre N `plan_items` mediante `payment_allocations`; el excedente va a `credit_balances`. Cada abono genera un `receipt` con consecutivo propio, PDF y envío por WhatsApp o correo. Nunca se borra nada: anulaciones con motivo, usuario y fecha.

## 4. Seguridad

- RLS en el 100 % de las tablas, con pruebas automáticas de aislamiento entre clínicas.
- Acceso solo con usuario y contraseña (sin 2FA, por decisión del dueño): las cuentas las crea el super administrador desde /admin/usuarios (Edge Function `pascaldent-usuarios`); contraseñas robustas (generador de 12 caracteres), sesiones revocables, desactivación de cuentas y auditoría de cada alta, restablecimiento y baja.
- Auditoría inmutable de accesos y cambios en la historia clínica (la Res. 1995 exige trazabilidad; la historia no se borra).
- Cifrado en tránsito y en reposo; URLs firmadas y de corta duración para archivos.
- Webhooks de Wompi verificados con firma; idempotencia en pagos.
- Copias de seguridad diarias con restauración a un punto en el tiempo (PITR); política de tratamiento de datos y consentimiento de la Ley 1581.
- Revisión OWASP ASVS nivel 2 antes del lanzamiento.

## 5. MVP (lista aprobada)

| Código | Función |
|---|---|
| 1.1–1.6, 1.8 | Super administrador, modos de interfaz, perfiles y permisos, sesiones, usuarios y auditoría, sucursales y sillones, marca de la clínica |
| 2.1, 2.2, 2.4, 2.8 | Agenda de día/semana por profesional y sillón, estados, motivos, recordatorios (correo + wa.me) |
| 3.1, 3.3, 3.4, 3.6–3.8 | Ficha configurable, historia clínica, odontograma, evoluciones y recetas, CIE-10, consentimientos con firma en pantalla |
| 4.1–4.4, 4.6 | Precios CUPS, servicios, presupuestos y planes, firma de aceptación, convenios |
| 5.1, 5.3, 5.5 + **cobros flexibles** | Caja, recibo por cada abono, pagos parciales y mixtos, saldo a favor, cuotas, anulaciones, reportes de recaudo |
| Wompi + QR | Enlaces de pago y conciliación |
| 6.1, 6.5 | RIPS; cumplimiento de la Ley 1581 y la Res. 1995 |
| 9.1, 9.2 | Panel principal; PWA |
| Plataforma | Suscripciones de las clínicas, alta de clínica nueva con asistente de configuración, importación desde Excel |

**Fase 2:** facturación DIAN, API de WhatsApp, agenda online/express, periodontograma, ortodoncia, imágenes, liquidaciones, gastos, inventario, laboratorios, esterilización, registros ambientales, CRM/NPS, IA (dictado, radiografías, auditoría), portal del paciente, apps en las tiendas, modo sin conexión completo.

## 6. Fases y entregables

| Fase | Contenido | Criterio de aceptación |
|---|---|---|
| F0 Fundaciones | Repo, CI, Supabase, auth (usuario y contraseña), multi-clínica+RLS, feature flags, consola del super administrador, sistema de diseño (/impeccable) | Pruebas de aislamiento entre clínicas pasan; apagar un módulo lo oculta en la UI y lo bloquea en la API |
| F1 Agenda y pacientes | Agenda, ficha configurable, importación Excel | Recepción agenda una cita en menos de 3 clics; prueba E2E |
| F2 Clínica | Historia, odontograma, evoluciones, recetas, consentimientos | PDF firmado con hash; auditoría completa |
| F3 Tratamientos y cobros | Precios, presupuestos, convenios, caja, cobros flexibles, Wompi, QR | Abono parcial → recibo PDF → saldo correcto; webhook idempotente |
| F4 Cumplimiento y lanzamiento | RIPS, reportes, panel, suscripciones, revisión de seguridad, piloto con 3–5 clínicas | RIPS validado; ASVS L2; piloto sin errores críticos |

## 7. Forma de trabajo (/orquestar)

- **Opus 5.5:** planea, reparte y revisa cada paso contra su criterio.
- **Sonnet 5.5 (escritor):** escribe el código por tareas pequeñas y autosuficientes.
- **Haiku 5.5 (Explore):** lee el repositorio, documentos y pantallazos.
- Cada tarea: rama `claude/…`, pruebas, verificación E2E como usuario, commit.

## 8. Pendientes del dueño

- Plazo objetivo del MVP y clínicas piloto.
- Logo y colores (o definir la identidad con /impeccable en F0).
- Precios de los planes en COP y módulos por plan.
- Pantallazos faltantes de Dentalink (ficha/odontograma, presupuestos, liquidaciones, consentimientos); si no llegan, se diseñan desde cero.
- Cuenta de Wompi de prueba (sandbox) para la F3.
