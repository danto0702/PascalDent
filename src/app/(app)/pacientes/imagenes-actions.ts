"use server";

import { fechaEnZona } from "@/lib/agenda/tiempo";
import { contextoHistoria, type ContextoHistoria } from "@/lib/historia/data.server";
import { validarMotivo } from "@/lib/historia/entrada";
import { validarArchivos, validarDatosImagen, type ArchivoSubido, type DatosImagen, type ImagenHistoria } from "@/lib/historia/imagenes";
import { cargarImagenes } from "@/lib/historia/imagenes.server";
import type { ResultadoHistoria } from "@/lib/historia/tipos";

// La base decide: RLS (clínica, rol y función), que el archivo exista y sea de quien lo registra, y que nada se edite ni se borre.

const SIN_PERMISO = "No tienes permiso para ver o agregar imágenes de este paciente.";
const UUID = /^[0-9a-f-]{36}$/i;
type Respuesta = Promise<ResultadoHistoria<{ imagenes: ImagenHistoria[]; carpeta: string }>>;

/** Sube quien puede ver la historia, también el asistente y el auxiliar. Anular es de quien la escribe. */
async function contexto(patientId: string, anular = false): Promise<ContextoHistoria | string> {
  if (!UUID.test(patientId)) return "Paciente no válido.";
  const ctx = await contextoHistoria();
  if (!ctx) return "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";
  return ctx.modulos.imagenes && (!anular || ctx.acceso.puedeEscribir) ? ctx : SIN_PERMISO;
}

async function lista(ctx: ContextoHistoria, patientId: string): Respuesta {
  try {
    return { ok: true, imagenes: await cargarImagenes(ctx, patientId), carpeta: `${ctx.clinicId}/${patientId}` };
  } catch {
    return { ok: false, error: "No pudimos cargar las imágenes. Intenta de nuevo." };
  }
}

export async function verImagenes(patientId: string): Respuesta {
  const ctx = await contexto(patientId);
  return typeof ctx === "string" ? { ok: false, error: ctx } : lista(ctx, patientId);
}

/** Registra en la historia los archivos que el navegador acaba de subir. Repetirlo no duplica: el id del archivo es el de la imagen. */
export async function registrarImagenes(patientId: string, archivos: ArchivoSubido[], datos: DatosImagen): Respuesta {
  const ctx = await contexto(patientId);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const falla = validarArchivos(archivos) ?? validarDatosImagen(datos, fechaEnZona(new Date().toISOString(), "America/Bogota"));
  if (falla) return { ok: false, error: falla };
  const { data: rid } = await ctx.supabase.rpc("open_record_for_images", { p_patient: patientId });
  if (!rid) return { ok: false, error: "No pudimos abrir la historia clínica." };
  const { data: ya } = await ctx.supabase.from("clinical_images").select("id").eq("patient_id", patientId).in("id", archivos.map((a) => a.id));
  const nuevos = archivos.filter((a) => !ya?.some((y) => y.id === a.id));
  if (nuevos.length) {
    const { error } = await ctx.supabase.from("clinical_images").insert(nuevos.map((a) => ({
      id: a.id, clinic_id: ctx.clinicId, patient_id: patientId, record_id: rid, tipo: datos.tipo, fecha: datos.fecha, diente: datos.diente, descripcion: datos.descripcion.trim() || null, extension: a.extension,
    })));
    if (error) {
      return { ok: false, error: error.hint === "tope_imagenes" ? "Este paciente llegó al máximo de 500 imágenes."
        : error.hint === "sin_archivo" ? "Un archivo no terminó de subir. Toca «Guardar» otra vez."
        : error.code === "42501" ? SIN_PERMISO : "No pudimos guardar las imágenes. Toca «Guardar» otra vez." };
    }
  }
  return lista(ctx, patientId);
}

/** «Anular» no borra: la imagen queda marcada, con el motivo y quién la anuló. */
export async function anularImagen(patientId: string, imagenId: string, motivo: string): Respuesta {
  const ctx = await contexto(patientId, true);
  if (typeof ctx === "string") return { ok: false, error: ctx };
  const falla = validarMotivo(motivo);
  if (falla) return { ok: false, error: falla };
  if (!UUID.test(imagenId)) return { ok: false, error: "Imagen no válida." };
  const { error } = await ctx.supabase.from("clinical_image_voids").insert({ clinic_id: ctx.clinicId, patient_id: patientId, image_id: imagenId, motivo: motivo.trim() });
  if (error && error.code !== "23505") return { ok: false, error: error.code === "42501" ? SIN_PERMISO : "No pudimos anular la imagen. Intenta de nuevo." };
  return lista(ctx, patientId);
}
