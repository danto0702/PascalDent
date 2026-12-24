import { EncabezadoMembrete } from "@/components/membrete/membrete";
import type { Membrete } from "@/lib/membrete/membrete";
import { TIPO_DOCUMENTO_LABEL } from "@/lib/pacientes/constantes";
import { documentoLegible, nombreCompleto } from "@/lib/pacientes/formato";
import type { PacienteFila } from "@/lib/pacientes/tipos";
import { calcularEdad } from "@/lib/pacientes/validacion";

/** Encabezado de los documentos que se imprimen: membrete de la clínica y título del documento. */
export function EncabezadoImpresion({ clinica, titulo, derecha }: { clinica: Membrete; titulo: string; derecha?: React.ReactNode }) {
  return (
    <>
      <EncabezadoMembrete m={clinica} />
      <div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-1 print:flex-nowrap">
        <h1 className="text-xl font-bold text-marino-900">{titulo}</h1>
        {derecha ? <div className="datos text-sm sm:shrink-0 sm:text-right print:shrink-0 print:text-right text-tinta-suave">{derecha}</div> : null}
      </div>
    </>
  );
}

export function DatosPacienteImpresion({ paciente }: { paciente: PacienteFila }) {
  const edad = calcularEdad(paciente.fecha_nacimiento);
  return (
    <section aria-label="Datos del paciente" className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-base">
      <p className="col-span-2 text-xl font-bold">{nombreCompleto(paciente)}</p>
      <p><span className="font-semibold">Documento: </span><span className="datos">{TIPO_DOCUMENTO_LABEL[paciente.tipo_documento]} {documentoLegible(paciente.numero_documento)}</span></p>
      <p><span className="font-semibold">Edad: </span><span className="datos">{edad !== null ? `${edad} años` : "Sin indicar"}</span></p>
      {paciente.eps ? <p><span className="font-semibold">EPS: </span>{paciente.eps}</p> : null}
    </section>
  );
}
