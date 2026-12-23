# Respaldos y recuperación de PascalDent

## Qué hay hoy
- La base de datos vive en Supabase (plan Pro), junto con CuentaFacil. Supabase documenta un respaldo diario y conserva los últimos 7 días.
- Se comprobó el 23 de diciembre de 2026 que la base archiva sus cambios sin fallos (4.056 archivos, 0 errores).
- **Sin comprobar todavía:** la lista de respaldos en el panel y una restauración real. Hasta hacer la prueba, no se puede prometer un tiempo de recuperación.
- **Los archivos no entran en ese respaldo:** firmas, PDF firmados y soportes de pago están en los buckets `pascaldent-firmas`, `pascaldent-presupuestos` y `pascaldent-cobros`. Falta una copia aparte.

## Cada mes
1. En Supabase, abrir **Database → Backups**.
2. Comprobar que el respaldo más reciente tenga menos de 24 horas.
3. Anotar la fecha y quién revisó.

## Probar la recuperación (antes de abrir a muchas clínicas y luego cada seis meses)
1. En **Database → Backups**, usar **Restore to a new project**. Crea un proyecto aparte, con costo adicional; no toca el real.
2. En la copia, desactivar las tareas programadas (`pg_cron`) para que no envíe ni ejecute nada.
3. Comparar el número de clínicas, pacientes, citas y pagos del esquema `pascaldent` con el real.
4. Anotar cuánto tardó y borrar la copia: contiene datos de salud.

## Si algo sale mal
| Qué pasó | Qué hacer |
|---|---|
| Un usuario anuló o cambió algo por error | No restaurar. Revisar `pascaldent.audit_log` y corregir ese registro. |
| Una publicación dañó la aplicación | En Railway, volver a la publicación anterior. La base no se toca. |
| Se perdieron o dañaron datos | Restaurar en un proyecto **nuevo** y traer solo las tablas de `pascaldent` que hagan falta. |
| Se perdió toda la base | Restaurar el proyecto. |

**Cuidado:** restaurar encima del proyecto real también devuelve CuentaFacil a esa fecha. Es el último recurso y lo decide el dueño.

Si se perdieron o expusieron datos de pacientes, avisar a las clínicas afectadas y al abogado el mismo día.

## Vigilancia
`/api/salud` responde 200 si la aplicación y la base funcionan, y 503 si no. No muestra datos.
