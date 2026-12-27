/** Anamnesis: preguntas en el orden en que se hacen, validación y alertas médicas. */

export interface ItemSiNo {
  si: boolean | null;
  detalle?: string;
}

export const ANTECEDENTES = [
  { clave: "hipertension", etiqueta: "Hipertensión arterial", alerta: "Hipertensión", detalle: "no" },
  { clave: "diabetes", etiqueta: "Diabetes", alerta: "Diabetes", detalle: "opcional" },
  { clave: "cardiopatias", etiqueta: "Enfermedad del corazón", alerta: "Cardiopatía", detalle: "opcional" },
  { clave: "coagulopatias", etiqueta: "Problemas de coagulación o anticoagulantes", alerta: "Coagulopatía / anticoagulantes", detalle: "opcional" },
  { clave: "alergias", etiqueta: "Alergias (medicamentos, anestesia, látex, otras)", alerta: "Alergia", detalle: "obligatorio" },
  { clave: "embarazo", etiqueta: "Embarazo", alerta: "Embarazo", detalle: "opcional" },
  { clave: "vih", etiqueta: "VIH", alerta: "VIH", detalle: "no" },
  { clave: "hepatitis", etiqueta: "Hepatitis", alerta: "Hepatitis", detalle: "opcional" },
  { clave: "epilepsia", etiqueta: "Epilepsia", alerta: "Epilepsia", detalle: "no" },
  { clave: "asma", etiqueta: "Asma", alerta: "Asma", detalle: "no" },
  { clave: "cancer", etiqueta: "Cáncer o radioterapia", alerta: "Cáncer / radioterapia", detalle: "opcional" },
  { clave: "bifosfonatos", etiqueta: "Bifosfonatos", alerta: "Bifosfonatos", detalle: "opcional" },
  { clave: "otros", etiqueta: "Otro antecedente importante", alerta: "Otro", detalle: "obligatorio" },
] as const;
export type ClaveAntecedente = (typeof ANTECEDENTES)[number]["clave"];

export const HABITOS = [
  { clave: "fuma", etiqueta: "Fuma", detalle: "opcional" },
  { clave: "bruxismo", etiqueta: "Aprieta o rechina los dientes (bruxismo)", detalle: "no" },
  { clave: "otros", etiqueta: "Otros hábitos (onicofagia, respirador bucal, succión…)", detalle: "obligatorio" },
] as const;
export type ClaveHabito = (typeof HABITOS)[number]["clave"];

export const ZONAS_EXAMEN = [
  { clave: "labios", etiqueta: "Labios" },
  { clave: "lengua", etiqueta: "Lengua" },
  { clave: "paladar", etiqueta: "Paladar" },
  { clave: "piso_boca", etiqueta: "Piso de boca" },
  { clave: "carrillos", etiqueta: "Carrillos" },
  { clave: "encias", etiqueta: "Encías" },
  { clave: "atm", etiqueta: "ATM (articulación de la mandíbula)" },
  { clave: "ganglios", etiqueta: "Ganglios" },
  { clave: "otros", etiqueta: "Otros" },
] as const;
export type ClaveZona = (typeof ZONAS_EXAMEN)[number]["clave"];

export interface ZonaExamen {
  estado: "normal" | "anormal" | null;
  hallazgo?: string;
}

export const SIGNOS = [
  { clave: "ta", etiqueta: "Tensión arterial", unidad: "mmHg", ayuda: "120/80" },
  { clave: "fc", etiqueta: "Frecuencia cardíaca", unidad: "lpm", min: 20, max: 250 },
  { clave: "fr", etiqueta: "Frecuencia respiratoria", unidad: "rpm", min: 4, max: 80 },
  { clave: "temperatura", etiqueta: "Temperatura", unidad: "°C", min: 30, max: 45 },
  { clave: "peso", etiqueta: "Peso", unidad: "kg", min: 1, max: 400 },
  { clave: "talla", etiqueta: "Talla", unidad: "cm", min: 30, max: 250 },
] as const;
export type ClaveSigno = (typeof SIGNOS)[number]["clave"];

export interface EntradaAnamnesis {
  motivo_consulta: string;
  enfermedad_actual: string;
  antecedentes_medicos: Record<ClaveAntecedente, ItemSiNo>;
  antecedentes_odontologicos: string;
  habitos: Record<ClaveHabito, ItemSiNo>;
  medicamentos: string;
  signos_vitales: Partial<Record<ClaveSigno, string>>;
  examen_estomatologico: Record<ClaveZona, ZonaExamen>;
}

export function anamnesisVacia(): EntradaAnamnesis {
  return {
    motivo_consulta: "",
    enfermedad_actual: "",
    antecedentes_medicos: Object.fromEntries(ANTECEDENTES.map((a) => [a.clave, { si: null, detalle: "" }])) as Record<ClaveAntecedente, ItemSiNo>,
    antecedentes_odontologicos: "",
    habitos: Object.fromEntries(HABITOS.map((h) => [h.clave, { si: null, detalle: "" }])) as Record<ClaveHabito, ItemSiNo>,
    medicamentos: "",
    signos_vitales: {},
    examen_estomatologico: Object.fromEntries(ZONAS_EXAMEN.map((z) => [z.clave, { estado: null, hallazgo: "" }])) as Record<ClaveZona, ZonaExamen>,
  };
}

/** Cuántos puntos faltan por responder en cada lista. */
export function sinResponder(e: EntradaAnamnesis) {
  return {
    antecedentes: ANTECEDENTES.filter((a) => e.antecedentes_medicos[a.clave].si === null).length,
    habitos: HABITOS.filter((h) => e.habitos[h.clave].si === null).length,
    examen: ZONAS_EXAMEN.filter((z) => e.examen_estomatologico[z.clave].estado === null).length,
  };
}

/** «No a todo»: marca No solo en lo que está sin responder. */
export function completarNo(e: EntradaAnamnesis, lista: "antecedentes_medicos" | "habitos"): EntradaAnamnesis {
  return { ...e, [lista]: Object.fromEntries(Object.entries(e[lista]).map(([k, x]) => [k, x.si === null ? { ...x, si: false } : x])) };
}

/** «Todo normal»: marca Normal solo en las zonas sin responder. */
export function completarExamen(e: EntradaAnamnesis): EntradaAnamnesis {
  return { ...e, examen_estomatologico: Object.fromEntries(Object.entries(e.examen_estomatologico).map(([k, x]) => [k, x.estado === null ? { ...x, estado: "normal" as const } : x])) as EntradaAnamnesis["examen_estomatologico"] };
}

/** Fila de anamnesis_versions tal como la usa la interfaz. */
export interface VersionAnamnesis {
  id: string;
  version: number;
  motivo_consulta: string;
  enfermedad_actual: string | null;
  antecedentes_medicos: Record<string, ItemSiNo>;
  antecedentes_odontologicos: string | null;
  habitos: Record<string, ItemSiNo>;
  medicamentos: string | null;
  signos_vitales: Record<string, string | number>;
  examen_estomatologico: Record<string, ZonaExamen>;
  alertas_medicas: string | null;
  created_by: string | null;
  created_at: string;
  autor?: string | null;
}

/** Punto de partida de una versión nueva: la vigente (editar = crear otra versión). */
export function desdeVersion(v: VersionAnamnesis | null): EntradaAnamnesis {
  const base = anamnesisVacia();
  if (!v) return base;
  for (const a of ANTECEDENTES) {
    const x = v.antecedentes_medicos?.[a.clave];
    if (x) base.antecedentes_medicos[a.clave] = { si: x.si ?? null, detalle: x.detalle ?? "" };
  }
  for (const h of HABITOS) {
    const x = v.habitos?.[h.clave];
    if (x) base.habitos[h.clave] = { si: x.si ?? null, detalle: x.detalle ?? "" };
  }
  for (const z of ZONAS_EXAMEN) {
    const x = v.examen_estomatologico?.[z.clave];
    if (x) base.examen_estomatologico[z.clave] = { estado: x.estado ?? null, hallazgo: x.hallazgo ?? "" };
  }
  const signos: Partial<Record<ClaveSigno, string>> = {};
  for (const s of SIGNOS) if (v.signos_vitales?.[s.clave] !== undefined && v.signos_vitales[s.clave] !== "") signos[s.clave] = String(v.signos_vitales[s.clave]);
  return {
    ...base,
    motivo_consulta: v.motivo_consulta ?? "",
    enfermedad_actual: v.enfermedad_actual ?? "",
    antecedentes_odontologicos: v.antecedentes_odontologicos ?? "",
    medicamentos: v.medicamentos ?? "",
    signos_vitales: signos,
  };
}

/** Alertas médicas para la ficha: cada antecedente marcado «Sí» (con su detalle) y bruxismo no cuenta. Máximo 2000 caracteres. */
export function calcularAlertas(antecedentes: Partial<Record<string, ItemSiNo>>): string {
  const partes: string[] = [];
  for (const a of ANTECEDENTES) {
    const x = antecedentes[a.clave];
    if (!x || x.si !== true) continue;
    const detalle = (x.detalle ?? "").trim();
    if (a.clave === "alergias") partes.push(`Alergia: ${detalle}`);
    else if (a.clave === "otros") partes.push(detalle);
    else partes.push(detalle ? `${a.alerta} (${detalle})` : a.alerta);
  }
  return partes.join("; ").slice(0, 2000);
}

export interface ResultadoAnamnesis {
  ok: boolean;
  errores: Record<string, string>;
  /** Datos normalizados, listos para insertar (solo si ok). */
  datos?: {
    motivo_consulta: string;
    enfermedad_actual: string | null;
    antecedentes_medicos: Record<string, { si: boolean; detalle?: string }>;
    antecedentes_odontologicos: string | null;
    habitos: Record<string, { si: boolean; detalle?: string }>;
    medicamentos: string | null;
    signos_vitales: Record<string, string | number>;
    examen_estomatologico: Record<string, { estado: "normal" | "anormal"; hallazgo?: string }>;
    alertas_medicas: string | null;
  };
}

const LIMITE_TEXTO = 4000;
const t = (s: unknown) => (typeof s === "string" ? s.trim() : "");
const vacioANulo = (s: string) => (s === "" ? null : s);

/** Valida y normaliza. Todos los antecedentes y hábitos deben responderse Sí o No; los signos vitales son opcionales. */
export function validarAnamnesis(entrada: EntradaAnamnesis): ResultadoAnamnesis {
  const errores: Record<string, string> = {};
  const motivo = t(entrada.motivo_consulta);
  if (!motivo) errores.motivo_consulta = "Escribe el motivo de la consulta.";
  else if (motivo.length > 2000) errores.motivo_consulta = "Máximo 2000 caracteres.";
  for (const [campo, valor] of [["enfermedad_actual", entrada.enfermedad_actual], ["antecedentes_odontologicos", entrada.antecedentes_odontologicos]] as const) {
    if (t(valor).length > LIMITE_TEXTO) errores[campo] = "Máximo 4000 caracteres.";
  }
  if (t(entrada.medicamentos).length > 2000) errores.medicamentos = "Máximo 2000 caracteres.";

  const antecedentes: Record<string, { si: boolean; detalle?: string }> = {};
  for (const a of ANTECEDENTES) {
    const x = entrada.antecedentes_medicos?.[a.clave];
    if (!x || x.si === null || x.si === undefined) {
      errores[`antecedentes_medicos.${a.clave}`] = "Responde Sí o No.";
      continue;
    }
    const detalle = t(x.detalle);
    if (x.si && a.detalle === "obligatorio" && !detalle) errores[`antecedentes_medicos.${a.clave}`] = a.clave === "alergias" ? "Indica a qué es alérgico." : "Cuéntanos cuál.";
    else if (detalle.length > 500) errores[`antecedentes_medicos.${a.clave}`] = "Máximo 500 caracteres.";
    antecedentes[a.clave] = x.si && detalle ? { si: true, detalle } : { si: x.si };
  }

  const habitos: Record<string, { si: boolean; detalle?: string }> = {};
  for (const h of HABITOS) {
    const x = entrada.habitos?.[h.clave];
    if (!x || x.si === null || x.si === undefined) {
      errores[`habitos.${h.clave}`] = "Responde Sí o No.";
      continue;
    }
    const detalle = t(x.detalle);
    if (x.si && h.detalle === "obligatorio" && !detalle) errores[`habitos.${h.clave}`] = "Cuéntanos cuál.";
    else if (detalle.length > 500) errores[`habitos.${h.clave}`] = "Máximo 500 caracteres.";
    habitos[h.clave] = x.si && detalle ? { si: true, detalle } : { si: x.si };
  }

  const signos: Record<string, string | number> = {};
  for (const s of SIGNOS) {
    const crudo = t(entrada.signos_vitales?.[s.clave]);
    if (!crudo) continue;
    if (s.clave === "ta") {
      const m = /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(crudo);
      if (!m || Number(m[1]) < 40 || Number(m[1]) > 300 || Number(m[2]) < 20 || Number(m[2]) > 200 || Number(m[2]) >= Number(m[1])) errores[`signos_vitales.ta`] = "Usa el formato 120/80.";
      else signos.ta = `${Number(m[1])}/${Number(m[2])}`;
      continue;
    }
    const n = Number(crudo.replace(",", "."));
    if (!Number.isFinite(n) || n < s.min || n > s.max) errores[`signos_vitales.${s.clave}`] = `Debe estar entre ${s.min} y ${s.max} ${s.unidad}.`;
    else signos[s.clave] = n;
  }

  const examen: Record<string, { estado: "normal" | "anormal"; hallazgo?: string }> = {};
  for (const z of ZONAS_EXAMEN) {
    const x = entrada.examen_estomatologico?.[z.clave];
    if (!x || !x.estado) continue;
    const hallazgo = t(x.hallazgo);
    if (x.estado === "anormal" && !hallazgo) errores[`examen_estomatologico.${z.clave}`] = "Describe el hallazgo.";
    else if (hallazgo.length > 1000) errores[`examen_estomatologico.${z.clave}`] = "Máximo 1000 caracteres.";
    examen[z.clave] = hallazgo ? { estado: x.estado, hallazgo } : { estado: x.estado };
  }

  if (Object.keys(errores).length) return { ok: false, errores };
  const alertas = calcularAlertas(antecedentes);
  return {
    ok: true,
    errores,
    datos: {
      motivo_consulta: motivo,
      enfermedad_actual: vacioANulo(t(entrada.enfermedad_actual)),
      antecedentes_medicos: antecedentes,
      antecedentes_odontologicos: vacioANulo(t(entrada.antecedentes_odontologicos)),
      habitos,
      medicamentos: vacioANulo(t(entrada.medicamentos)),
      signos_vitales: signos,
      examen_estomatologico: examen,
      alertas_medicas: vacioANulo(alertas),
    },
  };
}
