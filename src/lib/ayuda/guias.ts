import type { FeatureCode } from "@/lib/features";
import capturas from "./capturas.json";
import type { Lugar } from "./preguntas";

/** Zona señalada en la imagen: izquierda, arriba, ancho y alto, en porcentaje. Las genera scripts/demo/capturas.mjs. */
export type Zona = [number, number, number, number];
export type Captura = keyof typeof capturas;
export const zonaDe = (c: Captura, d: "m" | "d"): Zona => capturas[c][d] as Zona;

export interface PasoGuia { titulo: string; texto: string; captura: Captura }
export type Bloque = "Preparar la clínica" | "El día a día" | "Cuando haga falta";
export const BLOQUES: readonly Bloque[] = ["Preparar la clínica", "El día a día", "Cuando haga falta"];
export interface Guia {
  id: string;
  titulo: string;
  resumen: string;
  /** Quién hace esta tarea. El dueño y el administrador ven todas. */
  roles: readonly string[];
  /** Sin valor: no depende de una función. */
  feature?: FeatureCode;
  bloque: Bloque;
  /** Dónde se hace, para practicar: al terminar se señala el botón en la pantalla real. */
  ir: Lugar;
  /** Pantallas donde esta guía es la más útil. */
  pantallas: readonly string[];
  pasos: readonly PasoGuia[];
}

export const GUIAS: readonly Guia[] = [
  {
    id: "logotipo", titulo: "Poner el logotipo y los datos de la clínica", resumen: "Salen en todo lo que imprimes.", roles: [], bloque: "Preparar la clínica", ir: { ruta: "/configuracion/clinica", toca: "Subir logotipo" }, pantallas: ["/configuracion"],
    pasos: [
      { titulo: "Sube tu logotipo", texto: "En Configuración entra a «Datos y logotipo» y toca «Subir logotipo». Sirve una foto o un archivo PNG o JPG.", captura: "logotipo-subir" },
      { titulo: "Escribe tus datos y guarda", texto: "NIT, dirección y contacto. En «Así se verá» miras el resultado antes de guardar.", captura: "logotipo-vista" },
    ],
  },
  {
    id: "profesionales", titulo: "Agregar un odontólogo y el horario", resumen: "Para que tenga su lugar en la agenda.", roles: [], feature: "agenda", bloque: "Preparar la clínica", ir: { ruta: "/configuracion/agenda", toca: "Agregar profesional" }, pantallas: ["/configuracion"],
    pasos: [
      { titulo: "Toca «Agregar profesional»", texto: "En Configuración entra a «Agenda». Escribe su nombre y su registro profesional, que sale en las fórmulas.", captura: "profesional-agregar" },
      { titulo: "Revisa el horario", texto: "Marca qué días y a qué horas atiende la clínica. Cada profesional puede tener el suyo. Al final, toca «Guardar horario».", captura: "horario" },
    ],
  },
  {
    id: "servicios", titulo: "Escribir los servicios y sus precios", resumen: "Con ellos se arman los presupuestos.", roles: [], feature: "presupuestos", bloque: "Preparar la clínica", ir: { ruta: "/configuracion/servicios", toca: "Nuevo servicio" }, pantallas: ["/configuracion"],
    pasos: [
      { titulo: "Toca «Nuevo servicio»", texto: "En Configuración entra a «Servicios y precios». Si tienes la lista en Excel, usa «Importar».", captura: "servicio-nuevo" },
      { titulo: "Escribe nombre y precio", texto: "Si haces RIPS, busca también su código CUPS. Cambiar un precio no altera los presupuestos ya hechos.", captura: "servicio-datos" },
    ],
  },
  {
    id: "qr", titulo: "Configurar el QR y las cuentas", resumen: "Para mostrárselos al paciente al cobrar.", roles: [], feature: "pago_qr", bloque: "Preparar la clínica", ir: { ruta: "/configuracion/cuentas", toca: "Agregar cuenta o QR" }, pantallas: ["/configuracion"],
    pasos: [
      { titulo: "Toca «Agregar cuenta o QR»", texto: "En Configuración entra a «Cuentas y QR». El dinero llega directo a tu cuenta: PascalDent no lo toca.", captura: "qr-agregar" },
      { titulo: "Sube el QR o escribe los datos", texto: "Ponle un nombre que tu equipo reconozca y toca «Guardar cuenta».", captura: "qr-datos" },
    ],
  },
  {
    id: "importar", titulo: "Pasar los pacientes desde Excel", resumen: "No tienes que escribirlos uno por uno.", roles: ["recepcion", "asistente", "profesional", "auxiliar"], feature: "pacientes", bloque: "Preparar la clínica", ir: { ruta: "/pacientes", toca: "Importar desde Excel" }, pantallas: ["/pacientes"],
    pasos: [
      { titulo: "Toca «Importar desde Excel»", texto: "Está en Pacientes, arriba.", captura: "importar-boton" },
      { titulo: "Sube tu archivo", texto: "Puedes usar el tuyo o descargar la plantilla. Antes de guardar ves qué filas tienen errores, y nada se repite.", captura: "importar-archivo" },
    ],
  },
  {
    id: "agendar", titulo: "Agendar una cita", resumen: "Busca al paciente, elige la hora y listo.", roles: ["recepcion", "asistente", "profesional", "auxiliar"], feature: "agenda", bloque: "El día a día", ir: { ruta: "/agenda", toca: "Nueva cita" }, pantallas: ["/agenda", "/inicio"],
    pasos: [
      { titulo: "Toca «Nueva cita»", texto: "Está arriba en la Agenda. También puedes tocar un espacio libre del día: la hora queda puesta.", captura: "agenda" },
      { titulo: "Busca al paciente", texto: "Escribe su nombre, cédula o celular y tócalo en la lista. Si es nuevo, usa «Crear paciente nuevo»: se guarda junto con la cita.", captura: "cita-paciente" },
      { titulo: "Elige la hora y guarda", texto: "Revisa el día, la duración y el profesional. Toca «Agendar cita». Si la hora está ocupada, PascalDent te avisa.", captura: "cita-hora" },
    ],
  },
  {
    id: "recibir", titulo: "Marcar que el paciente llegó", resumen: "El odontólogo ve en la agenda quién está en la sala.", roles: ["recepcion", "asistente", "profesional", "auxiliar"], feature: "agenda", bloque: "El día a día", ir: { ruta: "/agenda", pista: "Toca una cita y verás sus botones." }, pantallas: ["/agenda"],
    pasos: [
      { titulo: "Toca la cita", texto: "Busca al paciente en la agenda de hoy y toca su cita.", captura: "cita-abrir" },
      { titulo: "Toca «Llegó»", texto: "La cita cambia a «En sala». Si no vino, toca «No asistió».", captura: "cita-llego" },
    ],
  },
  {
    id: "recordar", titulo: "Recordar una cita por WhatsApp", resumen: "El mensaje ya sale escrito.", roles: ["recepcion", "asistente", "auxiliar"], feature: "agenda", bloque: "El día a día", ir: { ruta: "/agenda", pista: "Toca una cita y verás sus botones." }, pantallas: ["/agenda"],
    pasos: [
      { titulo: "Abre la cita de mañana", texto: "En la Agenda pasa al día siguiente y toca la cita. En Inicio también ves cuántas faltan por confirmar.", captura: "cita-abrir" },
      { titulo: "Toca «Recordar por WhatsApp»", texto: "Se abre WhatsApp con el mensaje escrito. Revísalo y envíalo. Cuando el paciente responda, toca «Confirmar».", captura: "cita-whatsapp" },
    ],
  },
  {
    id: "paciente", titulo: "Registrar un paciente", resumen: "Con cuatro datos basta para empezar.", roles: ["recepcion", "asistente", "profesional", "auxiliar"], feature: "pacientes", bloque: "El día a día", ir: { ruta: "/pacientes", toca: "Nuevo paciente" }, pantallas: ["/pacientes"],
    pasos: [
      { titulo: "Toca «Nuevo paciente»", texto: "Antes, búscalo por cédula: quizá ya está registrado. Si tienes la lista en Excel, usa «Importar desde Excel».", captura: "paciente-nuevo" },
      { titulo: "Llena lo obligatorio", texto: "Los campos con asterisco: documento, nombres, apellidos y celular. Lo demás lo puedes completar después. Al final, toca guardar.", captura: "paciente-datos" },
      { titulo: "Usa su ficha", texto: "Arriba están las pestañas del paciente. «Resumen» muestra sus próximas citas y lo que debe.", captura: "paciente-ficha" },
    ],
  },
  {
    id: "historia", titulo: "Llenar la historia clínica", resumen: "Anamnesis, odontograma y evolución.", roles: ["profesional"], feature: "historia_clinica", bloque: "El día a día", ir: { ruta: "ficha", pestana: "historia", toca: "Recetas" }, pantallas: ["/pacientes/"],
    pasos: [
      { titulo: "Empieza por la anamnesis", texto: "En la Agenda toca la cita y luego «Abrir historia clínica», o entra a «Historia» en la ficha del paciente. Con «No a todo» respondes de un toque lo que falta. Lo que marques como alergia o enfermedad aparece en rojo en toda la ficha.", captura: "anamnesis" },
      { titulo: "Toca el diente", texto: "En «Odontograma», toca el diente o la parte exacta de la cara. En el celular, desliza hacia los lados para ver todos.", captura: "odontograma" },
      { titulo: "Di qué tiene y guarda", texto: "Elige la condición y si es un hallazgo, un plan o un tratamiento ya hecho. Toca «Guardar en la historia».", captura: "diente" },
      { titulo: "Escribe la evolución", texto: "En «Evoluciones» abre «Usar un texto listo», completa los espacios y agrega el diagnóstico. Lo guardado no se borra: para corregir, agrega una nota aclaratoria.", captura: "evolucion" },
    ],
  },
  {
    id: "presupuesto", titulo: "Hacer un presupuesto y que lo acepten", resumen: "El paciente firma en tu pantalla.", roles: ["profesional", "recepcion", "auxiliar"], feature: "presupuestos", bloque: "El día a día", ir: { ruta: "ficha", pestana: "presupuestos", toca: "Nuevo presupuesto" }, pantallas: ["/presupuestos", "/pacientes/"],
    pasos: [
      { titulo: "Agrega los servicios", texto: "En la ficha del paciente entra a «Presupuestos» y toca «Nuevo presupuesto». Busca cada servicio y tócalo: el precio sale solo.", captura: "presupuesto-servicio" },
      { titulo: "Toca «Aceptar con el paciente»", texto: "Muéstrale los servicios y el total. También puedes compartir el resumen por WhatsApp.", captura: "presupuesto-aceptar" },
      { titulo: "El paciente firma", texto: "Pásale el teléfono para que firme con el dedo. Desde ese momento, lo que debe aparece en su cuenta.", captura: "presupuesto-firma" },
    ],
  },
  {
    id: "abono", titulo: "Recibir un abono", resumen: "Cada pago deja su recibo.", roles: ["recepcion", "caja", "auxiliar"], feature: "caja", bloque: "El día a día", ir: { ruta: "ficha", pestana: "cuenta", toca: "Recibir abono" }, pantallas: ["/caja", "/pacientes/"],
    pasos: [
      { titulo: "Abre la cuenta del paciente", texto: "Primero abre tu caja del día. Luego, en la ficha del paciente, entra a «Cuenta» y toca «Recibir abono».", captura: "cuenta" },
      { titulo: "Escribe cuánto paga", texto: "Puede ser una parte. Elige cómo paga: efectivo, tarjeta, transferencia, Nequi u otro.", captura: "abono-medios" },
      { titulo: "Revisa y guarda", texto: "Antes de guardar ves a qué tratamiento va el dinero. Toca «Guardar abono y generar recibo».", captura: "abono-guardar" },
      { titulo: "Entrega el recibo", texto: "Muestra cuánto pagó y cuánto le falta. Lo puedes imprimir o guardar en PDF.", captura: "recibo" },
    ],
  },
  {
    id: "consentimiento", titulo: "Hacer firmar un consentimiento", resumen: "En el teléfono de recepción o del odontólogo.", roles: ["recepcion", "profesional", "auxiliar"], feature: "consentimientos", bloque: "El día a día", ir: { ruta: "ficha", pestana: "consentimientos", toca: "Firmar un consentimiento" }, pantallas: ["/pacientes/"],
    pasos: [
      { titulo: "Entra a «Consentimientos»", texto: "En recepción es una pestaña de la ficha del paciente. El odontólogo lo encuentra dentro de «Historia».", captura: "consentimiento-boton" },
      { titulo: "El paciente lee y firma", texto: "Elige el consentimiento y el profesional. Pídele al paciente que lea el texto y firme con el dedo.", captura: "consentimiento-firma" },
    ],
  },
  {
    id: "cerrar-caja", titulo: "Cerrar la caja", resumen: "Cuenta el efectivo y PascalDent te dice si cuadra.", roles: ["recepcion", "caja", "auxiliar"], feature: "caja", bloque: "El día a día", ir: { ruta: "/caja", toca: "Cerrar caja" }, pantallas: ["/caja"],
    pasos: [
      { titulo: "Toca «Cerrar caja»", texto: "Al terminar el turno, entra a Caja. Arriba ves cuánto efectivo debería haber.", captura: "caja-cerrar" },
      { titulo: "Escribe lo que contaste", texto: "Si sobra o falta dinero, verás la diferencia y tendrás que explicarla antes de cerrar.", captura: "caja-conteo" },
    ],
  },
  {
    id: "revisar", titulo: "Revisar cómo va la clínica", resumen: "Lo pendiente, los pagos y el recaudo.", roles: [], feature: "reportes", bloque: "El día a día", ir: { ruta: "/inicio" }, pantallas: ["/inicio", "/reportes"],
    pasos: [
      { titulo: "Mira lo que necesita atención", texto: "Inicio muestra primero lo pendiente: pagos por verificar, citas sin confirmar y cuotas vencidas.", captura: "inicio" },
      { titulo: "Confirma los pagos digitales", texto: "En Caja, «Por verificar», revisa que el dinero haya llegado al banco y toca «Sí llegó».", captura: "caja-verificar" },
      { titulo: "Consulta los reportes", texto: "Elige las fechas y mira cuánto entró, por medio de pago y por persona. Lo puedes descargar para Excel.", captura: "reportes" },
    ],
  },
  {
    id: "reprogramar", titulo: "Cambiar o cancelar una cita", resumen: "La hora anterior queda libre.", roles: ["recepcion", "asistente", "profesional", "auxiliar"], feature: "agenda", bloque: "Cuando haga falta", ir: { ruta: "/agenda", pista: "Toca una cita y verás sus botones." }, pantallas: ["/agenda"],
    pasos: [
      { titulo: "Abre la cita", texto: "Tócala en la agenda. Abajo están «Reprogramar» y «Cancelar cita».", captura: "cita-reprogramar" },
      { titulo: "Pon la nueva hora y guarda", texto: "Cambia el día, la hora o el profesional. En el computador también puedes arrastrar la cita a otra hora.", captura: "cita-mover" },
      { titulo: "Si se cancela, di por qué", texto: "Con «Cancelar cita» escribes el motivo. La cita no se borra: queda como cancelada.", captura: "cita-cancelar" },
    ],
  },
  {
    id: "formula", titulo: "Hacer una fórmula médica", resumen: "Se imprime con los datos de la clínica.", roles: ["profesional"], feature: "recetas", bloque: "El día a día", ir: { ruta: "ficha", pestana: "historia", toca: "Recetas" }, pantallas: ["/pacientes/"],
    pasos: [
      { titulo: "Entra a «Recetas»", texto: "Está dentro de «Historia», en la ficha del paciente. Toca «Nueva receta».", captura: "receta-nueva" },
      { titulo: "Escribe cada medicamento", texto: "Dosis, frecuencia, vía y duración. Con «Agregar otro medicamento» sumas más. Al final, «Guardar receta».", captura: "receta-datos" },
    ],
  },
  {
    id: "cuotas", titulo: "Armar un plan de cuotas", resumen: "Para tratamientos que se pagan por partes.", roles: ["recepcion", "caja", "auxiliar"], feature: "cobros_flexibles", bloque: "Cuando haga falta", ir: { ruta: "ficha", pestana: "cuenta", toca: "Armar cuotas" }, pantallas: ["/caja", "/pacientes/"],
    pasos: [
      { titulo: "Toca «Armar cuotas»", texto: "En la ficha del paciente entra a «Cuenta». El botón está en cada presupuesto aceptado que tenga saldo.", captura: "cuotas-boton" },
      { titulo: "Elige cuántas y desde cuándo", texto: "Ves las fechas y los valores antes de guardar. Las que se venzan aparecerán en Inicio.", captura: "cuotas-datos" },
    ],
  },
  {
    id: "rips", titulo: "Generar los RIPS de una factura", resumen: "Un RIPS por cada factura electrónica.", roles: [], feature: "rips", bloque: "Cuando haga falta", ir: { ruta: "/rips", toca: "Nuevo RIPS" }, pantallas: ["/rips"],
    pasos: [
      { titulo: "Toca «Nuevo RIPS»", texto: "Antes, haz la factura electrónica en tu programa de facturación.", captura: "rips-nuevo" },
      { titulo: "Escribe la factura y busca las atenciones", texto: "Pon el número y el total, y elige las fechas. Marca las atenciones de esa factura y crea el borrador. PascalDent te dirá qué falta antes de generar el archivo.", captura: "rips-factura" },
    ],
  },
];

const esAdmin = (rol: string | null) => rol === "owner" || rol === "admin";

/** Guías que esta persona puede usar: por su rol y por las funciones encendidas. */
export function guiasPara(rol: string | null, activas: Readonly<Record<string, boolean>>, atiende = false): Guia[] {
  // Quien no administra empieza por su trabajo diario, no por preparar la clínica.
  const bloques = rol === "owner" || rol === "admin" ? BLOQUES : [...BLOQUES.slice(1), BLOQUES[0]];
  const orden = bloques.flatMap((b) => GUIAS.filter((g) => g.bloque === b));
  return orden.filter((g) => (!g.feature || activas[g.feature] === true) && ((g.id !== "historia" && g.id !== "formula") || rol !== "admin" || atiende) && (esAdmin(rol) || (rol !== null && g.roles.includes(rol))));
}

/** Primero las de la pantalla de donde viene la persona. «/pacientes/» es una ficha; «/pacientes», la lista. */
/** Primer tutorial del trabajo diario que falta por ver: al odontólogo, la historia clínica; a los demás, el primero de su lista. */
export function guiaBasica(guias: readonly Guia[], hechas: readonly string[], rol: string | null): Guia | undefined {
  const faltan = guias.filter((g) => !hechas.includes(g.id));
  return (rol === "profesional" ? faltan.find((g) => g.id === "historia") : undefined) ?? faltan.find((g) => g.bloque === "El día a día") ?? faltan[0];
}

export function separarPorPantalla(guias: readonly Guia[], desde: string | undefined): { deAqui: Guia[]; otras: Guia[] } {
  const lugar = !desde ? "" : /^\/pacientes\/[0-9a-f-]{36}/.test(desde) ? "/pacientes/" : `/${desde.split("/")[1] ?? ""}`;
  const deAqui = guias.filter((g) => g.pantallas.includes(lugar));
  return { deAqui, otras: guias.filter((g) => !deAqui.includes(g)) };
}

export interface Escena { hora: string; quien: string; titulo: string; texto: string; captura: Captura }

/** Recorrido público: un día en una clínica inventada. Solo cuenta cosas que la aplicación ya hace. */
export const ESCENAS: readonly Escena[] = [
  { hora: "7:40", quien: "La dueña, en casa", titulo: "El día se entiende de una mirada", texto: "Antes de salir ya sabe qué pagos falta verificar, quién no ha confirmado y cómo va el mes.", captura: "inicio" },
  { hora: "8:00", quien: "Recepción, al teléfono", titulo: "Una cita nueva, sin colgar", texto: "Busca al paciente, pone la hora y guarda. Si el espacio está ocupado, la agenda avisa.", captura: "cita-hora" },
  { hora: "8:20", quien: "Recepción", titulo: "«Ya llegó Hernando»", texto: "Un toque en «Llegó» y el odontólogo lo ve en la agenda, sin gritos por el pasillo.", captura: "cita-llego" },
  { hora: "8:30", quien: "El odontólogo", titulo: "La alergia, siempre a la vista", texto: "Lo que el paciente contó en la anamnesis queda en rojo en su ficha, antes de cualquier fórmula.", captura: "anamnesis" },
  { hora: "8:40", quien: "El odontólogo, junto al sillón", titulo: "Toca el diente y registra", texto: "Hallazgos, planes y tratamientos quedan en el odontograma con su código CUPS.", captura: "odontograma" },
  { hora: "9:10", quien: "El paciente", titulo: "Acepta y firma ahí mismo", texto: "Ve los servicios y el total, y firma con el dedo en el teléfono del consultorio.", captura: "presupuesto-firma" },
  { hora: "9:15", quien: "Recepción", titulo: "Paga una parte. La cuenta queda clara", texto: "Abonos, cuotas y varios medios de pago. Siempre se sabe cuánto pagó y cuánto falta.", captura: "cuenta" },
  { hora: "9:16", quien: "El paciente", titulo: "Cada abono sale con su recibo", texto: "Con el saldo antes y después, para imprimir o guardar en PDF.", captura: "recibo" },
  { hora: "16:00", quien: "Recepción", titulo: "Las citas de mañana, por WhatsApp", texto: "El recordatorio ya sale escrito. Solo hay que revisarlo y enviarlo.", captura: "cita-whatsapp" },
  { hora: "17:30", quien: "Recepción", titulo: "Cuenta el efectivo y cuadra", texto: "La caja dice cuánto debería haber y muestra la diferencia, si la hay.", captura: "caja-conteo" },
  { hora: "18:00", quien: "La dueña", titulo: "Cierra el día con números", texto: "Lo que entró, por medio de pago y por persona. Listo para descargar.", captura: "reportes" },
];
