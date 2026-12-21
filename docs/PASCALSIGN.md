# Firmas con PascalSign en PascalDent

PascalSign es el producto de firma de PascalIA (app `pascalia.lat/PascalSign` + Edge Function `pascalpdf-firma` del proyecto Supabase de CuentaFacil).

## Firma en la clínica (activa, sin configuración)
El paciente firma en el recuadro de PascalSign (Dibujar / Escribir; misma tinta azul, recorte y PNG). El servidor (`src/lib/pascalsign/pdf.ts`)
usa el método de PascalSign: PDF original del consentimiento, firma incrustada en su casilla con la línea «Firmado electrónicamente por…»,
y «Hoja de evidencia de firma electrónica» (huella SHA-256 del original, firmantes, método, identificador de cada firma; el mismo formato
que reconoce PascalPDF). El SHA-256 del PDF firmado queda en `patient_consents.pdf_sha256`; el PDF y los PNG van al bucket privado
`pascaldent-firmas`. `/pacientes/[id]/consentimientos/[consId]/pdf` lo entrega comprobando la huella y dejando auditoría de lectura.

## Firma a distancia (apagada hasta configurar)
El profesional elige «En el celular del paciente»: se crea el PDF, se cifra (AES-256-GCM, igual que el navegador de PascalSign), se sube
a `pascalpdf-firma` y se comparte el enlace por WhatsApp (wa.me). El paciente confirma su correo con un código y firma. El profesional toca
«Revisar si ya firmó»: se baja el PDF, se descifra, se verifica su SHA-256 contra el que registró PascalSign y se crea el consentimiento
inmutable (origen `pascalsign_remoto`, correo verificado y fecha de verificación).

Variables de entorno del servidor (nunca en el código; ver `.env.example`):

| Variable | Qué es |
|---|---|
| `PASCALSIGN_API_URL` | `https://dfzoqenxvpqkzkuakmli.supabase.co/functions/v1/pascalpdf-firma` |
| `PASCALSIGN_INTEGRACION_KEY` | Llave de integración de PascalDent (`openssl rand -base64 48`). PascalSign solo guarda su huella SHA-256 en el secreto `PASCALPDF_INTEGRACION_PASCALDENT_HASH`. Reemplaza al antiguo `PASCALSIGN_TOKEN` (sesión de una cuenta personal). |
| `PASCALSIGN_CLAVE_LOCAL` | Cadena aleatoria de 32+ caracteres (`openssl rand -base64 48`). Cifra en la base la clave y el token de cada envío. Si cambia, los envíos pendientes ya no se pueden abrir. |
| `PASCALSIGN_SITIO` | Opcional. Por defecto `https://pascalia.lat`. |

## Cupo propio de PascalDent
PascalDent no usa una cuenta de usuario de PascalSign: «crear» se autentica con la llave de integración (encabezado `x-pascalpdf-integracion`,
solo en esa llamada) y cuenta contra su propio cupo mensual (`pascalpdf_integraciones`, 2000 al mes de partida; ajustable en la base de PascalSign,
con tope opcional por clínica). PascalDent envía `clinic_id` como sub-inquilino, así que PascalSign lleva el consumo por clínica. Si el cupo se
agota, el profesional ve un mensaje claro (cupo de PascalDent o cupo de la clínica; se renueva el primer día del mes, hora de Colombia) y puede firmar en la tableta.
Ver `supabase/pascalpdf/README.md` en pascalia-web para la migración y el despliegue.

## Límites y pendientes
- Quien firma, hoy, también debe iniciar sesión/crear cuenta en PascalSign (`exige_cuenta_firmante = true` para `pascaldent`) y confirmar su correo
  con un código. PascalSign ya soporta `false` (solo el código de un solo uso al correo); se cambia con
  `update pascalpdf_integraciones set exige_cuenta_firmante = false where cliente = 'pascaldent'` cuando el dueño lo confirme. Solo afecta a envíos nuevos.
- No hay aviso de «ya firmó» a la plataforma para las integraciones: el seguimiento es «Revisar si ya firmó» (consulta de estado).
  PascalSign borra el firmado a los 7 días; hay que traerlo antes.
- Los datos que ve PascalSign: nombre y correo del paciente, nombre del documento, la clínica (identificador) y las huellas. El PDF viaja cifrado y la clave solo la
  conocen PascalDent y el enlace.
