# Respaldos y recuperación de PascalDent

## Qué hay hoy
- La base de datos vive en Supabase (plan Pro), junto con CuentaFacil. Supabase documenta un respaldo diario y conserva los últimos 7 días.
- Se comprobó el 23 de diciembre de 2026 que la base archiva sus cambios sin fallos (4.056 archivos, 0 errores).
- **Sin comprobar todavía:** la lista de respaldos en el panel y una restauración real. Hasta hacer la prueba, no se puede prometer un tiempo de recuperación.
- **Los archivos no entran en ese respaldo.** Firmas, PDF firmados, radiografías, fotos y comprobantes tienen su propia copia (ver «Copia de los archivos»).

## Copia de los archivos
- La función `pascaldent-copia-archivos` copia cada noche lo nuevo al almacenamiento `copias-pascaldent` de Railway (EE. UU.). La llama n8n.
- Cada archivo va cifrado con `PD_COPIA_CLAVE`. **Sin esa clave las copias no se abren.** El dueño la guarda fuera de Supabase, en su gestor de contraseñas. No se cambia: si cambia, la copia se detiene y avisa.
- Nunca borra copias, aunque se borre el original. Al terminar con una clínica hay que borrar también sus copias (carpeta con el id de la clínica en cada bucket).
- Cada noche vuelve a abrir 5 copias y las compara con el original registrado. El historial está en `pascaldent.backup_runs` y `pascaldent.file_backups`.
- **Recuperar un archivo:** buscar su `copia_key` en `file_backups` (o en Railway, por el id de la clínica y del paciente), descargarlo desde Railway y abrirlo con `scripts/abrir-copia.html` (doble clic, sin internet) o con `scripts/recuperar-archivo.mjs`.
- **Activa desde el 28 de diciembre de 2026:** la primera copia guardó los 6 archivos que había y el correo de aviso se envió bien.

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
