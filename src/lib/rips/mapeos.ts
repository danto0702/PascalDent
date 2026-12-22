import type { TipoDocumento } from "@/lib/pacientes/constantes";

/**
 * La ficha del paciente guarda «PPT» y «PEP»; el RIPS los llama «PT» y «PE». Los datos no se cambian: la equivalencia se aplica
 * al generar el RIPS. Los demás tipos se escriben igual.
 */
const DOCUMENTO_RIPS: Partial<Record<TipoDocumento, string>> = { PPT: "PT", PEP: "PE" };

export function tipoDocumentoRips(tipo: TipoDocumento): string {
  return DOCUMENTO_RIPS[tipo] ?? tipo;
}

/** Código de ZonaVersion2 para la zona «U»/«R» de la ficha, según lo que eligió el administrador. null si falta. */
export function zonaRips(zona: "U" | "R" | null | undefined, elegidas: { zona_urbana: string | null; zona_rural: string | null }): string | null {
  return zona === "U" ? elegidas.zona_urbana : zona === "R" ? elegidas.zona_rural : null;
}
