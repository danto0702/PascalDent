/** Quién firma un consentimiento. Sin dependencias de servidor: lo usan la pantalla y la acción. */
export interface DatosFirmante {
  tipo: "paciente" | "representante";
  nombre: string;
  documento: string;
  parentesco?: string | null;
  /** Obligatorio si firma un paciente menor de edad. */
  motivoMenor?: string | null;
}

export interface PacienteQueFirma {
  nombre: string;
  /** Número como se lee, sin el tipo. */
  documento: string;
  menor: boolean;
  acudiente: { nombre: string; parentesco: string } | null;
}

/** Datos con que se abre el formulario para esa persona. El documento del acudiente no está en la ficha: se escribe. */
export function firmanteDe(tipo: DatosFirmante["tipo"], p: PacienteQueFirma): DatosFirmante {
  if (tipo === "paciente") return { tipo, nombre: p.nombre, documento: p.documento, parentesco: "", motivoMenor: "" };
  return { tipo, nombre: p.acudiente?.nombre ?? "", documento: "", parentesco: p.acudiente?.parentesco ?? "", motivoMenor: "" };
}

/** Un menor de edad abre con su representante. */
export const firmanteInicial = (p: PacienteQueFirma): DatosFirmante => firmanteDe(p.menor ? "representante" : "paciente", p);

/** El motivo que se guarda, o el error si falta. Para quien no es menor no se guarda nada. */
export function motivoDeMenor(f: DatosFirmante, menor: boolean): { ok: true; motivo: string | null } | { ok: false; error: string } {
  if (!menor || f.tipo !== "paciente") return { ok: true, motivo: null };
  const motivo = (f.motivoMenor ?? "").trim();
  if (motivo.length < 5) return { ok: false, error: "El paciente es menor de edad: elige «Un representante», o escribe el motivo por el que firma el menor." };
  if (motivo.length > 300) return { ok: false, error: "El motivo admite hasta 300 caracteres." };
  return { ok: true, motivo };
}
