import "server-only";
import { getSessionState } from "@/lib/auth.server";
import { TIPO_DOCUMENTO_LABEL } from "@/lib/pacientes/constantes";
import { obtenerPaciente, type Supabase } from "@/lib/pacientes/data.server";
import { documentoLegible, nombreCompleto } from "@/lib/pacientes/formato";
import { soloFecha } from "./formato";

/** Recepción, el auxiliar integral y el administrador que no atiende hacen firmar consentimientos: eligen al profesional. La base decide (can_reception_sign) y lo repite en cada consulta. */
export interface ContextoRecepcion {
  supabase: Supabase;
  userId: string;
  clinicId: string;
}

export interface ConsentimientoRecepcion {
  id: string;
  template_titulo: string;
  firmante_nombre: string;
  profesional_nombre: string | null;
  firmado_en: string;
  anulado: boolean;
}

export interface DatosRecepcion {
  plantillas: Array<{ id: string; titulo: string; cuerpo: string; revision_legal_pendiente: boolean }>;
  profesionales: Array<{ id: string; nombre: string }>;
  /** Para armar el texto que lee el paciente (falta el profesional, que se elige en pantalla). */
  textos: { paciente: string; documento: string; clinica: string; fecha: string };
  numeroDocumento: string;
  /** Solo los que hizo firmar esta persona. */
  firmados: ConsentimientoRecepcion[];
}

export async function contextoFirmaRecepcion(): Promise<ContextoRecepcion | null> {
  const s = await getSessionState();
  const clinicId = s?.profile?.clinic_id;
  if (!s || !clinicId || !["recepcion", "auxiliar", "admin"].includes(s.profile?.roleCode ?? "")) return null;
  const { data } = await s.supabase.rpc("can_reception_sign");
  return data === true ? { supabase: s.supabase, userId: s.user.id, clinicId } : null;
}

export async function cargarConsentimientosRecepcion(ctx: ContextoRecepcion, patientId: string): Promise<DatosRecepcion | null> {
  const [paciente, plantillas, profesionales, clinica, firmados, anulados] = await Promise.all([
    obtenerPaciente(ctx.supabase, patientId),
    ctx.supabase.from("consent_templates").select("id, titulo, cuerpo, revision_legal_pendiente").eq("activo", true).order("titulo"),
    ctx.supabase.from("professionals").select("id, nombre").eq("activo", true).order("nombre"),
    ctx.supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle(),
    ctx.supabase.from("patient_consents").select("id, template_titulo, firmante_nombre, profesional_nombre, firmado_en").eq("patient_id", patientId).eq("created_by", ctx.userId).order("firmado_en", { ascending: false }).limit(50),
    ctx.supabase.from("consent_voids").select("consent_id").eq("patient_id", patientId),
  ]);
  if (!paciente) return null;
  const nulos = new Set((anulados.data ?? []).map((x) => x.consent_id as string));
  return {
    plantillas: (plantillas.data ?? []) as DatosRecepcion["plantillas"],
    profesionales: (profesionales.data ?? []) as DatosRecepcion["profesionales"],
    textos: {
      paciente: nombreCompleto(paciente),
      documento: `${TIPO_DOCUMENTO_LABEL[paciente.tipo_documento]} ${documentoLegible(paciente.numero_documento)}`,
      clinica: (clinica.data?.name as string | undefined) ?? "la clínica",
      fecha: soloFecha(new Date().toISOString()),
    },
    numeroDocumento: documentoLegible(paciente.numero_documento),
    firmados: ((firmados.data ?? []) as Array<Omit<ConsentimientoRecepcion, "anulado">>).map((c) => ({ ...c, anulado: nulos.has(c.id) })),
  };
}
