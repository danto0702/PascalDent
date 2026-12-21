import type { VersionAnamnesis } from "./anamnesis";
import type { CondicionOdonto, EntradaOdonto } from "./odontograma";

export type ObjetivoNota = "clinical_records" | "anamnesis_versions" | "odontogram_entries" | "clinical_addenda";

export interface NotaAclaratoria {
  id: string;
  target_table: ObjetivoNota;
  target_id: string;
  texto: string;
  created_by: string | null;
  created_at: string;
  autor?: string | null;
}

export interface DatosHistoria {
  recordId: string | null;
  /** De la más reciente a la más antigua. */
  versiones: VersionAnamnesis[];
  entradas: EntradaOdonto[];
  notas: NotaAclaratoria[];
  condiciones: CondicionOdonto[];
  /** El catálogo CUPS ya tiene datos: el código es obligatorio en «tratamiento realizado». */
  cupsConDatos: boolean;
  puedeEscribir: boolean;
  odontograma: boolean;
}

export interface OpcionCups {
  codigo: string;
  descripcion: string;
  usos: number;
}

export type ResultadoHistoria<T = object> = ({ ok: true } & T) | { ok: false; error: string; errores?: Record<string, string> };
