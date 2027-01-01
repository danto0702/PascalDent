import "server-only";
import { calcularAcceso, calcularModulos, ROLES_PLANTILLAS, type AccesoHistoria } from "./acceso";
import type { VersionAnamnesis } from "./anamnesis";
import type { CondicionOdonto, EntradaOdonto } from "./odontograma";
import type { PacienteQueFirma } from "./firmante";
import type { DatosPlantilla } from "./plantilla";
import { soloFecha } from "./formato";
import { TIPO_DOCUMENTO_LABEL } from "@/lib/pacientes/constantes";
import { documentoLegible, nombreCompleto, pacienteQueFirma } from "@/lib/pacientes/formato";
import { firmaRemotaDisponible } from "@/lib/pascalsign/remoto";
import { MAX_TEXTOS, type TextoEvolucion } from "./textos";
import type { Anulacion, Consentimiento, DatosHistoria, EnvioFirma, Evolucion, NotaAclaratoria, PlantillaConsentimiento, Receta, ModulosClinicos } from "./tipos";
import { getSessionState } from "@/lib/auth.server";
import type { Supabase } from "@/lib/pacientes/data.server";

export interface ContextoHistoria {
  supabase: Supabase;
  userId: string;
  clinicId: string;
  acceso: AccesoHistoria;
  modulos: ModulosClinicos;
  rol: string | null;
}

/** Sesión + clínica + permisos de historia (rol y features). La base de datos vuelve a exigirlos en cada consulta. */
export async function contextoHistoria(): Promise<ContextoHistoria | null> {
  const s = await getSessionState();
  const clinicId = s?.profile?.clinic_id;
  if (!s || !clinicId) return null;
  const { historia_clinica: h = false, odontograma: o = false, evoluciones: ev = false, recetas: rx = false, consentimientos: co = false, imagenes: im = false } = s.activas;
  const rol = s.profile?.roleCode ?? null;
  const atiende = rol === "admin" && s.atiende;
  return {
    supabase: s.supabase, userId: s.user.id, clinicId, rol,
    acceso: calcularAcceso(rol, { historia_clinica: h, odontograma: o }, atiende),
    modulos: calcularModulos(rol, { historia_clinica: h, evoluciones: ev, recetas: rx, consentimientos: co, imagenes: im }, atiende),
  };
}

/** Todo lo de la historia de un paciente (las políticas RLS filtran por clínica, rol y feature). */
export async function cargarHistoria(ctx: ContextoHistoria, patientId: string): Promise<DatosHistoria> {
  const { supabase } = ctx;
  const { data: rec } = await supabase.from("clinical_records").select("id").eq("patient_id", patientId).maybeSingle();
  const recordId = (rec?.id as string | undefined) ?? null;
  const vacio: DatosHistoria = { recordId, versiones: [], entradas: [], notas: [], condiciones: [], cupsConDatos: false, puedeEscribir: ctx.acceso.puedeEscribir, firmaAparte: ctx.rol === "auxiliar", odontograma: ctx.acceso.odontograma,
    modulos: ctx.modulos, evoluciones: [], recetas: [], consentimientos: [], plantillas: [], cie10ConDatos: false,
    puedeEditarPlantillas: ctx.modulos.consentimientos && !!ctx.rol && (ROLES_PLANTILLAS as readonly string[]).includes(ctx.rol), cupsDescripciones: {}, datosConsentimiento: null, pacienteFirma: null, contactoPaciente: null,
    firmaRemota: ctx.modulos.consentimientos && firmaRemotaDisponible(), enviosFirma: [], textosEvolucion: [] };
  if (!recordId) {
    const [plantillas, textosEvolucion] = await Promise.all([cargarPlantillas(ctx), cargarTextosEvolucion(ctx)]);
    return { ...vacio, plantillas, textosEvolucion };
  }

  const [v, e, n, c, cups, evo, dx, proc, rxs, rxItems, rxVoids, cons, consVoids, plantillas, cie, envios, textosEvolucion, contacto] = await Promise.all([
    supabase.from("anamnesis_versions").select("*").eq("record_id", recordId).order("version", { ascending: false }),
    ctx.acceso.odontograma ? supabase.from("odontogram_entries").select("*").eq("record_id", recordId).order("seq", { ascending: false }).limit(5000) : Promise.resolve({ data: [] }),
    supabase.from("clinical_addenda").select("*").eq("record_id", recordId).order("created_at", { ascending: true }),
    ctx.acceso.odontograma ? supabase.from("odontogram_conditions").select("*").order("orden") : Promise.resolve({ data: [] }),
    ctx.acceso.odontograma || ctx.modulos.evoluciones ? supabase.from("cups_catalog").select("codigo", { count: "exact", head: true }).limit(1) : Promise.resolve({ count: 0 }),
    ctx.modulos.evoluciones ? supabase.from("clinical_evolutions").select("*").eq("record_id", recordId).order("seq", { ascending: false }).limit(300) : Promise.resolve({ data: [] }),
    ctx.modulos.evoluciones ? supabase.from("evolution_diagnoses").select("*").eq("patient_id", patientId).order("orden").limit(3000) : Promise.resolve({ data: [] }),
    ctx.modulos.evoluciones ? supabase.from("evolution_procedures").select("*").eq("patient_id", patientId).order("orden").limit(3000) : Promise.resolve({ data: [] }),
    ctx.modulos.recetas ? supabase.from("prescriptions").select("*").eq("patient_id", patientId).order("consecutivo", { ascending: false }).limit(300) : Promise.resolve({ data: [] }),
    ctx.modulos.recetas ? supabase.from("prescription_items").select("*").eq("patient_id", patientId).order("orden").limit(3000) : Promise.resolve({ data: [] }),
    ctx.modulos.recetas ? supabase.from("prescription_voids").select("*").eq("patient_id", patientId) : Promise.resolve({ data: [] }),
    ctx.modulos.consentimientos
      ? supabase.from("patient_consents").select("id, template_codigo, template_titulo, template_version, firmante_tipo, firmante_nombre, firmante_documento, firmante_parentesco, firmante_motivo_menor, firma_profesional_path, profesional_nombre, profesional_registro, documento_hash, firmado_en, firma_origen, pdf_path, pdf_sha256").eq("patient_id", patientId).order("firmado_en", { ascending: false }).limit(300)
      : Promise.resolve({ data: [] }),
    ctx.modulos.consentimientos ? supabase.from("consent_voids").select("*").eq("patient_id", patientId) : Promise.resolve({ data: [] }),
    cargarPlantillas(ctx),
    ctx.modulos.evoluciones ? supabase.from("cie10_catalog").select("codigo", { count: "exact", head: true }).limit(1) : Promise.resolve({ count: 0 }),
    ctx.modulos.consentimientos ? supabase.from("consent_signature_requests").select("id, template_titulo, firmante_nombre, firmante_correo, estado, vence_en, consent_id, estado_revisado_en, created_at").eq("patient_id", patientId).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [] }),
    cargarTextosEvolucion(ctx),
    ctx.modulos.consentimientos ? datosParaConsentimiento(ctx, patientId) : null,
  ]);
  const versiones = (v.data ?? []) as VersionAnamnesis[];
  const entradas = ((e.data ?? []) as EntradaOdonto[]).map((x) => ({ ...x, seq: Number(x.seq) }));
  const notas = (n.data ?? []) as NotaAclaratoria[];

  // Nombres de los autores (los perfiles de la misma clínica son visibles).
  type Fila = Record<string, unknown>;
  const rxVoidRows = (rxVoids.data ?? []) as Fila[];
  const consVoidRows = (consVoids.data ?? []) as Fila[];
  const ids = [...new Set([...versiones, ...entradas, ...notas].map((x) => x.created_by).filter((x): x is string => !!x).concat([...rxVoidRows, ...consVoidRows].map((x) => x.created_by as string | null).filter((x): x is string => !!x)))];
  const procs = (proc.data ?? []) as Fila[];
  // Descripción de cada código CUPS que aparece (para mostrar código + descripción, no solo el código).
  const codigos = [...new Set([...entradas.map((x) => x.cups_codigo), ...procs.map((x) => x.cups_codigo as string | null)].filter((x): x is string => !!x))];
  const [perfiles, descripciones] = await Promise.all([
    ids.length ? supabase.from("profiles").select("user_id, full_name").in("user_id", ids) : { data: [] },
    codigos.length ? supabase.from("cups_catalog").select("codigo, descripcion").in("codigo", codigos) : { data: [] },
  ]);
  const nombres = new Map((perfiles.data ?? []).map((p) => [p.user_id as string, (p.full_name as string | null) ?? "Usuario"]));
  const cupsDescripciones: Record<string, string> = Object.fromEntries((descripciones.data ?? []).map((d) => [d.codigo as string, d.descripcion as string]));
  const autor = (id: string | null) => (id ? (nombres.get(id) ?? "Usuario") : null);
  const anulacionDe = (filas: Fila[], clave: string, id: string): Anulacion | null => {
    const v = filas.find((x) => x[clave] === id);
    return v ? { motivo: v.motivo as string, created_at: v.created_at as string, autor: autor((v.created_by as string | null) ?? null) } : null;
  };
  const dxs = (dx.data ?? []) as Fila[];
  const evoluciones = ((evo.data ?? []) as Fila[]).map((x) => ({
    ...(x as unknown as Evolucion),
    seq: Number(x.seq),
    diagnosticos: dxs.filter((d) => d.evolution_id === x.id) as unknown as Evolucion["diagnosticos"],
    procedimientos: procs.filter((d) => d.evolution_id === x.id) as unknown as Evolucion["procedimientos"],
  }));
  const items = (rxItems.data ?? []) as Fila[];
  const recetas = ((rxs.data ?? []) as Fila[]).map((x) => ({
    ...(x as unknown as Receta),
    items: items.filter((i) => i.prescription_id === x.id) as unknown as Receta["items"],
    anulacion: anulacionDe(rxVoidRows, "prescription_id", x.id as string),
  }));
  const consentimientos = ((cons.data ?? []) as Fila[]).map((x) => ({ ...(x as unknown as Consentimiento), anulacion: anulacionDe(consVoidRows, "consent_id", x.id as string) }));
  return {
    ...vacio, datosConsentimiento: contacto?.plantilla ?? null, pacienteFirma: contacto?.firma ?? null, contactoPaciente: contacto ? { email: contacto.email, telefono: contacto.telefono } : null,
    versiones: versiones.map((x) => ({ ...x, autor: autor(x.created_by) })),
    entradas: entradas.map((x) => ({ ...x, autor: autor(x.created_by) })),
    notas: notas.map((x) => ({ ...x, autor: autor(x.created_by) })),
    condiciones: (c.data ?? []) as CondicionOdonto[],
    cupsConDatos: ((cups as { count?: number | null }).count ?? 0) > 0,
    evoluciones, recetas, consentimientos, plantillas, cupsDescripciones, textosEvolucion,
    enviosFirma: (envios.data ?? []) as EnvioFirma[],
    cie10ConDatos: ((cie as { count?: number | null }).count ?? 0) > 0,
  };
}

/** Los textos listos que guardó quien está en la sesión (la base solo entrega los propios). */
export async function cargarTextosEvolucion(ctx: ContextoHistoria): Promise<TextoEvolucion[]> {
  if (!ctx.modulos.evoluciones || !ctx.acceso.puedeEscribir) return [];
  const { data } = await ctx.supabase.from("evolution_snippets").select("id, titulo, formato, subjetivo, objetivo, analisis, plan_manejo, nota_libre").order("titulo").limit(MAX_TEXTOS);
  return (data ?? []) as TextoEvolucion[];
}

/** Los mismos datos con que la acción de firmar arma el texto del consentimiento (para mostrarlo antes de firmar). */
async function datosParaConsentimiento(ctx: ContextoHistoria, patientId: string): Promise<{ plantilla: DatosPlantilla; firma: PacienteQueFirma; email: string | null; telefono: string | null } | null> {
  const [p, c, u] = await Promise.all([
    ctx.supabase.from("patients").select("nombres, apellidos, tipo_documento, numero_documento, email, telefono_movil, fecha_nacimiento, acudiente_nombre, acudiente_parentesco").eq("id", patientId).maybeSingle(),
    ctx.supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle(),
    ctx.supabase.from("profiles").select("full_name").eq("user_id", ctx.userId).maybeSingle(),
  ]);
  if (!p.data) return null;
  const x = p.data as { nombres: string; apellidos: string; tipo_documento: keyof typeof TIPO_DOCUMENTO_LABEL; numero_documento: string; email: string | null; telefono_movil: string | null; fecha_nacimiento: string | null; acudiente_nombre: string | null; acudiente_parentesco: string | null };
  return { email: x.email, telefono: x.telefono_movil, firma: pacienteQueFirma(x), plantilla: {
    paciente: nombreCompleto(x),
    documento: `${TIPO_DOCUMENTO_LABEL[x.tipo_documento]} ${documentoLegible(x.numero_documento)}`,
    clinica: (c.data?.name as string | undefined) ?? "la clínica",
    profesional: (u.data?.full_name as string | null) ?? "el profesional tratante",
    fecha: soloFecha(new Date().toISOString()),
  } };
}

async function cargarPlantillas(ctx: ContextoHistoria): Promise<PlantillaConsentimiento[]> {
  if (!ctx.modulos.consentimientos) return [];
  const { data } = await ctx.supabase.from("consent_templates").select("id, codigo, titulo, cuerpo, version, activo, revision_legal_pendiente").order("titulo");
  return (data ?? []) as PlantillaConsentimiento[];
}
