import { EMPRESA as E } from "./empresa";

export interface Tabla { columnas: readonly string[]; filas: ReadonlyArray<readonly string[]> }
export interface Seccion { titulo: string; parrafos?: readonly string[]; lista?: readonly string[]; tabla?: Tabla; cierre?: string }
export interface DocumentoLegal { slug: string; titulo: string; menu: string; resumen: string; secciones: readonly Seccion[] }

const CONTACTO = `Correo: ${E.correo}. Teléfono y WhatsApp: ${E.telefono}. Dirección: ${E.direccion}.`;

const TERCEROS: Tabla = {
  columnas: ["Proveedor", "Para qué", "Dónde"],
  filas: [
    ["Supabase Inc.", "Base de datos, archivos e inicio de sesión", "Canadá"],
    ["Railway Corp.", "Servidor donde funciona la aplicación y copia de seguridad cifrada de los archivos (firmas, documentos firmados, radiografías, fotos y comprobantes)", "Estados Unidos"],
  ],
};

export const DOCUMENTOS: readonly DocumentoLegal[] = [
  {
    slug: "terminos", titulo: "Términos y condiciones de PascalDent", menu: "Términos del servicio",
    resumen: "Las reglas entre PascalIA y la clínica que contrata PascalDent.",
    secciones: [
      { titulo: "Quién presta el servicio", parrafos: [`PascalDent es un servicio de ${E.razonSocial}, NIT ${E.nit}, sociedad constituida en Colombia, matrícula mercantil ${E.matricula} (en adelante, PascalIA).`, CONTACTO] },
      { titulo: "Qué es PascalDent", parrafos: ["Es un programa en internet para administrar clínicas y consultorios odontológicos: agenda, pacientes, historia clínica, odontograma, consentimientos, recetas, presupuestos, cobros, caja, reportes y RIPS. Lo que cada clínica puede usar depende de su plan.", "PascalDent es una herramienta de apoyo. No presta servicios de salud, no diagnostica y no reemplaza el criterio del profesional."] },
      { titulo: "Quién puede contratarlo", parrafos: ["Lo contrata el dueño o representante de la clínica, mayor de edad y con capacidad para obligarla. La clínica declara que ella y sus profesionales tienen las habilitaciones y registros que exige la ley."] },
      { titulo: "Usuarios y contraseñas", parrafos: ["PascalIA crea los usuarios que pide la clínica. Cada persona debe usar el suyo y no compartirlo, porque la historia clínica y la caja guardan quién hizo cada cosa.", "La clínica debe avisar el mismo día cuando una persona deje de trabajar con ella, para desactivar su usuario."] },
      { titulo: "Lo que le corresponde a la clínica", lista: ["Registrar información verdadera y completa.", "Obtener del paciente la autorización de datos y el consentimiento informado antes de atenderlo.", "Revisar y adaptar con su asesor las plantillas de consentimiento que trae PascalDent.", "Revisar los RIPS y presentarlos a tiempo ante quien corresponda.", "Comprobar en su banco los pagos que recibe por QR o transferencia.", "Expedir su factura electrónica en el programa que use para eso. PascalDent no factura ante la DIAN y sus recibos no son facturas."] },
      { titulo: "Plan, precio y pago", parrafos: ["La suscripción se paga por mes, según el plan y el número de profesionales. PascalIA informa a la clínica el valor total en pesos colombianos, con los impuestos que apliquen, antes de que contrate.", "No hay cobros automáticos ni permanencia mínima. Un cambio de precio se avisa con al menos 30 días y no afecta los meses ya pagados."] },
      { titulo: "Si la suscripción vence", parrafos: ["PascalDent avisa antes del vencimiento y da unos días de gracia, que se ven en «Mi suscripción». Después, la clínica queda en solo consulta: puede ver e imprimir su información, pero no registrar nada nuevo. Al registrarse el pago, todo vuelve a funcionar.", "PascalIA no borra la información de la clínica por falta de pago sin avisarle antes, por escrito, con al menos 60 días para que la retire."] },
      { titulo: "Terminar el servicio", parrafos: ["La clínica puede terminar cuando quiera, escribiendo al correo de contacto. PascalIA puede terminar por incumplimiento grave de estos términos, avisando por escrito, y de inmediato si hay un uso ilegal o que ponga en riesgo a otras clínicas.", "Al terminar, la clínica puede pedir una copia de su información en un formato de uso común. PascalIA la entrega en máximo 30 días y conserva los datos hasta que la clínica confirme que los recibió."] },
      { titulo: "Retracto y devoluciones", parrafos: ["Cuando la Ley 1480 de 2011 proteja a la clínica como consumidora, puede retractarse dentro de los 5 días hábiles siguientes a la contratación, si no ha empezado a usar el servicio, y pedir la reversión de pagos electrónicos en los casos que señala la ley.", "Si PascalDent no se puede usar por una falla nuestra que no resolvamos, PascalIA devuelve la parte del mes no prestada o la abona al mes siguiente, como elija la clínica."] },
      { titulo: "La información es de la clínica", parrafos: ["Los datos que la clínica registra son de ella y de sus pacientes. PascalIA solo los usa para prestar el servicio, según el acuerdo de tratamiento de datos, que hace parte de estos términos.", "El programa, su diseño y la marca PascalDent son de PascalIA. La clínica recibe permiso de uso mientras esté suscrita; no puede copiarlo ni revenderlo."] },
      { titulo: "Disponibilidad y soporte", parrafos: ["PascalIA trabaja para que PascalDent esté disponible todos los días, pero puede haber interrupciones por mantenimiento, por internet o por fallas de proveedores. Los mantenimientos programados se avisan. Se necesita conexión a internet."] },
      { titulo: "Responsabilidad", parrafos: ["Cada parte responde por los daños que cause por incumplir sus obligaciones. PascalIA no responde por decisiones clínicas, por información equivocada que registre la clínica ni por sanciones derivadas de deberes propios de ella.", "Salvo dolo, culpa grave o los casos en que la ley no lo permite, la responsabilidad total de PascalIA llega hasta lo que la clínica pagó en los 12 meses anteriores al hecho."] },
      { titulo: "Firmas", parrafos: ["Las firmas hechas en pantalla son firmas electrónicas (Ley 527 de 1999 y Decreto 2364 de 2012, compilado en el Decreto 1074 de 2015). PascalDent guarda el texto firmado, la fecha y una huella digital del archivo. La clínica debe comprobar la identidad de quien firma."] },
      { titulo: "Cambios, ley y reclamos", parrafos: ["Los cambios importantes a estos términos se avisan con al menos 15 días. Si la clínica no está de acuerdo, puede terminar sin costo.", `Se aplica la ley colombiana. Los reclamos se reciben en ${E.correo} y se responden en máximo 15 días hábiles. Si no hay acuerdo, cualquiera de las partes puede acudir a los jueces o, si aplica, a la Superintendencia de Industria y Comercio (www.sic.gov.co).`] },
    ],
  },
  {
    slug: "privacidad", titulo: "Política de tratamiento de datos personales de PascalDent", menu: "Política de datos",
    resumen: "Qué datos usamos, para qué y cómo ejercer los derechos sobre ellos.",
    secciones: [
      { titulo: "Quién responde por los datos", parrafos: [`${E.razonSocial}, NIT ${E.nit}. ${CONTACTO}`, "Esta política sigue la Ley 1581 de 2012 y el Decreto 1377 de 2013, compilado en el Decreto 1074 de 2015."] , lista: ["De los datos de las clínicas y de sus usuarios, PascalIA es responsable.", "De los datos de los pacientes, la responsable es la clínica que los atiende. PascalIA es encargada: los guarda y procesa por cuenta de la clínica y siguiendo sus instrucciones."] },
      { titulo: "Datos que tratamos como responsables", tabla: { columnas: ["Datos", "Para qué"], filas: [["Nombre, usuario, correo, teléfono y función en la clínica", "Crear la cuenta, permitir la entrada y dar soporte"], ["Nombre, NIT o documento, dirección y contacto de la clínica", "Contratar, cobrar y cumplir deberes contables"], ["Plan, vencimientos y pagos de la suscripción", "Administrar la suscripción"], ["Registro de acciones: quién hizo qué y cuándo", "Seguridad y trazabilidad de la historia clínica"], ["Datos técnicos de conexión, como la dirección IP", "Seguridad y solución de fallas"]] }, cierre: "No vendemos datos, no los usamos para publicidad y no los usamos para entrenar inteligencia artificial." },
      { titulo: "Datos de los pacientes", parrafos: ["La clínica registra datos de identificación, contacto, salud, pagos y firmas. Los datos de salud son sensibles: nadie está obligado a autorizar su tratamiento, salvo lo que la ley exige registrar en la atención.", "PascalIA solo entra a ellos cuando hace falta para dar soporte, corregir una falla o cumplir una orden de autoridad, con deber de reserva."] },
      { titulo: "Niños, niñas y adolescentes", parrafos: ["Las clínicas pueden atender a menores de edad. Autoriza su representante legal, después de escuchar al menor según su madurez, y siempre en su interés superior. Los usuarios de PascalDent deben ser mayores de 18 años."] },
      { titulo: "Dónde se guardan y quién nos ayuda", tabla: TERCEROS, cierre: "Estos proveedores tratan los datos por encargo nuestro, fuera de Colombia y con obligaciones de seguridad y reserva. Cuando la clínica usa un botón de WhatsApp, el mensaje sale desde su propio WhatsApp y aplican las políticas de Meta." },
      { titulo: "Seguridad", parrafos: ["La información viaja cifrada, cada clínica está separada de las demás en la base de datos, cada función tiene permisos distintos y las acciones importantes quedan registradas. Si ocurre un incidente que afecte datos personales, avisamos a las clínicas afectadas y a la autoridad, como lo exige la ley."] },
      { titulo: "Tus derechos", lista: ["Conocer, actualizar y corregir tus datos.", "Pedir prueba de la autorización que diste.", "Saber qué uso se les ha dado.", "Retirar la autorización o pedir que se borren, cuando no haya un deber legal de conservarlos.", "Consultarlos gratis.", "Quejarte ante la Superintendencia de Industria y Comercio, después de reclamar primero ante nosotros o ante la clínica."] },
      { titulo: "Cómo ejercerlos", parrafos: [`Si eres usuario de PascalDent, escribe a ${E.correo} con tu nombre, tu documento y lo que pides. El área de atención de PascalIA responde las consultas en máximo 10 días hábiles y los reclamos en máximo 15. Si hace falta más tiempo te lo decimos, con la nueva fecha: hasta 5 días hábiles más para consultas y 8 para reclamos.`, "Si eres paciente, dirígete a la clínica que te atiende. Si nos escribes a nosotros, le pasamos tu solicitud en máximo 2 días hábiles."] },
      { titulo: "Cuánto tiempo se conservan", parrafos: ["Los datos de la cuenta se conservan mientras dure el servicio y después por el tiempo que exigen las normas contables y tributarias.", "La clínica debe conservar la historia clínica al menos 15 años desde la última atención (Resolución 839 de 2017). Por eso una historia no se puede borrar antes, aunque el paciente lo pida."] },
      { titulo: "Vigencia", parrafos: ["Esta política aplica mientras PascalIA preste PascalDent. Los cambios importantes se avisan en la aplicación antes de aplicarse."] },
    ],
  },
  {
    slug: "pacientes", titulo: "Autorización de datos para pacientes", menu: "Información para pacientes",
    resumen: "Lo que el paciente debe saber antes de autorizar el uso de sus datos.",
    secciones: [
      { titulo: "Quién responde por tus datos", parrafos: ["La clínica u odontólogo que te atiende es responsable de tus datos. Pídele su nombre completo, NIT o documento, dirección y contacto, y su propia política de datos.", `Tu clínica usa PascalDent para guardar la información. PascalDent es de ${E.razonSocial}, NIT ${E.nit}, que la trata por encargo de la clínica y no la usa para otros fines.`] },
      { titulo: "Qué datos y para qué", lista: ["Identificación y contacto: para abrir tu historia, darte citas y recordártelas.", "Salud: antecedentes, odontograma, evoluciones, radiografías, fotos, recetas y consentimientos, para atenderte.", "Pagos: presupuestos, abonos y recibos.", "Seguridad social: para los reportes que exige el Ministerio de Salud y los cobros a tu EPS, prepagada o póliza.", "Tu firma en pantalla: solo para los documentos que firmas."] },
      { titulo: "Datos sensibles", parrafos: ["Los datos de salud son sensibles. No estás obligado a autorizar su tratamiento y puedes no responder preguntas sobre ellos. Ten en cuenta que el profesional necesita algunos para atenderte con seguridad y que la ley lo obliga a llevar tu historia clínica."] },
      { titulo: "Lo que autorizas", parrafos: ["Autorizas a la clínica a recoger, guardar y usar tus datos para lo anterior, y a guardarlos con PascalDent en servidores de Canadá y Estados Unidos. Se comparten con tu EPS o aseguradora y con autoridades solo cuando corresponde."] },
      { titulo: "Si el paciente es menor de edad", parrafos: ["Autoriza su madre, padre o representante legal, teniendo en cuenta la opinión del menor."] },
      { titulo: "Tus derechos", parrafos: ["Puedes conocer, actualizar y corregir tus datos, pedir prueba de la autorización, saber cómo se han usado, retirarla o pedir que se borren, y quejarte ante la Superintendencia de Industria y Comercio. La historia clínica debe conservarse al menos 15 años desde la última atención, por lo que no se puede borrar antes.", "Pídelo directamente en tu clínica."] },
    ],
  },
  {
    slug: "tratamiento-de-datos", titulo: "Acuerdo de tratamiento de datos con las clínicas", menu: "Acuerdo de datos con clínicas",
    resumen: "Contrato de transmisión: la clínica es responsable y PascalIA, encargada.",
    secciones: [
      { titulo: "Partes y objeto", parrafos: [`Entre la clínica suscrita a PascalDent (responsable) y ${E.razonSocial}, NIT ${E.nit} (encargada). Regula el tratamiento de los datos de pacientes que PascalIA hace por cuenta de la clínica, según la Ley 1581 de 2012 y el artículo 2.2.2.25.5.2 del Decreto 1074 de 2015. Hace parte de los términos del servicio.`] },
      { titulo: "Alcance", tabla: { columnas: ["Aspecto", "Detalle"], filas: [["Personas", "Pacientes, acudientes y representantes"], ["Datos", "Identificación, contacto, salud, seguridad social, pagos y firmas"], ["Actividades", "Guardar, organizar, mostrar, generar documentos, respaldar, dar soporte y borrar"], ["Finalidad", "Prestar PascalDent a la clínica; ninguna otra"], ["Duración", "Mientras dure el servicio y hasta devolver o borrar los datos"]] } },
      { titulo: "PascalIA se obliga a", lista: ["Tratar los datos solo según las instrucciones de la clínica y para prestar el servicio.", "Proteger la seguridad y la reserva, y exigir lo mismo a su personal, aun después de terminar.", "Mantener separados los datos de cada clínica.", "Avisar a la clínica en máximo 48 horas desde que confirme un incidente que afecte sus datos, con lo que se sepa y las medidas tomadas.", "Pasar a la clínica en máximo 2 días hábiles las solicitudes de pacientes que reciba, y ayudarla a responderlas.", "Entregar la información necesaria para demostrar que cumple este acuerdo."] },
      { titulo: "La clínica se obliga a", lista: ["Tener la autorización de cada paciente, o de su representante, y conservar la prueba.", "Tener su propia política de datos y atender las solicitudes de sus pacientes.", "Pedir solo los datos necesarios y mantenerlos al día.", "Cuidar los usuarios y equipos de su personal.", "Conservar la historia clínica durante el tiempo que ordena la ley."] },
      { titulo: "Otros encargados", parrafos: ["La clínica autoriza a PascalIA a usar estos proveedores. Cualquier cambio se avisa con al menos 15 días y la clínica puede oponerse o terminar sin costo."], tabla: TERCEROS },
      { titulo: "Al terminar", parrafos: ["PascalIA entrega a la clínica una copia de sus datos en un formato de uso común en máximo 30 días desde que la pida. Cuando la clínica confirma que la recibió, PascalIA borra los datos y sus copias en máximo 60 días, salvo lo que la ley le obligue a conservar."] },
    ],
  },
  {
    slug: "cookies", titulo: "Política de cookies de PascalDent", menu: "Cookies",
    resumen: "Solo usamos lo necesario para que puedas entrar y trabajar.",
    secciones: [
      { titulo: "Qué usamos", parrafos: ["PascalDent no usa cookies de publicidad, de analítica ni de seguimiento. Solo guarda en tu navegador lo necesario para funcionar:"], tabla: { columnas: ["Qué es", "Para qué", "Cuánto dura"], filas: [["Cookies de sesión (empiezan por «sb-»)", "Mantenerte dentro de tu cuenta", "Hasta que cierres sesión o, como máximo, 400 días"], ["Aviso de cookies (pascaldent-aviso-cookies)", "Recordar que ya viste el aviso", "Hasta que borres los datos del navegador"], ["Página sin conexión", "Mostrar un mensaje cuando no hay internet", "Hasta que borres los datos del navegador"]] } },
      { titulo: "Por qué no hay botón de rechazar", parrafos: ["Lo que usamos es indispensable: sin las cookies de sesión no se puede entrar. Por eso el aviso informa y no pide elegir. Si algún día usamos cookies opcionales, estarán apagadas hasta que las aceptes, y rechazarlas será tan fácil como aceptarlas."] },
      { titulo: "Cómo borrarlas", parrafos: ["Puedes borrarlas desde la configuración de tu navegador. Tendrás que volver a entrar con tu usuario y contraseña."] },
    ],
  },
  {
    slug: "aviso-legal", titulo: "Aviso legal", menu: "Aviso legal",
    resumen: "Quién está detrás de PascalDent.",
    secciones: [
      { titulo: "Datos de la empresa", tabla: { columnas: ["Dato", "Detalle"], filas: [["Razón social", E.razonSocial], ["NIT", E.nit], ["Matrícula mercantil", E.matricula], ["Dirección", E.direccion], ["Correo", E.correo], ["Teléfono y WhatsApp", E.telefono]] } },
      { titulo: "Uso de la página", parrafos: ["PascalDent es para clínicas y profesionales mayores de 18 años. La información de la aplicación no es un consejo médico ni odontológico: si eres paciente, consulta a tu profesional."] },
      { titulo: "Propiedad intelectual", parrafos: ["El programa, el diseño y la marca PascalDent son de PascalIA. Los códigos CUPS, CIE-10 y las tablas de RIPS son información oficial del Ministerio de Salud y Protección Social y sus fuentes. La tipografía Atkinson Hyperlegible Next, del Braille Institute, se usa con licencia SIL Open Font 1.1."] },
      { titulo: "Autoridad de consumo", parrafos: ["Superintendencia de Industria y Comercio: www.sic.gov.co."] },
    ],
  },
];
