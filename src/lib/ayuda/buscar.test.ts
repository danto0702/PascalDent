import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { buscar, casiIgual, limpiarDuda, responder } from "./buscar";
import { GUIAS } from "./guias";
import { alcance, PREGUNTAS, TEMAS } from "./preguntas";

/** Como escribe la gente: sin tildes, con errores y palabras de todos los días. Ninguna es copia de «tambien». */
const REALES: Array<[string, string]> = [
  ["como agendo un paciente", "agendar"], ["quiero darle un turno a alguien", "agendar"], ["ajendar una cita", "agendar"],
  ["necesito mover la cita de maria para el jueves", "reprogramar"], ["como cancelo la cita", "cancelar-cita"], ["un paciente no llego a la cita", "llego"],
  ["como le mando el recordatorio por wasap", "recordar"], ["los mensajes de whatsapp se envian solos?", "recordatorio-automatico"], ["el doctor sale a vacaciones", "bloquear"],
  ["cambiar horario de los sabados", "horario"], ["como creo un paciente", "crear-paciente"], ["no encuentro un paciente", "buscar-paciente"],
  ["como elimino un paciente", "borrar-paciente"], ["quiero subir mis pacientes de un excel", "importar"], ["tengo que cambiarle el telefono a un paciente", "editar-paciente"],
  ["como pongo una caries en el diente", "odontograma"], ["me equivoque en una evolucion", "corregir-historia"], ["como formulo un medicamento", "receta"],
  ["donde firma el consentimiento el paciente", "consentimiento"], ["imprimir la historia clinica", "imprimir-historia"], ["la recepcionista puede ver la historia?", "quien-ve-historia"],
  ["como hago una cotizacion", "presupuesto"], ["mandar el presupuesto por whatsapp", "enviar-presupuesto"], ["hacerle un descuento a un paciente", "descuento"], ["cambiar un presupuesto ya aceptado", "cambiar-presupuesto"],
  ["como registro un abono", "abono"], ["un paciente vino a pagar", "abono"], ["no me deja recibir abonos porque la caja esta cerrada", "abrir-caja"], ["como cuadro la caja", "cerrar-caja"], ["compre unos guantes con plata de la caja", "gasto"],
  ["me equivoque en un pago", "anular-pago"], ["reimprimir un recibo", "recibo"], ["pagar el tratamiento en cuotas", "cuotas"], ["que pacientes me deben", "deben"], ["pago por verificar", "verificar"],
  ["paga mitad efectivo mitad tarjeta", "varios-medios"], ["hacen factura electronica?", "factura"], ["como genero rips", "rips"], ["el ministerio rechazo el rips", "rips-falta"], ["cuanto entro este mes", "reportes"],
  ["poner el logo de la clinica", "logotipo"], ["cambiar los precios", "servicios"], ["agregar otro odontologo", "profesional"], ["configurar nequi", "qr"], ["olvide la contraseña", "contrasena"],
  ["crear usuario para la secretaria", "usuarios"], ["cuando se vence mi plan", "suscripcion"], ["cerrar sesion", "salir"], ["instalar en el iphone", "instalar"], ["funciona sin internet", "sin-internet"],
];

describe("Pascalia entiende", () => {
  const fallas = REALES.filter(([t, id]) => { const r = responder(t); return !(r.tipo === "respuesta" && r.q.id === id); });
  it("casi siempre responde directo y nunca se aleja del tema", () => {
    // Lo que no responde directo, al menos lo ofrece entre las opciones.
    const lejos = fallas.filter(([t, id]) => { const r = responder(t); return !(r.tipo === "opciones" && r.opciones.some((o) => o.id === id)); });
    expect(lejos.map(([t, id]) => `${t} → ${id} | ${buscar(t).slice(0, 3).map((x) => `${x.q.id} ${x.puntaje.toFixed(2)}`)}`)).toEqual([]);
    expect(fallas.length, JSON.stringify(fallas)).toBeLessThanOrEqual(REALES.length * 0.2);
  });
  it("cada pregunta y cada forma de decirla llega a su respuesta", () => {
    for (const q of PREGUNTAS) for (const t of [q.p, ...q.tambien]) expect(buscar(t).slice(0, 3).map((x) => x.q.id), t).toContain(q.id);
  });
  it("si no sabe, lo dice; y no da consejos clínicos", () => {
    for (const t of ["cual es la capital de francia", "quien gano el partido", "receta de arroz con pollo", "asdfgh", "clima mañana en bogota", "bitcoin", "como se cambia el toner"]) expect(responder(t).tipo, t).toBe("nada");
    for (const t of ["que dosis de amoxicilina le doy a un niño", "que antibiotico receto para un absceso", "como se trata una pulpitis"]) expect(responder(t), t).toMatchObject({ tipo: "charla", texto: expect.stringContaining("odontólogo") });
  });
  it("saluda y se despide", () => {
    for (const t of ["Hola", "buenos días", "gracias", "Hola Pascalia", "¿Quién eres?"]) expect(responder(t).tipo).toBe("charla");
  });
  it("tolera una letra mal", () => {
    expect(casiIgual("agend", "ajend")).toBe(true);
    expect(casiIgual("presupuest", "presupeust")).toBe(true);
    expect(casiIgual("caja", "cara")).toBe(true);
    expect(casiIgual("cita", "caja")).toBe(false);
  });
  it("no guarda documentos, teléfonos ni correos", () => {
    expect(limpiarDuda("ana@x.co cc 1.090.123.456 cel 300 123 4567 cita 10")).toBe("[correo] cc [número] cel [número] cita 10");
  });
});

describe("contenido", () => {
  it("ids únicos, temas y guías que existen", () => {
    expect(new Set(PREGUNTAS.map((q) => q.id)).size).toBe(PREGUNTAS.length);
    for (const q of PREGUNTAS) { expect(TEMAS).toContain(q.tema); if (q.guia) expect(GUIAS.map((g) => g.id), q.id).toContain(q.guia); }
  });
  it("los textos que se señalan y los que van entre comillas existen en la aplicación", () => {
    const codigo = execSync("cat $(find src/app src/components src/lib -name '*.ts*' ! -path 'src/lib/ayuda*' ! -path 'src/components/ayuda*')", { maxBuffer: 5e7 }).toString();
    for (const q of PREGUNTAS) {
      const citas = [...q.r.matchAll(/«([^»]+)»/g)].map((m) => m[1]).filter((t) => !AJENAS.has(t));
      for (const t of [...citas, ...(q.ir?.toca ? [q.ir.toca] : [])]) expect(codigo.includes(t), `${q.id}: ${t}`).toBe(true);
    }
  });
  it("dice la verdad sobre los permisos", () => {
    const activas = Object.fromEntries(PREGUNTAS.flatMap((q) => (q.feature ? [[q.feature, true]] : [])));
    const de = (id: string, rol: string, atiende = false) => alcance(PREGUNTAS.find((q) => q.id === id)!, { rol, atiende, activas });
    expect(de("anular-pago", "recepcion")).toBe("sin_permiso");
    expect(de("anular-pago", "admin")).toBe("si");
    expect(de("historia", "admin")).toBe("sin_permiso");
    expect(de("historia", "admin", true)).toBe("si");
    expect(de("abono", "profesional")).toBe("sin_permiso");
    expect(alcance(PREGUNTAS.find((q) => q.id === "rips")!, { rol: "owner", atiende: false, activas: {} })).toBe("apagada");
  });
});

/** Textos de Android, iPhone o de la ventana de impresión: no son de PascalDent. */
const AJENAS = new Set(["Instalar aplicación", "Agregar a la pantalla principal", "Agregar a inicio", "Guardar como PDF"]);
