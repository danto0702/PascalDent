/**
 * Textos listos para la evolución. Los generales no afirman hallazgos: cada dato clínico es un espacio «___» que el
 * profesional completa, y la evolución no se puede guardar mientras quede alguno.
 */
export interface NotaEvolucion { formato: "soap" | "libre"; subjetivo: string; objetivo: string; analisis: string; plan_manejo: string; nota_libre: string }
export interface TextoEvolucion extends NotaEvolucion { id: string; titulo: string }

export const MAX_TEXTOS = 40;
const soap = (id: string, titulo: string, subjetivo: string, objetivo: string, analisis: string, plan_manejo: string): TextoEvolucion => ({ id, titulo, formato: "soap", subjetivo, objetivo, analisis, plan_manejo, nota_libre: "" });

export const TEXTOS_GENERALES: TextoEvolucion[] = [
  soap("g-valoracion", "Valoración de primera vez", "Asiste a valoración. Motivo: ___.", "Al examen: ___.", "Impresión: ___.", "Se explica el plan de tratamiento: ___."),
  soap("g-dolor", "Urgencia por dolor", "Consulta por dolor en diente ___, desde hace ___.", "Al examen: ___. Pruebas realizadas: ___.", "Impresión: ___.", "Manejo de hoy: ___. Se indica consultar si el dolor aumenta."),
  soap("g-resina", "Resina", "Asiste para restauración del diente ___.", "Superficies: ___.", "", "Restauración en resina, color ___. Anestesia: ___."),
  soap("g-limpieza", "Limpieza y control", "Asiste a control y limpieza. Refiere: ___.", "Encías: ___. Higiene oral: ___.", "", "Se realiza limpieza y se refuerza la técnica de cepillado. Próximo control: ___."),
  soap("g-extraccion", "Extracción", "Asiste para extracción del diente ___.", "Condición del diente: ___.", "", "Extracción con anestesia ___. Hemostasia: ___. Se explican los cuidados en casa."),
  soap("g-endodoncia", "Sesión de endodoncia", "Asiste a sesión de endodoncia del diente ___. Refiere: ___.", "Al examen: ___.", "", "Hoy se realiza: ___. Obturación provisional: ___. Próxima cita: ___."),
  soap("g-ortodoncia", "Control de ortodoncia", "Asiste a control de ortodoncia. Refiere: ___.", "Estado de la aparatología: ___.", "", "Cambios de hoy: ___. Próximo control: ___."),
  soap("g-posoperatorio", "Control después de un procedimiento", "Asiste a control de ___. Refiere: ___.", "Zona intervenida: ___.", "Evolución: ___.", "Conducta: ___."),
];

const CAMPOS = [["subjetivo", "Subjetivo"], ["objetivo", "Objetivo"], ["analisis", "Análisis"], ["plan_manejo", "Plan"]] as const;
const unir = (a: string, b: string) => (!b ? a : a.trim() ? `${a.trimEnd()}\n${b}` : b);

/** Agrega el texto a lo ya escrito (nunca lo reemplaza) y respeta el formato que se está usando. */
export function aplicarTexto(nota: NotaEvolucion, t: NotaEvolucion): NotaEvolucion {
  if (t.formato === "libre") {
    const vacia = CAMPOS.every(([c]) => !nota[c].trim());
    if (nota.formato === "libre" || vacia) return { ...nota, formato: "libre", nota_libre: unir(nota.nota_libre, t.nota_libre) };
    return { ...nota, subjetivo: unir(nota.subjetivo, t.nota_libre) };
  }
  if (nota.formato === "libre") return { ...nota, nota_libre: unir(nota.nota_libre, CAMPOS.filter(([c]) => t[c]).map(([c, n]) => `${n}: ${t[c]}`).join("\n")) };
  return { ...nota, ...Object.fromEntries(CAMPOS.map(([c]) => [c, unir(nota[c], t[c])])) };
}

const partes = (n: NotaEvolucion) => (n.formato === "libre" ? [n.nota_libre] : CAMPOS.map(([c]) => n[c]));
export const notaVacia = (n: NotaEvolucion) => partes(n).every((x) => !x.trim());
export const espaciosPorLlenar = (n: NotaEvolucion) => partes(n).reduce((s, x) => s + (x.match(/_{3,}/g)?.length ?? 0), 0);

/** Dónde está el primer espacio por llenar, recorriendo los campos en orden. */
export function primerEspacio(textos: string[]): { campo: number; ini: number; fin: number } | null {
  for (const [campo, x] of textos.entries()) {
    const m = /_{3,}/.exec(x);
    if (m) return { campo, ini: m.index, fin: m.index + m[0].length };
  }
  return null;
}

export function validarTexto(titulo: string, n: NotaEvolucion): string | null {
  const t = titulo.trim();
  if (t.length < 2 || t.length > 60) return "Ponle un nombre de 2 a 60 letras.";
  if (n.formato !== "soap" && n.formato !== "libre") return "Elige el formato de la nota.";
  if (notaVacia(n)) return "Escribe primero la nota que quieres guardar como texto listo.";
  if (partes(n).some((x) => x.length > 4000)) return "Cada parte del texto admite hasta 4000 caracteres.";
  return null;
}
