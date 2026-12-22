/** Tipos y textos de los documentos RIPS, compartidos entre pantallas y acciones. */
export type EstadoRips = "borrador" | "generado" | "aprobado" | "rechazado" | "anulado";

export const ESTADO_RIPS: Record<EstadoRips, { etiqueta: string; tono: "neutro" | "info" | "exito" | "aviso" | "peligro" }> = {
  borrador: { etiqueta: "Borrador", tono: "neutro" },
  generado: { etiqueta: "Listo para enviar", tono: "info" },
  aprobado: { etiqueta: "Aprobado", tono: "exito" },
  rechazado: { etiqueta: "Rechazado", tono: "peligro" },
  anulado: { etiqueta: "Anulado", tono: "neutro" },
};

export interface DocumentoFila {
  id: string;
  numero: number;
  estado: EstadoRips;
  revision: number;
  branch_id: string;
  agreement_id: string | null;
  convenio_nombre: string | null;
  cobertura_plan: string | null;
  modalidad_pago: string | null;
  num_factura: string;
  fecha_factura: string;
  total_factura: number;
  total_moderador: number;
  periodo_desde: string;
  periodo_hasta: string;
  sha256: string | null;
  generado_en: string | null;
  cuv: string | null;
  respuesta: string | null;
  radicado_en: string | null;
  anulado_motivo: string | null;
  limite_radicacion: string;
  dias_restantes: number;
}

/** Texto del plazo. Solo tiene sentido mientras no esté radicado ni anulado. */
export function textoPlazo(d: Pick<DocumentoFila, "estado" | "radicado_en" | "dias_restantes" | "limite_radicacion">): { texto: string; tono: "neutro" | "exito" | "aviso" | "peligro" } {
  if (d.estado === "anulado") return { texto: "Sin plazo (anulado)", tono: "neutro" };
  if (d.radicado_en) return { texto: "Radicado", tono: "exito" };
  const n = d.dias_restantes;
  if (n < 0) return { texto: `Plazo vencido hace ${-n} ${n === -1 ? "día hábil" : "días hábiles"}`, tono: "peligro" };
  if (n === 0) return { texto: "Hoy es el último día para radicar", tono: "peligro" };
  return { texto: `Quedan ${n} ${n === 1 ? "día hábil" : "días hábiles"}`, tono: n <= 5 ? "aviso" : "neutro" };
}

export interface Encabezado {
  branch_id: string;
  agreement_id?: string | null;
  cobertura_plan: string | null;
  modalidad_pago: string | null;
  num_factura: string;
  fecha_factura: string;
  total_factura: number;
  total_moderador: number;
  periodo_desde: string;
  periodo_hasta: string;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;
export const esUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const esFecha = (v: unknown): v is string => typeof v === "string" && FECHA.test(v) && !Number.isNaN(Date.parse(v));

export function validarEncabezado(x: unknown): { ok: true; datos: Encabezado } | { ok: false; error: string } {
  const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const falla = (error: string) => ({ ok: false as const, error });
  const t = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const num = t(r.num_factura);
  if (!num || num.length > 30 || /\s/.test(num)) return falla("Escribe el número de la factura, sin espacios (hasta 30 caracteres).");
  if (!esFecha(r.fecha_factura)) return falla("Escribe la fecha de la factura.");
  if (!esFecha(r.periodo_desde) || !esFecha(r.periodo_hasta) || r.periodo_hasta < r.periodo_desde) return falla("Revisa el periodo de la factura.");
  if (Date.parse(r.periodo_hasta) - Date.parse(r.periodo_desde) > 366 * 86_400_000) return falla("El periodo no puede pasar de un año.");
  const valores = [r.total_factura, r.total_moderador ?? 0].map((v) => (typeof v === "number" ? v : /^\d+$/.test(t(v).replace(/[.$\s]/g, "")) ? Number(t(v).replace(/[.$\s]/g, "")) : NaN));
  if (valores.some((v) => !Number.isInteger(v) || v < 0 || v > 1e11)) return falla("Escribe los valores en pesos, sin decimales.");
  if (!esUuid(r.branch_id)) return falla("Elige la sede.");
  const codigo = (v: unknown) => (t(v) && t(v).length <= 40 ? t(v) : null);
  return {
    ok: true,
    datos: {
      branch_id: r.branch_id, agreement_id: esUuid(r.agreement_id) ? r.agreement_id : null, cobertura_plan: codigo(r.cobertura_plan),
      modalidad_pago: codigo(r.modalidad_pago), num_factura: num, fecha_factura: r.fecha_factura, total_factura: valores[0], total_moderador: valores[1],
      periodo_desde: r.periodo_desde, periodo_hasta: r.periodo_hasta,
    },
  };
}

/** Mensaje en español sencillo para un error de las funciones de RIPS. */
export function mensajeDocumento(e: { code?: string; hint?: string; message?: string }): string {
  const porPista: Record<string, string> = {
    modulo_apagado: "RIPS no está activo para tu usuario. Pídele a tu administrador que lo active.",
    solo_admin: "Solo el dueño o un administrador de la clínica maneja los RIPS.",
    codigo_rips: "Un código elegido ya no está activo en la tabla del Ministerio. Actualiza la página y elige otro.",
    sin_factura: "Los RIPS sin factura electrónica todavía no están disponibles.",
    sin_atenciones: "Elige entre 1 y 500 atenciones.",
    sede: "Elige la sede.",
    ya_incluida: "Una de las atenciones ya está en otro RIPS. Actualiza la lista.",
    otros_servicios: "Una atención tiene un código de «otros servicios», que todavía no se puede reportar. Quítala de la selección.",
    no_existe: "No encontramos ese registro. Actualiza la página.",
    transicion_invalida: "El RIPS cambió de estado. Actualiza la página.",
    rips_congelado: "Este RIPS ya está generado y no se puede cambiar. Vuélvelo a borrador.",
    revision_cambiada: "Alguien cambió este RIPS mientras se revisaba. Actualiza la página y genera de nuevo.",
    cuv_invalido: "El CUV no parece completo. Cópialo entero, sin espacios.",
    sin_respuesta: "Pega el CUV o lo que respondió el Ministerio.",
    ya_radicado: "Ya estaba marcado como radicado.",
    motivo_requerido: "Escribe el motivo (mínimo 5 letras).",
    periodo_invalido: "Revisa el periodo.",
  };
  if (e.hint && porPista[e.hint]) return porPista[e.hint];
  if (e.code === "23505") return e.message?.includes("ripsdoc_factura") ? "Ya hay un RIPS para esa factura." : "Una de las atenciones ya está en otro RIPS. Actualiza la lista.";
  if (e.code === "42501") return porPista.solo_admin;
  if (e.code === "23514" || e.code === "22P02") return "Revisa los datos: hay un valor que no es válido.";
  return "No pudimos guardar. Intenta de nuevo.";
}
