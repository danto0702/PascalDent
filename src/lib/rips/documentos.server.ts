import "server-only";
import type { Supabase } from "@/lib/pacientes/data.server";
import type { DocumentoRips, LineaRips, PacienteRips } from "./documento";
import type { DocumentoFila } from "./documentos";
import { referenciasVacias, type Referencias } from "./referencias";
import { TABLAS_RIPS, type TablaRips } from "./tablas";

const PAGINA = 1000;

/** Lee todas las filas de una consulta paginada (PostgREST entrega máximo 1.000 por vez). Lanza si falla: nunca se revisa a medias. */
async function todas<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += PAGINA) {
    const { data, error } = await consulta(i, i + PAGINA - 1);
    if (error) throw new Error("No pudimos leer los datos del RIPS.");
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < PAGINA) return out;
  }
}

const trozos = <T,>(x: T[], n = 100): T[][] => Array.from({ length: Math.ceil(x.length / n) }, (_, i) => x.slice(i * n, (i + 1) * n));
const unicos = (x: Array<string | null | undefined>): string[] => [...new Set(x.filter((v): v is string => !!v))];

/** Las tablas de referencia que hacen falta; de las grandes (municipios y CUPS) solo los códigos usados. */
export async function cargarReferencias(supabase: Supabase, municipios: string[], cups: string[]): Promise<Referencias> {
  const refs = referenciasVacias();
  const { data, error } = await supabase.from("rips_ref_tables").select("code, cargada_en");
  if (error) throw new Error("No pudimos leer las tablas del Ministerio.");
  for (const t of data ?? []) if (refs[t.code as TablaRips]) refs[t.code as TablaRips].cargada = !!t.cargada_en;
  type Fila = { codigo: string; nombre: string; activo: boolean; extra: Record<string, string> | null };
  await Promise.all(TABLAS_RIPS.filter((t) => refs[t].cargada).map(async (tabla) => {
    const filtro = tabla === "Municipio" ? municipios : tabla === "CUPSRips" ? cups : null;
    const base = () => supabase.from("rips_ref_values").select("codigo, nombre, activo, extra").eq("table_code", tabla).order("codigo");
    const filas = filtro
      ? (await Promise.all(trozos(filtro).map((c) => todas<Fila>((a, b) => base().in("codigo", c).range(a, b))))).flat()
      : await todas<Fila>((a, b) => base().range(a, b));
    for (const f of filas) refs[tabla].valores.set(f.codigo, { nombre: f.nombre, activo: f.activo, extra: f.extra ?? {} });
  }));
  return refs;
}

export interface DocumentoCargado {
  fila: DocumentoFila;
  doc: DocumentoRips;
  /** Nombre de cada diagnóstico usado. */
  diagnosticos: Record<string, string>;
}

/** Documento con todo lo necesario para mostrarlo, revisarlo y generarlo. La RLS limita a la clínica del usuario. */
export async function cargarDocumento(supabase: Supabase, clinicId: string, id: string): Promise<DocumentoCargado | null> {
  const { data: fila, error } = await supabase.from("rips_documents").select("*, limite_radicacion, dias_restantes").eq("id", id).maybeSingle();
  if (error) throw new Error("No pudimos leer el RIPS.");
  if (!fila) return null;
  const d = fila as unknown as DocumentoFila;
  type Linea = LineaRips & { professional_id: string | null };
  type DocPaciente = { patient_id: string; incapacidad: boolean; tipo_usuario: string | null; registro_siras: string | null };
  const [lineas, docPac, ajustes, sede, profesionales] = await Promise.all([
    todas<Linea>((a, b) => supabase.from("rips_lines").select("*").eq("document_id", id).order("fecha").order("id").range(a, b)),
    todas<DocPaciente>((a, b) => supabase.from("rips_document_patients").select("patient_id, incapacidad, tipo_usuario, registro_siras").eq("document_id", id).order("patient_id").range(a, b)),
    supabase.from("clinic_rips_settings").select("*").maybeSingle(),
    supabase.from("branches").select("name, codigo_habilitacion").eq("id", d.branch_id).maybeSingle(),
    supabase.from("professionals").select("id, tipo_documento, numero_documento").eq("clinic_id", clinicId),
  ]);
  if (ajustes.error || sede.error || profesionales.error) throw new Error("No pudimos leer los datos del RIPS.");
  type Ficha = Omit<PacienteRips, "nombre" | "tipo_usuario" | "incapacidad" | "registro_siras"> & { nombres: string; apellidos: string; tipo_usuario_rips: string | null };
  const fichas = (await Promise.all(trozos(docPac.map((p) => p.patient_id)).map((ids) => todas<Ficha>((a, b) =>
    supabase.from("patients").select("id, nombres, apellidos, tipo_documento, numero_documento, fecha_nacimiento, sexo, municipio_codigo, zona, pais_residencia, pais_origen, tipo_usuario_rips").in("id", ids).order("id").range(a, b))))).flat();

  const s = (ajustes.data ?? {}) as Record<string, string | boolean | null>;
  const texto = (k: string) => (typeof s[k] === "string" ? (s[k] as string) : null);
  const borrador = d.estado === "borrador";
  const prof = new Map((profesionales.data ?? []).map((p) => [p.id as string, p as { tipo_documento: string | null; numero_documento: string | null }]));
  // En borrador, lo que falte en la línea se toma de la configuración y de las fichas (al generar queda copiado).
  const efectivas: LineaRips[] = lineas.map((l) => {
    if (!borrador) return l;
    const consulta = l.tipo === "consulta";
    const f = l.professional_id ? prof.get(l.professional_id) : undefined;
    return {
      ...l,
      tipo_dx: consulta ? l.tipo_dx ?? texto("tipo_diagnostico") : null,
      finalidad: l.finalidad ?? texto(consulta ? "finalidad_consulta" : "finalidad_procedimiento"),
      causa: consulta ? l.causa ?? texto("causa_motivo") : null,
      via: consulta ? null : l.via ?? texto("via_ingreso"),
      modalidad: l.modalidad ?? texto("modalidad_atencion"),
      grupo: l.grupo ?? texto("grupo_servicios"),
      servicio: l.servicio ?? texto("cod_servicio"),
      prof_tipo_doc: l.prof_num_doc ? l.prof_tipo_doc : f?.tipo_documento ?? null,
      prof_num_doc: l.prof_num_doc ?? f?.numero_documento ?? null,
    };
  });
  const pacientes: PacienteRips[] = docPac.flatMap((dp) => {
    const f = fichas.find((x) => x.id === dp.patient_id);
    if (!f) return [];
    return [{
      id: f.id, nombre: `${f.nombres} ${f.apellidos}`, tipo_documento: f.tipo_documento, numero_documento: f.numero_documento,
      fecha_nacimiento: f.fecha_nacimiento, sexo: f.sexo, municipio_codigo: f.municipio_codigo, zona: f.zona,
      pais_residencia: f.pais_residencia, pais_origen: f.pais_origen,
      tipo_usuario: dp.tipo_usuario ?? (borrador ? f.tipo_usuario_rips : null), incapacidad: dp.incapacidad, registro_siras: dp.registro_siras,
    }];
  });

  const codigosDx = unicos(efectivas.flatMap((l) => [l.dx_principal, l.dx_rel1, l.dx_rel2, l.dx_rel3]));
  const [refs, cie, catalogo] = await Promise.all([
    cargarReferencias(supabase, unicos(pacientes.map((p) => p.municipio_codigo)), unicos(efectivas.map((l) => l.cups))),
    codigosDx.length ? supabase.from("cie10_catalog").select("codigo, nombre, aplica_sexo, edad_min, edad_max, activo").in("codigo", codigosDx.slice(0, 500)) : Promise.resolve({ data: [], error: null }),
    supabase.from("cie10_catalog").select("codigo").eq("activo", true).limit(1),
  ]);
  if (cie.error || catalogo.error) throw new Error("No pudimos leer los diagnósticos.");

  return {
    fila: d,
    diagnosticos: Object.fromEntries((cie.data ?? []).map((c) => [c.codigo as string, c.nombre as string])),
    doc: {
      ahora: new Date(),
      clinica: { nit: texto("nit"), factura_electronica: s.factura_electronica !== false, zona_urbana: texto("zona_urbana"), zona_rural: texto("zona_rural") },
      encabezado: {
        num_factura: d.num_factura, fecha_factura: d.fecha_factura, total_factura: d.total_factura, total_moderador: d.total_moderador,
        periodo_desde: d.periodo_desde, periodo_hasta: d.periodo_hasta, cobertura_plan: d.cobertura_plan, modalidad_pago: d.modalidad_pago,
        sede_nombre: (sede.data?.name as string | undefined) ?? "", codigo_habilitacion: (sede.data?.codigo_habilitacion as string | null | undefined) ?? null,
      },
      pacientes,
      lineas: efectivas,
      refs,
      cie10Cargado: !!catalogo.data?.length,
      cie10: new Map((cie.data ?? []).map((c) => [c.codigo as string, c as { aplica_sexo: number | null; edad_min: number | null; edad_max: number | null; activo: boolean }])),
    },
  };
}
