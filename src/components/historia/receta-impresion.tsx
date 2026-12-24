import { fechaHora, soloFecha } from "@/lib/historia/formato";
import type { Membrete } from "@/lib/membrete/membrete";
import { PieMembrete } from "@/components/membrete/membrete";
import type { Receta } from "@/lib/historia/tipos";
import type { PacienteFila } from "@/lib/pacientes/tipos";
import { DatosPacienteImpresion, EncabezadoImpresion } from "./encabezado-impresion";

/** Receta imprimible (CSS print, media carta o carta): encabezado de la clínica, paciente, medicamentos y firma del profesional. */
export function RecetaImpresion({ clinica, paciente, receta, impresoEn }: { clinica: Membrete; paciente: PacienteFila; receta: Receta; impresoEn: string }) {
  return (
    <article className="relative mx-auto max-w-[210mm] bg-superficie p-6 text-tinta print:p-0">
      <EncabezadoImpresion clinica={clinica} titulo="Fórmula médica odontológica" derecha={<>Receta N.º {receta.consecutivo}<br />{soloFecha(receta.created_at)}</>} />
      {receta.anulacion ? (
        <p role="alert" className="mt-3 rounded-md border-2 border-peligro bg-peligro-fondo px-3 py-2 text-lg font-bold text-peligro">
          RECETA ANULADA el {fechaHora(receta.anulacion.created_at)} por {receta.anulacion.autor ?? "Usuario"}. Motivo: {receta.anulacion.motivo}
        </p>
      ) : null}
      <DatosPacienteImpresion paciente={paciente} />
      <p className="mt-2 text-base"><span className="font-semibold">Fecha de la receta: </span><span className="datos">{fechaHora(receta.created_at)}</span></p>
      {receta.diagnostico ? <p className="mt-1 text-base"><span className="font-semibold">Diagnóstico: </span>{receta.diagnostico}</p> : null}

      <h2 className="mt-5 border-b-2 border-marino-900 pb-1 text-xl font-bold text-marino-900">Rp / Medicamentos</h2>
      <ol className="mt-3 grid gap-4">
        {receta.items.map((i, n) => (
          <li key={i.id} className="break-inside-avoid text-base">
            <p className="text-lg font-bold"><span className="datos">{n + 1}.</span> {i.medicamento}{i.presentacion ? <span className="font-normal"> — {i.presentacion}</span> : null}</p>
            <dl className="mt-0.5 grid grid-cols-2 gap-x-6 gap-y-0.5 pl-6 sm:grid-cols-4">
              {([["Dosis", i.dosis], ["Frecuencia", i.frecuencia], ["Vía", i.via], ["Duración", i.duracion]] as const).filter(([, v]) => v).map(([t, v]) => (
                <div key={t}><dt className="text-sm font-semibold text-tinta-suave">{t}</dt><dd>{v}</dd></div>
              ))}
              {i.cantidad ? <div className="col-span-2 sm:col-span-4"><dt className="inline text-sm font-semibold text-tinta-suave">Cantidad total: </dt><dd className="inline font-semibold">{i.cantidad}</dd></div> : null}
            </dl>
            {i.indicaciones ? <p className="justificado mt-0.5 pl-6"><span className="font-semibold">Indicaciones: </span>{i.indicaciones}</p> : null}
          </li>
        ))}
      </ol>
      {receta.indicaciones_generales ? <p className="justificado mt-4 whitespace-pre-line rounded-md border border-linea px-3 py-2 text-base"><span className="font-semibold">Indicaciones generales: </span>{receta.indicaciones_generales}</p> : null}

      <div className="mt-16 w-72 break-inside-avoid border-t-2 border-tinta pt-1 text-base">
        <p className="font-bold">{receta.profesional_nombre ?? "Profesional"}</p>
        <p>Odontólogo(a){receta.profesional_registro ? <> · Registro profesional <span className="datos">{receta.profesional_registro}</span></> : <span className="text-tinta-suave"> · (sin registro profesional en el sistema)</span>}</p>
      </div>
      <PieMembrete m={clinica} className="mt-8">
        Documento generado desde PascalDent el {impresoEn.replace(/\.$/, "")}. Receta N.º {receta.consecutivo}: no se edita; si hay un error se anula y se emite otra.
      </PieMembrete>
    </article>
  );
}
