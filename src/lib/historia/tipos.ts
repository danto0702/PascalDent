import type { VersionAnamnesis } from "./anamnesis";
import type { PacienteQueFirma } from "./firmante";
import type { DatosPlantilla } from "./plantilla";
import type { CondicionOdonto, EntradaOdonto } from "./odontograma";
import type { TextoEvolucion } from "./textos";

export type ObjetivoNota = "clinical_records" | "anamnesis_versions" | "odontogram_entries" | "clinical_addenda" | "clinical_evolutions" | "prescriptions" | "patient_consents" | "clinical_images";

export interface NotaAclaratoria {
  id: string;
  target_table: ObjetivoNota;
  target_id: string;
  texto: string;
  created_by: string | null;
  created_at: string;
  autor?: string | null;
}

export interface DiagnosticoEvolucion {
  id: string;
  tipo: "principal" | "relacionado";
  cie10_codigo: string | null;
  descripcion: string;
  orden: number;
}

export interface ProcedimientoEvolucion {
  id: string;
  cups_codigo: string | null;
  descripcion: string;
  diente: number | null;
  cantidad: number;
  observacion: string | null;
  orden: number;
}

export interface Evolucion {
  id: string;
  seq: number;
  formato: "soap" | "libre";
  subjetivo: string | null;
  objetivo: string | null;
  analisis: string | null;
  plan_manejo: string | null;
  nota_libre: string | null;
  profesional_nombre: string | null;
  profesional_registro: string | null;
  created_by: string | null;
  created_at: string;
  diagnosticos: DiagnosticoEvolucion[];
  procedimientos: ProcedimientoEvolucion[];
}

export interface ItemReceta {
  id: string;
  orden: number;
  medicamento: string;
  presentacion: string | null;
  dosis: string | null;
  frecuencia: string | null;
  via: string | null;
  duracion: string | null;
  cantidad: string | null;
  indicaciones: string | null;
}

export interface Anulacion {
  motivo: string;
  created_at: string;
  autor: string | null;
}

export interface Receta {
  id: string;
  consecutivo: number;
  evolution_id: string | null;
  diagnostico: string | null;
  indicaciones_generales: string | null;
  profesional_nombre: string | null;
  profesional_registro: string | null;
  created_at: string;
  items: ItemReceta[];
  anulacion: Anulacion | null;
}

export interface PlantillaConsentimiento {
  id: string;
  codigo: string;
  titulo: string;
  cuerpo: string;
  version: number;
  activo: boolean;
  revision_legal_pendiente: boolean;
}

export interface Consentimiento {
  id: string;
  template_codigo: string;
  template_titulo: string;
  template_version: number;
  firmante_tipo: "paciente" | "representante";
  firmante_nombre: string;
  firmante_documento: string;
  firmante_parentesco: string | null;
  firmante_motivo_menor: string | null;
  firma_profesional_path: string | null;
  profesional_nombre: string | null;
  profesional_registro: string | null;
  documento_hash: string;
  firmado_en: string;
  /** Cómo se firmó: lienzo antiguo, PascalSign en la clínica o PascalSign a distancia (en el celular del paciente). */
  firma_origen: "lienzo" | "pascalsign_presencial" | "pascalsign_remoto";
  pdf_path: string | null;
  pdf_sha256: string | null;
  anulacion: Anulacion | null;
}

export type EstadoEnvioFirma = "enviada" | "firmada" | "importada" | "cancelada" | "vencida";

/** Consentimiento enviado a firmar por PascalSign al celular del paciente (sin los secretos del envío). */
export interface EnvioFirma {
  id: string;
  template_titulo: string;
  firmante_nombre: string;
  firmante_correo: string;
  estado: EstadoEnvioFirma;
  vence_en: string;
  consent_id: string | null;
  estado_revisado_en: string | null;
  created_at: string;
}

/** Qué módulos clínicos están activos para quien consulta (rol permitido y feature encendida). */
export interface ModulosClinicos {
  evoluciones: boolean;
  recetas: boolean;
  consentimientos: boolean;
  /** Radiografías, fotos y documentos. */
  imagenes: boolean;
}

export interface DatosHistoria {
  /** Textos listos de quien está en la sesión, para la evolución. */
  textosEvolucion: TextoEvolucion[];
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
  modulos: ModulosClinicos;
  evoluciones: Evolucion[];
  recetas: Receta[];
  consentimientos: Consentimiento[];
  plantillas: PlantillaConsentimiento[];
  /** El catálogo CIE-10 ya tiene datos: el diagnóstico se elige del catálogo (si no, se escribe libre). */
  cie10ConDatos: boolean;
  /** Dueño o administrador de la clínica: puede editar las plantillas de consentimiento. */
  puedeEditarPlantillas: boolean;
  /** Descripción de cada código CUPS que aparece en la historia (para mostrar código + descripción). */
  cupsDescripciones: Record<string, string>;
  /** Datos con que se arma el texto del consentimiento (vista previa antes de firmar). */
  datosConsentimiento: DatosPlantilla | null;
  /** Para «Quién firma»: nombre, documento, si es menor y su acudiente. */
  pacienteFirma: PacienteQueFirma | null;
  /** Correo y celular del paciente (para enviarle el consentimiento a firmar). */
  contactoPaciente: { email: string | null; telefono: string | null } | null;
  /** El servicio de firma a distancia de PascalSign está configurado en el servidor. */
  firmaRemota: boolean;
  /** Consulta aquí, pero hace firmar en la pestaña «Consentimientos» de la ficha (auxiliar integral). */
  firmaAparte: boolean;
  /** Envíos a firmar por PascalSign (más recientes primero). */
  enviosFirma: EnvioFirma[];
}

export interface OpcionCie10 {
  codigo: string;
  nombre: string;
  es_odontologico: boolean;
  usos: number;
}

export interface OpcionCups {
  codigo: string;
  descripcion: string;
  usos: number;
}

export type ResultadoHistoria<T = object> = ({ ok: true } & T) | { ok: false; error: string; errores?: Record<string, string> };
