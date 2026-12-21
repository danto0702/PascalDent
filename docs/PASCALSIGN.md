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
| `PASCALSIGN_TOKEN` | Token de sesión de una cuenta PascalSign de la plataforma (plan Pro o Suite). Se obtiene iniciando sesión en PascalSign con esa cuenta. Dura 180 días. |
| `PASCALSIGN_CLAVE_LOCAL` | Cadena aleatoria de 32+ caracteres (`openssl rand -base64 48`). Cifra en la base la clave y el token de cada envío. Si cambia, los envíos pendientes ya no se pueden abrir. |
| `PASCALSIGN_SITIO` | Opcional. Por defecto `https://pascalia.lat`. |

## Límites de la API de PascalSign (por qué hace falta decisión del dueño)
- `crear` exige una cuenta con plan vigente y descuenta cupo mensual: prueba 3, Pro 15, Suite 50 solicitudes (más paquetes de 10). Todas
  las clínicas compartirían la cuenta del `PASCALSIGN_TOKEN`: para más de unas decenas de consentimientos al mes hace falta un plan o cupo
  propio para PascalDent (cambio del lado de PascalSign).
- Quien firma también debe iniciar sesión/crear cuenta en PascalSign (la función lo exige) y confirmar su correo con un código.
- Los avisos de «ya firmó» llegan al correo de la cuenta de la plataforma, no a la clínica: por eso el seguimiento es manual («Revisar si ya
  firmó»). PascalSign borra el firmado a los 7 días; hay que traerlo antes.
- Los datos que ve PascalSign: nombre y correo del paciente, nombre del documento y las huellas. El PDF viaja cifrado y la clave solo la
  conocen PascalDent y el enlace.
