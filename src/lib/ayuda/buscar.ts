import { PREGUNTAS, type Pregunta } from "./preguntas";

/** Buscador de Pascalia: entiende la pregunta sin enviarla a ningún servicio. Si no está segura, ofrece opciones; si no sabe, lo dice. */

const VACIAS = new Set("alguien darle dar a al algo ante aqui asi aun como con cual cuales cuando cuanto de del desde donde e el ella en entonces era es esa ese eso esta estan este esto estoy favor fue ha hacer haciendo hago han hay he la las le les lo los mas me mi mis muy necesito nos o para pero podria por porfa porque posible puede puedo pues que quien quiero quisiera se ser si sin sobre son soy su sus tambien te tengo tener tiene tu tus un una uno unos y ya yo pascaldent aplicacion app programa sistema software plataforma debo deberia hace saber ver".split(" "));

/** Palabras distintas para lo mismo → una sola. Se aplica después de quitar tildes. */
const IGUALES: Record<string, string> = {
  turno: "cita", turnos: "cita", plata: "dinero", efectivo: "dinero", clave: "contrasena", cerrada: "apagada", cerrado: "apagada", password: "contrasena", logo: "logotipo", cliente: "paciente", clientes: "paciente", doctor: "odontologo", doctora: "odontologo", dentista: "odontologo", medico: "odontologo",
  profesional: "odontologo", profesionales: "odontologo", eliminar: "borrar", elimino: "borrar", elimina: "borrar", suprimir: "borrar", cotizacion: "presupuesto", cotizar: "presupuesto", cotizo: "presupuesto", formula: "receta", formular: "receta", formulo: "receta", recetar: "receta", receto: "receta",
  mensaje: "whatsapp", wasap: "whatsapp", wpp: "whatsapp", wsp: "whatsapp", telefono: "celular", movil: "celular", pc: "computador", muela: "diente", muelas: "diente", modificar: "cambiar", modifico: "cambiar", editar: "cambiar", edito: "cambiar", corregir: "cambiar", corrijo: "cambiar",
  registrar: "crear", registro: "crear", agregar: "crear", agrego: "crear", anadir: "crear", ingresar: "crear", mover: "reprogramar", muevo: "reprogramar", aplazar: "reprogramar", aplazo: "reprogramar", cuadrar: "cerrar", cuadro: "cerrar", cierro: "cerrar", cobro: "cobrar", pague: "pago", encuentro: "encontrar", encuentra: "encontrar", compre: "comprar", compro: "comprar", compra: "comprar",
  secretaria: "recepcion", recepcionista: "recepcion", tarifa: "precio", tarifas: "precio", valor: "precio", costo: "precio", mando: "enviar", mandar: "enviar", envio: "enviar", envia: "enviar", olvide: "olvidar", tirilla: "tira", ticket: "recibo", comprobante: "recibo", imprimo: "imprimir", mandarle: "enviar", quito: "quitar",
};

const plano = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Raíz aproximada: «agendar», «agendo» y «agendé» quedan iguales. */
function raiz(p: string): string {
  if (p.length < 5) return p.length === 4 ? p.replace(/[aeo]s?$/, "") : p;
  const r = p.replace(/(andole|arle|arlo|arla|arme|erlo|erle|irlo)s?$/, "").replace(/(aciones|acion|amiento|amientos|iendo|ando|adas|ados|idos|idas|ada|ado|ido|ida|aron|ieron|amos|emos|ar|er|ir|es|os|as|an|en|o|a|e|s|i)$/, "");
  return r.length >= 3 ? r : p;
}

export function palabras(texto: string): string[] {
  return [...new Set(plano(texto).split(/[^a-z0-9]+/).filter((p) => p.length > 1 && !VACIAS.has(p)).map((p) => raiz(IGUALES[p] ?? p)))];
}

/** ¿Difieren en una sola letra? (cambiada, de más, de menos o dos invertidas) */
export function casiIgual(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

const INDICE = PREGUNTAS.map((q) => ({ q, frases: [q.p, ...q.tambien].map(palabras), cuerpo: new Set(palabras(`${q.r} ${q.tema}`)) }));
const VOCABULARIO = new Map<string, number>();
for (const d of INDICE) for (const w of new Set([...d.frases.flat(), ...d.cuerpo])) VOCABULARIO.set(w, (VOCABULARIO.get(w) ?? 0) + 1);
const peso = (w: string) => Math.log(1 + PREGUNTAS.length / (VOCABULARIO.get(w) ?? 0.8));

/** Corrige errores de tecleo contra las palabras que Pascalia conoce. */
const conocida = (w: string) => (VOCABULARIO.has(w) ? w : ([...VOCABULARIO.keys()].find((v) => casiIgual(v, w)) ?? w));

/** cobertura = qué parte de lo escrito entendió Pascalia (0 a 1). */
export interface Resultado { q: Pregunta; puntaje: number; cobertura: number }

export function buscar(texto: string): Resultado[] {
  const ws = [...new Set(palabras(texto).map(conocida))];
  if (!ws.length) return [];
  const total = ws.reduce((t, w) => t + peso(w), 0);
  return INDICE.map(({ q, frases, cuerpo }) => {
    const todas = new Set(frases.flat());
    const cobertura = ws.reduce((t, w) => t + peso(w) * (todas.has(w) ? 1 : cuerpo.has(w) ? 0.4 : 0), 0) / total;
    const frase = Math.max(...frases.map((f) => {
      const comun = f.filter((w) => ws.includes(w)).reduce((t, w) => t + peso(w), 0);
      return (2 * comun) / (total + f.reduce((t, w) => t + peso(w), 0));
    }));
    return { q, cobertura, puntaje: 0.5 * cobertura + 0.5 * frase };
  }).filter((r) => r.puntaje > 0.2).sort((a, b) => b.puntaje - a.puntaje);
}

export type Respuesta =
  | { tipo: "respuesta"; q: Pregunta; otras: Pregunta[] }
  | { tipo: "opciones"; opciones: Pregunta[] }
  | { tipo: "charla"; texto: string }
  | { tipo: "nada" };

const SALUDO = /^(hola+|buen[oa]s?( dias| tardes| noches)?|hey|que tal|saludos)( pascalia)?$/;
const GRACIAS = /^(muchas |mil )?(gracias|graciass*|ok|okey|listo|perfecto|vale|genial|excelente|super)( pascalia| gracias)?$/;
const QUIEN = /(quien eres|como te llamas|eres un robot|eres (una )?persona|que (puedes|sabes) hacer|en que (me )?ayudas)/;
const CLINICO = /(que|cual|cuanta) (dosis|antibiotico|medicamento|analgesico|anestesia)|dosis de|(que|como) (le )?(receto|formulo|recetar|formular) (para|a|si|en)|como (se )?(trata|tratar|cura|curar|diagnostic)|que (tratamiento|diagnostico) (es|le|para|tiene)|contraindica|duele|dolor de|sintoma/;

export function responder(texto: string): Respuesta {
  const t = plano(texto).replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();
  if (SALUDO.test(t)) return { tipo: "charla", texto: "¡Hola! Cuéntame qué quieres hacer y te muestro cómo." };
  if (GRACIAS.test(t)) return { tipo: "charla", texto: "¡Con gusto! Aquí estoy para lo que necesites." };
  if (QUIEN.test(t)) return { tipo: "charla", texto: "Soy Pascalia, la asistente de PascalDent. Soy un programa, no una persona. Conozco cómo se usa la aplicación y puedo señalarte dónde tocar. No veo los datos de tus pacientes." };
  if (CLINICO.test(t)) return { tipo: "charla", texto: "Eso es una decisión clínica y le corresponde al odontólogo. Yo solo te ayudo a usar PascalDent." };
  const r = buscar(texto);
  if (!r.length || r[0].puntaje < 0.32 || r[0].cobertura < 0.45) return { tipo: "nada" };
  const segura = r[0].puntaje >= 0.5 && (r.length === 1 || r[0].puntaje - r[1].puntaje >= 0.06 || r[0].puntaje >= 0.8);
  return segura ? { tipo: "respuesta", q: r[0].q, otras: r.slice(1, 3).filter((x) => x.puntaje >= Math.max(0.45, r[0].puntaje * 0.6)).map((x) => x.q) } : { tipo: "opciones", opciones: r.slice(0, 4).filter((x) => x.puntaje >= Math.max(0.28, r[0].puntaje * 0.55)).map((x) => x.q) };
}

/** Lo que se guarda de una duda sin respuesta: sin números largos ni correos, para que no viajen datos de pacientes. */
export function limpiarDuda(texto: string): string {
  return texto.replace(/\S+@\S+/g, "[correo]").replace(/\d(?:[\s.\-]?\d){4,}/g, "[número]").replace(/\s+/g, " ").trim().slice(0, 200);
}
