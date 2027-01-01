import { TIPOS_DOCUMENTO, type TipoDocumento } from "./constantes";

/** Quita espacios, puntos y guiones y pasa a mayúsculas: «1.020.304-050» → «1020304050». */
export function normalizarDocumento(valor: string): string {
  return valor.replace(/[\s.\-_]/g, "").toUpperCase();
}

interface ReglaDocumento {
  patron: RegExp;
  ayuda: string;
}

/** Formato por tipo (largos aceptados por la RIPS y la práctica en recepción). */
export const REGLAS_DOCUMENTO: Record<TipoDocumento, ReglaDocumento> = {
  CC: { patron: /^\d{6,10}$/, ayuda: "La cédula lleva solo números, entre 6 y 10 dígitos." },
  TI: { patron: /^\d{10,11}$/, ayuda: "La tarjeta de identidad lleva solo números, 10 u 11 dígitos." },
  CE: { patron: /^\d{6,10}$/, ayuda: "La cédula de extranjería lleva solo números, entre 6 y 10 dígitos." },
  PA: { patron: /^[A-Z0-9]{5,16}$/, ayuda: "El pasaporte lleva letras y números, entre 5 y 16 caracteres." },
  RC: { patron: /^\d{7,11}$/, ayuda: "El registro civil lleva solo números, entre 7 y 11 dígitos." },
  PPT: { patron: /^\d{6,10}$/, ayuda: "El permiso por protección temporal lleva solo números, entre 6 y 10 dígitos." },
  PEP: { patron: /^\d{6,15}$/, ayuda: "El permiso especial de permanencia lleva solo números, entre 6 y 15 dígitos." },
  MS: { patron: /^[A-Z0-9]{4,20}$/, ayuda: "Escribe el código asignado, de 4 a 20 letras o números." },
  AS: { patron: /^[A-Z0-9]{4,20}$/, ayuda: "Escribe el código asignado, de 4 a 20 letras o números." },
};

export function esTipoDocumento(valor: unknown): valor is TipoDocumento {
  return typeof valor === "string" && (TIPOS_DOCUMENTO as readonly string[]).includes(valor);
}

/** Devuelve el mensaje de error o null si el número es válido para el tipo (se normaliza antes de comparar). */
export function validarDocumento(tipo: string, numero: string): string | null {
  if (!esTipoDocumento(tipo)) return "Elige el tipo de documento.";
  const n = normalizarDocumento(numero);
  if (!n) return "Escribe el número de documento.";
  const regla = REGLAS_DOCUMENTO[tipo];
  return regla.patron.test(n) ? null : regla.ayuda;
}

/** Solo dígitos; quita el prefijo del país (+57 o 57) cuando sobran dígitos: «+57 300 123 4567» → «3001234567». */
export function normalizarTelefono(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  if (digitos.length === 12 && digitos.startsWith("57")) return digitos.slice(2);
  if (digitos.length === 14 && digitos.startsWith("0057")) return digitos.slice(4);
  return digitos;
}

/** Móvil colombiano: 10 dígitos que empiezan por 3. */
export function validarMovil(valor: string): string | null {
  const t = normalizarTelefono(valor);
  if (!/^3\d{9}$/.test(t)) return "El celular debe tener 10 dígitos y empezar por 3, por ejemplo 300 123 4567.";
  return null;
}

/** Fijo: 7 dígitos (local) o 10 dígitos con indicativo (60 + ciudad + número). */
export function validarFijo(valor: string): string | null {
  const t = normalizarTelefono(valor);
  if (!/^(\d{7}|60\d{8})$/.test(t)) return "El teléfono fijo debe tener 7 dígitos, o 10 con el indicativo (por ejemplo 601 234 5678).";
  return null;
}

/** Acudiente: celular o fijo. */
export function validarTelefonoAcudiente(valor: string): string | null {
  const t = normalizarTelefono(valor);
  return /^(3\d{9}|\d{7}|60\d{8})$/.test(t) ? null : "Escribe un celular de 10 dígitos o un fijo de 7 dígitos.";
}

export function validarEmail(valor: string): string | null {
  const v = valor.trim();
  return v.length <= 200 && /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v) ? null : "Escribe un correo válido, por ejemplo nombre@correo.com.";
}

/** Formatea un celular para mostrarlo: 3001234567 → «300 123 4567». */
export function formatearTelefono(valor: string | null | undefined): string {
  if (!valor) return "";
  if (/^\d{10}$/.test(valor)) return `${valor.slice(0, 3)} ${valor.slice(3, 6)} ${valor.slice(6)}`;
  if (/^\d{7}$/.test(valor)) return `${valor.slice(0, 3)} ${valor.slice(3)}`;
  return valor;
}

/** «yyyy-mm-dd» real, entre 1900 y hoy. Devuelve el error o null. */
export function validarFechaNacimiento(valor: string, hoy: Date = new Date()): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) return "Escribe la fecha como día, mes y año.";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(y, mo - 1, d));
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== mo - 1 || f.getUTCDate() !== d) return "Esa fecha no existe.";
  if (y < 1900) return "La fecha de nacimiento es demasiado antigua.";
  const hoyUtc = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  if (f.getTime() > hoyUtc) return "La fecha de nacimiento no puede ser futura.";
  return null;
}

/** Edad en años cumplidos (null si no hay fecha válida). */
export function calcularEdad(fecha: string | null | undefined, hoy: Date = new Date()): number | null {
  if (!fecha || validarFechaNacimiento(fecha, hoy)) return null;
  const [y, m, d] = fecha.split("-").map(Number);
  let edad = hoy.getFullYear() - y;
  if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) edad -= 1;
  return Math.max(edad, 0);
}

const DOCUMENTOS_DE_MENOR = ["TI", "RC", "MS"];
/** Menor de 18 años hoy en Colombia. Sin fecha de nacimiento, decide el tipo de documento. La base repite esta regla (_consentimiento_menor). */
export function esMenor(p: { fecha_nacimiento?: string | null; tipo_documento?: string | null }, ahora: Date = new Date()): boolean {
  if (!p.fecha_nacimiento) return DOCUMENTOS_DE_MENOR.includes(p.tipo_documento ?? "");
  const hoy = ahora.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  return p.fecha_nacimiento.slice(0, 10) > `${Number(hoy.slice(0, 4)) - 18}${hoy.slice(4)}`;
}
