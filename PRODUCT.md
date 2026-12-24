# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- Recepción y caja de consultorios odontológicos en Colombia: agendan, reciben pacientes, cobran abonos y emiten recibos.
- Odontólogos: consultan y llenan la historia clínica, el odontograma, las evoluciones y los consentimientos junto al sillón.
- Dueños de clínica: configuran precios, usuarios, sucursales y reportes.
- Super administrador de la plataforma (el dueño de PascalDent): gestiona clínicas, planes y usuarios (crea las cuentas y entrega usuario y contraseña) y activa o apaga funciones.
- Uso repartido por igual entre computador y celular/tablet. Muchos usuarios son mayores o tienen poca experiencia digital.

## Product Purpose
SaaS de gestión de consultorios odontológicos vendido por suscripción (más de 100 clínicas al inicio). Éxito: que una recepción no técnica agende, atienda y cobre sin capacitación y que la clínica cumpla la normativa colombiana.

## Positioning
- Interfaz que se simplifica: el super administrador y la clínica apagan módulos por plan, clínica, rol o usuario (modos Simple, Estándar y Completo).
- Cobros flexibles: recibo por cada abono, pagos parciales y mixtos, saldo a favor y cuotas, justo donde Dentalink falla según sus usuarios.

## Operating Context
Consultorios pequeños y medianos; recepción con atención simultánea al teléfono y a pacientes; odontólogo con guantes junto al sillón; pagos por Wompi y QR o transferencia directa; WhatsApp como canal principal con el paciente.

## Capabilities and Constraints
- MVP: ver docs/PLAN.md §5. Next.js PWA + Supabase; multi-clínica con RLS.
- Acceso solo con usuario y contraseña, sin segundo factor (decisión del dueño, para usuarios con poca experiencia digital). La seguridad se apoya en contraseñas robustas generadas por el super administrador, sesiones revocables, desactivación de cuentas y auditoría.
- Colombia: COP, RIPS, CUPS, CIE-10/11, Ley 1581, Res. 1995/1999 (la historia clínica no se borra y es auditable).
- Sin decidir: precios de los planes en COP y proveedor de facturación DIAN (fase 2).

## Brand Commitments
- Nombre: PascalDent, "by PascalIA". Logo: public/brand/logo.svg («Pascal» amarillo, «Dent» azul marino, arco y «by PascalIA»); sobre azul marino va todo blanco y sin «by PascalIA» (public/brand/logo-blanco.svg, `Logo blanco`). Ícono de la aplicación: fondo amarillo, «Pascal» blanco y «Dent» azul (`scripts/marca/iconos.mjs`).
- Colores del logo: amarillo #FDC303, azul marino #023867, blanco.
- Personalidad: cercana y serena; lenguaje sencillo en español de Colombia; el amarillo como acento, no como fondo dominante.

## Evidence on Hand
- 198 pantallazos de Dentalink como referencia funcional (Drive del dueño). No hay clientes, testimonios ni cifras reales: no inventarlos.

## Product Principles
1. Lo simple primero: cada pantalla muestra solo lo que el rol y el modo necesitan.
2. Nunca perder un peso: todo cobro deja recibo y rastro; nada se borra.
3. Tres clics para las tareas diarias (agendar, atender, cobrar).
4. Cumplir sin fricción: la normativa se resuelve por debajo, no como formularios extra.

## Accessibility & Inclusion
WCAG 2.2 AA mínimo; texto base de 16 px o más; objetivos táctiles de 44 px o más; alto contraste (el amarillo nunca como color de texto sobre blanco); modo Simple por defecto en clínicas nuevas.
