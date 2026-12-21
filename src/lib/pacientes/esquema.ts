import { z } from "zod";
import { REGIMENES, SEXOS, ZONAS, type CampoConfig, type CampoPaciente, type ConfigCampos, type PacienteDatos } from "./constantes";
import {
  esTipoDocumento, normalizarDocumento, normalizarTelefono, validarDocumento, validarEmail, validarFechaNacimiento,
  validarFijo, validarMovil, validarTelefonoAcudiente,
} from "./validacion";

/** Lo que llega de un formulario o de una fila importada: texto (o nada). El consentimiento es booleano. */
export type EntradaPaciente = Partial<Record<CampoPaciente, string | boolean | null | undefined>>;

/** Lo que se guarda: documento, nombres, apellidos y consentimiento siempre; el resto solo si el campo es visible. */
export type PacienteGuardable = Pick<PacienteDatos, "tipo_documento" | "numero_documento" | "nombres" | "apellidos" | "consentimiento_datos"> &
  Partial<Omit<PacienteDatos, "tipo_documento" | "numero_documento" | "nombres" | "apellidos" | "consentimiento_datos">>;

const TEXTOS: ReadonlyArray<readonly [CampoPaciente, CampoConfig, number, string]> = [
  ["genero", "genero", 60, "Género"],
  ["direccion", "direccion", 200, "Dirección"],
  ["eps", "eps", 120, "EPS"],
  ["ocupacion", "ocupacion", 120, "Ocupación"],
  ["acudiente_nombre", "acudiente", 150, "Nombre del acudiente"],
  ["acudiente_parentesco", "acudiente", 60, "Parentesco"],
  ["alertas_medicas", "alertas_medicas", 2000, "Alertas médicas"],
  ["observaciones", "observaciones", 4000, "Observaciones"],
];

const campoEntrada = z.union([z.string(), z.boolean(), z.null()]).optional();
const forma = z.object(
  Object.fromEntries(
    ([
      "tipo_documento", "numero_documento", "nombres", "apellidos", "fecha_nacimiento", "sexo", "genero", "telefono_movil", "telefono_fijo",
      "email", "direccion", "municipio_codigo", "zona", "eps", "regimen", "ocupacion", "acudiente_nombre", "acudiente_telefono",
      "acudiente_parentesco", "alertas_medicas", "observaciones", "consentimiento_datos",
    ] as const).map((k) => [k, campoEntrada]),
  ) as Record<CampoPaciente, typeof campoEntrada>,
);

const limpiar = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
/** Textos libres (alertas, observaciones) conservan los saltos de línea. */
const limpiarLargo = (v: unknown): string => (typeof v === "string" ? v.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : "");

/**
 * Esquema zod del paciente según la configuración de campos de la clínica.
 * Se usa igual en el formulario, en las Server Actions y en la importación (la validación del servidor nunca se omite).
 */
export function crearEsquemaPaciente(config: ConfigCampos) {
  return forma.transform((v, ctx): PacienteGuardable => {
    const err = (campo: CampoPaciente, message: string) => ctx.issues.push({ code: "custom", message, input: v, path: [campo] });
    const requerido = (c: CampoConfig) => config[c].visible && config[c].requerido;
    const vacio = "Este dato es obligatorio.";

    // Documento
    const tipo = limpiar(v.tipo_documento).toUpperCase();
    const numero = normalizarDocumento(limpiar(v.numero_documento));
    if (!esTipoDocumento(tipo)) err("tipo_documento", "Elige el tipo de documento.");
    else {
      const e = validarDocumento(tipo, numero);
      if (e) err("numero_documento", e);
    }

    const out: Record<string, unknown> = {
      tipo_documento: tipo,
      numero_documento: numero,
      consentimiento_datos: v.consentimiento_datos === true,
    };

    for (const [campo, label] of [["nombres", "los nombres"], ["apellidos", "los apellidos"]] as const) {
      const t = limpiar(v[campo]);
      if (!t) err(campo, `Escribe ${label}.`);
      else if (t.length > 100) err(campo, "Es demasiado largo (máximo 100 caracteres).");
      out[campo] = t;
    }

    const opcional = (campo: CampoPaciente, cfg: CampoConfig, valor: string, validar?: (x: string) => string | null, normalizar?: (x: string) => string) => {
      if (!config[cfg].visible) return;
      if (!valor) {
        if (requerido(cfg)) err(campo, vacio);
        out[campo] = null;
        return;
      }
      const e = validar?.(valor) ?? null;
      if (e) err(campo, e);
      out[campo] = normalizar ? normalizar(valor) : valor;
    };

    opcional("fecha_nacimiento", "fecha_nacimiento", limpiar(v.fecha_nacimiento), (x) => validarFechaNacimiento(x));
    opcional("sexo", "sexo", limpiar(v.sexo).toUpperCase(), (x) => ((SEXOS as readonly string[]).includes(x) ? null : "Elige una opción."));
    opcional("telefono_movil", "telefono_movil", limpiar(v.telefono_movil), validarMovil, normalizarTelefono);
    opcional("telefono_fijo", "telefono_fijo", limpiar(v.telefono_fijo), validarFijo, normalizarTelefono);
    opcional("email", "email", limpiar(v.email), validarEmail, (x) => x.toLowerCase());
    opcional("municipio_codigo", "municipio_codigo", limpiar(v.municipio_codigo), (x) => (/^\d{5}$/.test(x) ? null : "El código DIVIPOLA del municipio tiene 5 dígitos, por ejemplo 11001."));
    opcional("zona", "zona", limpiar(v.zona).toUpperCase(), (x) => ((ZONAS as readonly string[]).includes(x) ? null : "Elige urbana o rural."));
    opcional("regimen", "regimen", limpiar(v.regimen).toLowerCase(), (x) => ((REGIMENES as readonly string[]).includes(x) ? null : "Elige un régimen."));
    opcional("acudiente_telefono", "acudiente", limpiar(v.acudiente_telefono), validarTelefonoAcudiente, normalizarTelefono);

    for (const [campo, cfg, max, label] of TEXTOS) {
      const largo = campo === "alertas_medicas" || campo === "observaciones";
      const t = largo ? limpiarLargo(v[campo]) : limpiar(v[campo]);
      opcional(campo, cfg, t, (x) => (x.length > max ? `${label} es demasiado largo (máximo ${max} caracteres).` : null));
    }
    // El acudiente completo es obligatorio si la clínica lo pide (nombre y teléfono; el parentesco es opcional).
    if (requerido("acudiente") && !out.acudiente_telefono && !ctx.issues.some((i) => i.path?.[0] === "acudiente_telefono")) err("acudiente_telefono", vacio);
    return out as unknown as PacienteGuardable;
  });
}

export type ResultadoValidacion = { ok: true; datos: PacienteGuardable } | { ok: false; errores: Partial<Record<CampoPaciente, string>> };

export function validarPaciente(entrada: EntradaPaciente, config: ConfigCampos): ResultadoValidacion {
  const r = crearEsquemaPaciente(config).safeParse(entrada);
  if (r.success) return { ok: true, datos: r.data };
  const errores: Partial<Record<CampoPaciente, string>> = {};
  for (const i of r.error.issues) {
    const k = i.path[0] as CampoPaciente | undefined;
    if (k && !errores[k]) errores[k] = i.message;
  }
  return { ok: false, errores };
}
