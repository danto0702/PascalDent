# Clínica de ejemplo (solo local)

Levanta PascalDent completo con una clínica **ficticia**, sin tocar la base real. Sirve para probar, mostrar y tomar las imágenes de Ayuda y del recorrido.

1. Postgres local y el programa [PostgREST](https://github.com/PostgREST/postgrest/releases) 12.
2. `POSTGREST=/ruta/postgrest scripts/demo/arrancar.sh` (borra y crea la base local `pascaldent_demo`).
3. `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=demo npx next dev -p 3125`
4. Entrar con `duena`, `doctor`, `recepcion`, `auxiliar`, `administra` (administrador que no atiende) o `plataforma` (super administrador) y cualquier contraseña.
5. Para renovar las imágenes: `node scripts/demo/capturas.mjs` (o solo algunas: `… capturas.mjs agenda recibo`). Necesita Playwright; `PLAYWRIGHT` indica dónde está.

`puerta.mjs` no tiene seguridad: solo escucha en este equipo y nunca debe publicarse. Las guías están en `src/lib/ayuda/guias.ts`; si cambia una pantalla, se corrige el texto y se repite el paso 5.

## Clínica de demostración en la base real

Es la «Clínica Jean Carlos Lobo» (`jc-lobo`), confirmada por el dueño del producto como clínica de ejemplo. `clinica-ejemplo.sql` le suma los datos inventados usando los usuarios `demo.duena`, `demo.doctor` y `demo.recepcion`, que se crean desde la consola. Corre una sola vez y no cambia lo que ya haya. Nunca se registran ahí personas reales.
