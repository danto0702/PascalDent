/* eslint-disable @next/next/no-img-element -- las firmas son data URL descargadas del bucket privado; next/image no aplica. */
import { fechaHora } from "@/lib/historia/formato";
import type { EncabezadoClinica } from "@/lib/historia/data.server";
import type { Anulacion } from "@/lib/historia/tipos";
import type { PacienteFila } from "@/lib/pacientes/tipos";
import { DatosPacienteImpresion, EncabezadoImpresion } from "./encabezado-impresion";

export interface ConsentimientoCompleto {
  id: string;
  template_titulo: string;
  template_version: number;
  texto_snapshot: string;
  firmante_tipo: "paciente" | "representante";
  firmante_nombre: string;
  firmante_documento: string;
  firmante_parentesco: string | null;
  profesional_nombre: string | null;
  profesional_registro: string | null;
  documento_hash: string;
  firma_paciente_sha256: string;
  firma_profesional_sha256: string | null;
  firmado_en: string;
  anulacion: Anulacion | null;
}

export interface VerificacionConsentimiento {
  /** El hash guardado coincide con el recalculado desde el texto, las firmas y los datos del firmante. */
  hashOk: boolean;
  /** Las imágenes descargadas del bucket tienen el mismo sha256 que se guardó al firmar. */
  firmasOk: boolean;
}

/** Consentimiento firmado, listo para imprimir o guardar en PDF: texto exacto, firmas, datos del firmante y hash verificable. */
export function ConsentimientoImpresion({ clinica, paciente, c, firmaPaciente, firmaProfesional, verificacion, impresoEn }: {
  clinica: EncabezadoClinica; paciente: PacienteFila; c: ConsentimientoCompleto; firmaPaciente: string | null; firmaProfesional: string | null; verificacion: VerificacionConsentimiento; impresoEn: string;
}) {
  return (
    <article className="mx-auto max-w-[210mm] bg-superficie p-6 text-tinta print:p-0">
      <EncabezadoImpresion clinica={clinica} titulo={c.template_titulo} derecha={<>Firmado el<br />{fechaHora(c.firmado_en)}</>} />
      {c.anulacion ? (
        <p role="alert" className="mt-3 rounded-md border-2 border-peligro bg-peligro-fondo px-3 py-2 text-lg font-bold text-peligro">
          CONSENTIMIENTO ANULADO el {fechaHora(c.anulacion.created_at)} por {c.anulacion.autor ?? "Usuario"}. Motivo: {c.anulacion.motivo}
        </p>
      ) : null}
      <DatosPacienteImpresion paciente={paciente} />

      <section aria-label="Texto firmado" className="mt-5 whitespace-pre-line text-lg leading-relaxed">{c.texto_snapshot}</section>

      <section aria-label="Firmas" className="mt-8 grid break-inside-avoid grid-cols-2 gap-8">
        <div>
          <div className="flex h-32 items-end border-b-2 border-tinta">
            {firmaPaciente ? <img src={firmaPaciente} alt={`Firma de ${c.firmante_nombre}`} className="max-h-32 max-w-full object-contain" /> : <span className="pb-2 text-base text-peligro">No se pudo cargar la imagen de la firma.</span>}
          </div>
          <p className="mt-1 text-base font-bold">{c.firmante_nombre}</p>
          <p className="datos text-base">Documento {c.firmante_documento}</p>
          <p className="text-base text-tinta-suave">{c.firmante_tipo === "representante" ? `Representante del paciente (${c.firmante_parentesco})` : "Paciente"}</p>
        </div>
        {c.firma_profesional_sha256 ? (
          <div>
            <div className="flex h-32 items-end border-b-2 border-tinta">
              {firmaProfesional ? <img src={firmaProfesional} alt={`Firma de ${c.profesional_nombre ?? "profesional"}`} className="max-h-32 max-w-full object-contain" /> : <span className="pb-2 text-base text-peligro">No se pudo cargar la imagen de la firma.</span>}
            </div>
            <p className="mt-1 text-base font-bold">{c.profesional_nombre}</p>
            <p className="text-base text-tinta-suave">Profesional{c.profesional_registro ? <> · Registro <span className="datos">{c.profesional_registro}</span></> : null}</p>
          </div>
        ) : (
          <div>
            <div className="h-32 border-b-2 border-transparent" />
            <p className="mt-1 text-base font-bold">{c.profesional_nombre}</p>
            <p className="text-base text-tinta-suave">Profesional que atendió{c.profesional_registro ? <> · Registro <span className="datos">{c.profesional_registro}</span></> : null}</p>
          </div>
        )}
      </section>

      <section aria-label="Verificación" className="mt-8 break-inside-avoid rounded-md border border-linea-fuerte p-3 text-sm">
        <p className="font-bold">Verificación del documento</p>
        <p className="datos mt-1 break-all">Hash SHA-256: {c.documento_hash}</p>
        <p className="mt-1">{verificacion.hashOk && verificacion.firmasOk ? "Verificado: el texto, las firmas y los datos del firmante coinciden con lo guardado al firmar." : "ATENCIÓN: no se pudo verificar que el documento coincida con lo guardado al firmar."}</p>
        <p className="text-tinta-suave">Versión {c.template_version} del texto. El hash se calcula con el texto exacto, la huella de cada firma, el nombre y documento de quien firma y la hora de la firma.</p>
      </section>
      <footer className="mt-6 border-t border-linea-fuerte pt-2 text-xs text-tinta-suave">
        Documento generado desde PascalDent el {impresoEn}. El consentimiento firmado es inalterable y trazable (Resolución 1995 de 1999): no se edita; si hay un error se anula con motivo.
      </footer>
    </article>
  );
}
