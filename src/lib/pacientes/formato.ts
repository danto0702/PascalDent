import type { PacienteQueFirma } from "@/lib/historia/firmante";
import type { PacienteDatos } from "./constantes";
import { esMenor } from "./validacion";

/** «Pérez Gómez, José Ángel» */
export function nombreLista(p: Pick<PacienteDatos, "nombres" | "apellidos">): string {
  return `${p.apellidos}, ${p.nombres}`;
}

/** «José Ángel Pérez Gómez» */
export function nombreCompleto(p: Pick<PacienteDatos, "nombres" | "apellidos">): string {
  return `${p.nombres} ${p.apellidos}`;
}

/** «1.020.304.050» para cédulas y similares; el resto tal cual. */
export function documentoLegible(numero: string): string {
  return /^\d{7,}$/.test(numero) ? numero.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : numero;
}

/** Lo que necesita «Quién firma» en un consentimiento. */
export function pacienteQueFirma(p: Pick<PacienteDatos, "nombres" | "apellidos" | "numero_documento" | "fecha_nacimiento" | "tipo_documento" | "acudiente_nombre" | "acudiente_parentesco">): PacienteQueFirma {
  return {
    nombre: nombreCompleto(p), documento: documentoLegible(p.numero_documento), menor: esMenor(p),
    acudiente: p.acudiente_nombre ? { nombre: p.acudiente_nombre, parentesco: p.acudiente_parentesco ?? "" } : null,
  };
}
