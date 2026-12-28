import { FRASES } from "./frases";
import { PREGUNTAS, type Pregunta } from "./preguntas";
import { porSentido } from "./reglas";

/** Buscador de Pascalia: entiende la pregunta sin enviarla a ningún servicio. Si no está segura, ofrece opciones; si no sabe, lo dice. */

const VACIAS = new Set("alguien darle dar a al algo ante aqui asi aun como con cual cuales cuando cuanto de del desde donde e el ella en entonces era es esa ese eso esta estan este esto estoy favor fue ha hacer haciendo hago han hay he la las le les lo los mas me mi mis muy necesito nos o para pero podria por porfa porque posible puede puedo pues que quien quiero quisiera se ser si sin sobre son soy su sus tambien te tengo tener tiene tu tus un una uno unos y ya yo pascaldent aplicacion app programa sistema software plataforma debo deberia hace saber ver dia dias toca tocaba tocar hoy ayer manana  habia hubo venia vino hice hizo hicieron vez veces otra otro sale salio nada todo toda bien alguna algun aca ahi alla".split(" "));

/** Palabras distintas para lo mismo → una sola. Se aplica después de quitar tildes. */
const grupo = (una: string, varias: string) => Object.fromEntries(varias.split(" ").map((p) => [p, una]));
const IGUALES: Record<string, string> = {
  ...grupo("paciente", "senor senora don dona muchacho muchacha joven nino nina bebe viejito abuelo persona usuaria"),
  ...grupo("mes", "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre mensual"),
  ...grupo("jornada", "lunes martes miercoles jueves viernes sabado sabados domingo domingos semana festivo tarde tardecita madrugada"),
  ...grupo("medicamento", "ibuprofeno acetaminofen amoxicilina naproxeno diclofenaco clindamicina antibiotico analgesico pastilla pastillas remedio droga jarabe enjuague"),
  ...grupo("diente", "cordal cordales colmillo molar incisivo dientes"),
  ...grupo("dinero", "billete billetes plata efectivo pesos lucas"),
  ...grupo("empleado", "empleada empleados trabajador trabajadora ayudante secretaria"),
  turno: "cita", turnos: "cita", cupo: "cita", espacio: "cita", clave: "contrasena", cerrada: "apagada", cerrado: "apagada", password: "contrasena", logo: "logotipo", cliente: "paciente", clientes: "paciente", doctor: "odontologo", doctora: "odontologo", dentista: "odontologo", medico: "odontologo",
  profesional: "odontologo", profesionales: "odontologo", eliminar: "borrar", elimino: "borrar", elimina: "borrar", suprimir: "borrar", cotizacion: "presupuesto", cotizar: "presupuesto", cotizo: "presupuesto", formula: "receta", formular: "receta", formulo: "receta", recetar: "receta", receto: "receta",
  mensaje: "whatsapp", wasap: "whatsapp", wpp: "whatsapp", wsp: "whatsapp", telefono: "celular", movil: "celular", pc: "computador", muela: "diente", muelas: "diente", modificar: "cambiar", modifico: "cambiar", editar: "cambiar", edito: "cambiar", corregir: "cambiar", corrijo: "cambiar",
  registrar: "crear", registro: "crear", agregar: "crear", agrego: "crear", anadir: "crear", ingresar: "crear", mover: "reprogramar", muevo: "reprogramar", aplazar: "reprogramar", aplazo: "reprogramar", cuadrar: "cerrar", cuadro: "cerrar", cierro: "cerrar", cobro: "cobrar", pague: "pago", encuentro: "encontrar", encuentra: "encontrar", compre: "comprar", compro: "comprar", compra: "comprar",
  partido: "futbol", recepcionista: "recepcion", tarifa: "precio", tarifas: "precio", valor: "precio", costo: "precio", mando: "enviar", mandar: "enviar", envio: "enviar", envia: "enviar", olvide: "olvidar", tirilla: "tira", ticket: "recibo", comprobante: "recibo", imprimo: "imprimir", mandarle: "enviar", quito: "quitar",
};

const limpio = (t: string) => plano(t).replace(/[^a-z0-9]+/g, " ").trim();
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

/** Pedazos de tres letras del texto completo: reconocen la forma de la frase aunque cambie una terminación. */
function trozos(t: string): Set<string> {
  const x = ` ${limpio(t)} `, r = new Set<string>();
  for (let i = 0; i < x.length - 2; i++) r.add(x.slice(i, i + 3));
  return r;
}
interface Frase { palabras: string[]; trozos: Set<string> }
const INDICE = PREGUNTAS.map((q) => ({ q, frases: [q.p, ...q.tambien, ...(FRASES[q.id] ?? [])].map((t): Frase => ({ palabras: palabras(t), trozos: trozos(t) })), cuerpo: new Set(palabras(`${q.r} ${q.tema}`)) }));
const TROZOS = new Map<string, number>();
let nFrases = 0;
for (const d of INDICE) for (const f of d.frases) { nFrases++; for (const g of f.trozos) TROZOS.set(g, (TROZOS.get(g) ?? 0) + 1); }
const pesoTrozo = (g: string) => Math.log(1 + nFrases / (TROZOS.get(g) ?? 1));
/** Parecido entre dos conjuntos, de 0 a 1: lo común vale más si es raro. */
function parecido(a: Iterable<string>, b: ReadonlySet<string>, pesoB: number, valor: (x: string) => number): number {
  let comun = 0, pesoA = 0;
  for (const x of a) { const v = valor(x); pesoA += v; if (b.has(x)) comun += v; }
  return pesoA + pesoB ? (2 * comun) / (pesoA + pesoB) : 0;
}
const VOCABULARIO = new Map<string, number>();
for (const d of INDICE) for (const w of new Set([...d.frases.flatMap((f) => f.palabras), ...d.cuerpo])) VOCABULARIO.set(w, (VOCABULARIO.get(w) ?? 0) + 1);
const peso = (w: string) => Math.log(1 + PREGUNTAS.length / (VOCABULARIO.get(w) ?? 0.8));

/** Corrige errores de tecleo contra las palabras que Pascalia conoce. */
const conocida = (w: string) => (VOCABULARIO.has(w) ? w : ([...VOCABULARIO.keys()].find((v) => casiIgual(v, w)) ?? w));

/** cobertura = qué parte de lo escrito entendió Pascalia (0 a 1). sentido = lo que aportó «qué hacer + con qué cosa». */
export interface Resultado { q: Pregunta; puntaje: number; cobertura: number; sentido: number }

export function buscar(texto: string): Resultado[] {
  const ws = new Set(palabras(texto).map(conocida)), ts = trozos(texto), sentidos = porSentido(limpio(texto));
  if (!ws.size && !sentidos.size) return [];
  const total = [...ws].reduce((t, w) => t + peso(w), 0);
  const totalTrozos = [...ts].reduce((t, g) => t + pesoTrozo(g), 0);
  return INDICE.map(({ q, frases, cuerpo }) => {
    const todas = new Set(frases.flatMap((f) => f.palabras));
    const cobertura = total ? [...ws].reduce((t, w) => t + peso(w) * (todas.has(w) ? 1 : cuerpo.has(w) ? 0.4 : 0), 0) / total : 0;
    const frase = Math.max(...frases.map((f) => 0.35 * parecido(f.palabras, ws, total, peso) + 0.25 * parecido(f.trozos, ts, totalTrozos, pesoTrozo)));
    const sentido = sentidos.get(q.id) ?? 0;
    return { q, cobertura, sentido, puntaje: 0.4 * cobertura + frase + 1.2 * sentido };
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
/** Pedidos que no pueden fallar por una palabra: van directo, sin puntaje. El primero que coincida gana. */
const DIRECTAS: ReadonlyArray<[RegExp, string]> = [
  [/((hablar|comunic|contact|escrib|llam|chate|atiend|atend)[a-z]* .*(persona|alguien|humano|asesor|soporte|ustedes|pascaldent|tecnico|equipo de)|\b(soporte|asesor|mesa de ayuda)\b|(servicio|atencion) al (cliente|usuario)|^(por favor )?(ayuda|ayudame|auxilio|necesito ayuda)$|(quien|alguien)( que)?( me)?( pueda| puede)? (me )?(ayud|colabor|atend|atien|expli[cq]|orient)[a-z]*|(numero|telefono|whatsapp|correo) de (pascaldent|soporte|ustedes))/, "persona"],
  [/(cuanto (vale|cuesta|cobran|es|sale)|precio|valor|costo)( [a-z]+){0,3} (programa|aplicacion|app|sistema|plataforma|software|pascaldent|mensualidad|suscripcion|plan)\b(?! de)/, "precio"],
];
const CLINICO = /(que|cual|cuanta) (dosis|antibiotico|medicamento|analgesico|anestesia)|dosis de|(que|como) (le )?(receto|formulo|recetar|formular) (para|a|si|en)|como (se )?(trata|tratar|cura|curar|diagnostic)|que (tratamiento|diagnostico) (es|le|para|tiene)|contraindica|duele|dolor de|sintoma/;

/** Si las dos mejores quedan más cerca que esto, Pascalia pregunta en vez de adivinar. */
const MARGEN = 0.03;

export function responder(texto: string): Respuesta {
  const t = plano(texto).replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();
  if (SALUDO.test(t)) return { tipo: "charla", texto: "¡Hola! Cuéntame qué quieres hacer y te muestro cómo." };
  if (GRACIAS.test(t)) return { tipo: "charla", texto: "¡Con gusto! Aquí estoy para lo que necesites." };
  if (QUIEN.test(t)) return { tipo: "charla", texto: "Soy Pascalia, la asistente de PascalDent. Soy un programa, no una persona. Conozco cómo se usa la aplicación y puedo señalarte dónde tocar. No veo los datos de tus pacientes. Si prefieres una persona, escribe «hablar con una persona»." };
  if (CLINICO.test(t)) return { tipo: "charla", texto: "Eso es una decisión clínica y le corresponde al odontólogo. Yo solo te ayudo a usar PascalDent." };
  const directa = DIRECTAS.find(([x]) => x.test(t));
  if (directa) return { tipo: "respuesta", q: PREGUNTAS.find((q) => q.id === directa[1])!, otras: [] };
  const r = buscar(texto);
  const [a, b] = r;
  if (!a || a.puntaje < 0.36 || a.cobertura < (a.sentido ? 0 : 0.42)) return { tipo: "nada" };
  const otras = r.slice(1, 4).filter((x) => x.puntaje >= Math.max(0.33, a.puntaje * 0.6)).map((x) => x.q);
  if (a.puntaje >= 0.5 && a.cobertura >= (a.sentido ? 0.2 : 0.75) && (!b || a.puntaje - b.puntaje >= MARGEN)) return { tipo: "respuesta", q: a.q, otras: otras.slice(0, 2) };
  return { tipo: "opciones", opciones: [a.q, ...otras] };
}

/** Lo que se guarda de una duda sin respuesta: sin números largos ni correos, para que no viajen datos de pacientes. */
export function limpiarDuda(texto: string): string {
  return texto.replace(/\S+@\S+/g, "[correo]").replace(/\d(?:[\s.\-]?\d){4,}/g, "[número]").replace(/\s+/g, " ").trim().slice(0, 200);
}
