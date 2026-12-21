import Image from "next/image";
import { TIPO_DOCUMENTO_LABEL } from "@/lib/pacientes/constantes";
import { documentoLegible, nombreCompleto } from "@/lib/pacientes/formato";
import type { PacienteFila } from "@/lib/pacientes/tipos";
import { calcularEdad } from "@/lib/pacientes/validacion";
import type { EncabezadoClinica } from "@/lib/historia/data.server";

/** Encabezado de los documentos que se imprimen: logo, clínica, sede y título del documento. */
export function EncabezadoImpresion({ clinica, titulo, derecha }: { clinica: EncabezadoClinica; titulo: string; derecha?: React.ReactNode }) {
  return (
    <header className="flex items-center gap-4 border-b border-linea-fuerte pb-3">
      <Image src="/brand/logo-app.png" alt="Logo" width={56} height={56} className="size-14 rounded-[10px]" />
      <div className="flex-1">
        <p className="text-2xl font-bold text-marino-900">{clinica.clinica}</p>
        {clinica.direccion || clinica.telefono ? <p className="text-sm text-tinta-suave">{[clinica.direccion, clinica.telefono ? `Tel. ${clinica.telefono}` : null].filter(Boolean).join(" · ")}</p> : null}
        <p className="text-lg font-semibold text-tinta">{titulo}</p>
      </div>
      {derecha ? <div className="datos text-right text-sm text-tinta-suave">{derecha}</div> : null}
    </header>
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
