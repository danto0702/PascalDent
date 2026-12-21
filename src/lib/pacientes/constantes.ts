/** Catálogos y configuración de campos del módulo de pacientes (sin dependencias de servidor: sirve en cliente y servidor). */

export const TIPOS_DOCUMENTO = ["CC", "TI", "CE", "PA", "RC", "PPT", "PEP", "MS", "AS"] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export const TIPO_DOCUMENTO_LABEL: Record<TipoDocumento, string> = {
  CC: "Cédula de ciudadanía",
  TI: "Tarjeta de identidad",
  CE: "Cédula de extranjería",
  PA: "Pasaporte",
  RC: "Registro civil",
  PPT: "Permiso por protección temporal",
  PEP: "Permiso especial de permanencia",
  MS: "Menor sin identificación",
  AS: "Adulto sin identificación",
};

export const SEXOS = ["H", "M", "I"] as const;
export type Sexo = (typeof SEXOS)[number];
export const SEXO_LABEL: Record<Sexo, string> = { H: "Hombre", M: "Mujer", I: "Indeterminado" };

export const ZONAS = ["U", "R"] as const;
export type Zona = (typeof ZONAS)[number];
export const ZONA_LABEL: Record<Zona, string> = { U: "Urbana", R: "Rural" };

export const REGIMENES = ["contributivo", "subsidiado", "especial", "particular"] as const;
export type Regimen = (typeof REGIMENES)[number];
export const REGIMEN_LABEL: Record<Regimen, string> = { contributivo: "Contributivo", subsidiado: "Subsidiado", especial: "Especial", particular: "Particular" };

export const ESTADOS = ["activo", "inactivo"] as const;
export type EstadoPaciente = (typeof ESTADOS)[number];

/** Campos que la clínica puede mostrar u ocultar y volver obligatorios (tabla patient_field_config). */
export const CAMPOS_CONFIG = [
  "documento", "nombres", "apellidos", "fecha_nacimiento", "sexo", "genero", "telefono_movil", "telefono_fijo", "email",
  "direccion", "municipio_codigo", "zona", "eps", "regimen", "ocupacion", "acudiente", "alertas_medicas", "observaciones",
] as const;
export type CampoConfig = (typeof CAMPOS_CONFIG)[number];

export interface ReglaCampo {
  visible: boolean;
  requerido: boolean;
}
export type ConfigCampos = Record<CampoConfig, ReglaCampo>;

/** Obligatorios por defecto: documento, nombres, apellidos y teléfono móvil. */
export const OBLIGATORIOS_POR_DEFECTO: readonly CampoConfig[] = ["documento", "nombres", "apellidos", "telefono_movil"];
/** Siempre visibles y obligatorios: sin ellos no hay paciente. */
export const CAMPOS_FIJOS: readonly CampoConfig[] = ["documento", "nombres", "apellidos"];

export const CAMPO_LABEL: Record<CampoConfig, string> = {
  documento: "Documento",
  nombres: "Nombres",
  apellidos: "Apellidos",
  fecha_nacimiento: "Fecha de nacimiento",
  sexo: "Sexo",
  genero: "Género",
  telefono_movil: "Teléfono móvil",
  telefono_fijo: "Teléfono fijo",
  email: "Correo electrónico",
  direccion: "Dirección",
  municipio_codigo: "Municipio",
  zona: "Zona",
  eps: "EPS",
  regimen: "Régimen",
  ocupacion: "Ocupación",
  acudiente: "Acudiente",
  alertas_medicas: "Alertas médicas",
  observaciones: "Observaciones",
};

export function configPorDefecto(): ConfigCampos {
  return Object.fromEntries(CAMPOS_CONFIG.map((c) => [c, { visible: true, requerido: OBLIGATORIOS_POR_DEFECTO.includes(c) }])) as ConfigCampos;
}

/** Combina las filas de patient_field_config con los valores por defecto; los campos fijos no se pueden ocultar. */
export function resolverConfig(filas: ReadonlyArray<{ campo: string; visible: boolean; requerido: boolean }> | null | undefined): ConfigCampos {
  const config = configPorDefecto();
  for (const f of filas ?? []) {
    if (!(CAMPOS_CONFIG as readonly string[]).includes(f.campo)) continue;
    const campo = f.campo as CampoConfig;
    config[campo] = { visible: f.visible || f.requerido, requerido: f.requerido };
  }
  for (const c of CAMPOS_FIJOS) config[c] = { visible: true, requerido: true };
  return config;
}

/** Datos del paciente tal como se guardan (todo texto, nulo si está vacío). */
export interface PacienteDatos {
  tipo_documento: TipoDocumento;
  numero_documento: string;
  nombres: string;
  apellidos: string;
  fecha_nacimiento: string | null;
  sexo: Sexo | null;
  genero: string | null;
  telefono_movil: string | null;
  telefono_fijo: string | null;
  email: string | null;
  direccion: string | null;
  municipio_codigo: string | null;
  zona: Zona | null;
  eps: string | null;
  regimen: Regimen | null;
  ocupacion: string | null;
  acudiente_nombre: string | null;
  acudiente_telefono: string | null;
  acudiente_parentesco: string | null;
  alertas_medicas: string | null;
  observaciones: string | null;
  consentimiento_datos: boolean;
}

export type CampoPaciente = keyof PacienteDatos;

/** Qué campos de la base controla cada entrada de la configuración. */
export const COLUMNAS_POR_CAMPO: Record<CampoConfig, readonly CampoPaciente[]> = {
  documento: ["tipo_documento", "numero_documento"],
  nombres: ["nombres"],
  apellidos: ["apellidos"],
  fecha_nacimiento: ["fecha_nacimiento"],
  sexo: ["sexo"],
  genero: ["genero"],
  telefono_movil: ["telefono_movil"],
  telefono_fijo: ["telefono_fijo"],
  email: ["email"],
  direccion: ["direccion"],
  municipio_codigo: ["municipio_codigo"],
  zona: ["zona"],
  eps: ["eps"],
  regimen: ["regimen"],
  ocupacion: ["ocupacion"],
  acudiente: ["acudiente_nombre", "acudiente_telefono", "acudiente_parentesco"],
  alertas_medicas: ["alertas_medicas"],
  observaciones: ["observaciones"],
};

export const POLITICA_DATOS_URL = "https://pascalia.lat/politica-de-datos/";
