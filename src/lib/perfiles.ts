/** Qué puede hacer cada rol, en palabras de la clínica. Se muestra al elegirlo y en Ayuda. Los permisos reales los decide la base de datos. */
export interface Perfil {
  resumen: string;
  puede: readonly string[];
  noPuede: readonly string[];
}

const HISTORIA_SI = "Historia clínica completa: odontograma, evoluciones, imágenes, recetas y consentimientos";

const PERFILES: Record<string, Perfil> = {
  owner: {
    resumen: "Es el responsable de la clínica. Entra a todo.",
    puede: [HISTORIA_SI, "Agenda, pacientes, presupuestos y cobros", "Anular pagos, confirmar transferencias y ver todas las cajas", "Reportes, RIPS y configuración", "Decidir si un administrador atiende pacientes"],
    noPuede: ["Crear usuarios o cambiar roles: eso lo hace PascalDent"],
  },
  admin: {
    resumen: "Maneja la operación y el dinero de la clínica.",
    puede: ["Agenda, pacientes, presupuestos y cobros", "Anular pagos, confirmar transferencias y ver todas las cajas", "Reportes, RIPS y configuración", "Hacer firmar consentimientos"],
    noPuede: ["Ver la historia clínica, salvo que también atienda pacientes", "Crear usuarios o cambiar roles"],
  },
  profesional: {
    resumen: "Odontólogo que atiende. Tiene su columna en la agenda.",
    puede: ["Agenda y pacientes", HISTORIA_SI, "Hacer presupuestos y marcar tratamientos realizados", "Ver el estado de cuenta del paciente"],
    noPuede: ["Recibir pagos ni abrir caja", "Reportes ni configuración"],
  },
  auxiliar: {
    resumen: "Recepción, caja y apoyo en consulta, en un solo usuario.",
    puede: ["Agenda, pacientes y recordatorios", "Hacer presupuestos, recibir abonos y cerrar su caja", "Consultar la historia clínica y subir radiografías y fotos", "Hacer firmar consentimientos al paciente"],
    noPuede: ["Escribir ni firmar la historia clínica, ni anular imágenes", "Anular pagos ni confirmar transferencias", "Reportes ni configuración"],
  },
  recepcion: {
    resumen: "Recibe a los pacientes, agenda y cobra.",
    puede: ["Agenda, pacientes y recordatorios", "Hacer presupuestos, recibir abonos y cerrar su caja", "Hacer firmar consentimientos al paciente"],
    noPuede: ["Ver la historia clínica", "Anular pagos ni confirmar transferencias", "Reportes ni configuración"],
  },
  asistente: {
    resumen: "Apoya al odontólogo en la consulta.",
    puede: ["Agenda, pacientes y recordatorios", "Consultar la historia clínica y subir radiografías y fotos"],
    noPuede: ["Escribir ni firmar la historia clínica, ni anular imágenes", "Presupuestos, cobros ni caja", "Reportes ni configuración"],
  },
  caja: {
    resumen: "Solo dinero: recibe, confirma y cuadra.",
    puede: ["Recibir abonos y confirmar transferencias", "Ver todas las cajas y el reporte de recaudo", "Consultar pacientes y presupuestos"],
    noPuede: ["Ver la agenda ni la historia clínica", "Anular pagos", "Configuración"],
  },
};

const ORDEN = ["owner", "admin", "profesional", "auxiliar", "recepcion", "asistente", "caja"];

/** El administrador que atiende sí entra a la historia: la descripción cambia con el interruptor. */
export function perfilDe(codigo: string, atiende = false): Perfil | null {
  const p = PERFILES[codigo];
  if (!p) return null;
  if (!atiende || !puedeAtender(codigo)) return p;
  if (codigo === "owner") return { ...p, puede: ["Su propia columna en la agenda, para darle citas", ...p.puede] };
  return { ...p, puede: ["Su propia columna en la agenda, para darle citas", HISTORIA_SI, ...p.puede.filter((x) => !x.startsWith("Hacer firmar"))], noPuede: p.noPuede.filter((x) => !x.startsWith("Ver la historia")) };
}

/** Roles donde «También atiende pacientes» se elige. El profesional siempre atiende; los demás, nunca (espejo de set_user_profile). */
export const puedeAtender = (codigo: string | null | undefined): boolean => codigo === "owner" || codigo === "admin";

export function ordenarRoles<T extends { code: string; name: string }>(roles: readonly T[]): T[] {
  const pos = (c: string) => (ORDEN.includes(c) ? ORDEN.indexOf(c) : ORDEN.length);
  return [...roles].sort((a, b) => pos(a.code) - pos(b.code) || a.name.localeCompare(b.name, "es"));
}

export interface Sugerido { rol: string; atiende: boolean; nota: string }
export interface Nivel {
  id: 1 | 2 | 3 | 4;
  nombre: string;
  descripcion: string;
  modo: "simple" | "estandar" | "completo";
  usuarios: readonly Sugerido[];
}

const DUENO: Sugerido = { rol: "owner", atiende: true, nota: "Dueño que atiende" };
/** Cómo es el consultorio. Solo propone el modo y los usuarios: no da permisos, no bloquea ni cambia el precio. */
export const NIVELES: readonly Nivel[] = [
  { id: 1, nombre: "Consultorio propio", descripcion: "Una sola persona atiende, agenda y cobra. Le basta un usuario.", modo: "simple", usuarios: [DUENO] },
  { id: 2, nombre: "Consultorio con apoyo", descripcion: "El dueño atiende y alguien le ayuda con la agenda y los pagos.", modo: "estandar", usuarios: [DUENO, { rol: "auxiliar", atiende: false, nota: "Auxiliar integral" }] },
  { id: 3, nombre: "Consultorio en equipo", descripcion: "Varios odontólogos atienden y hay recepción.", modo: "estandar", usuarios: [DUENO, { rol: "profesional", atiende: true, nota: "Profesional" }, { rol: "recepcion", atiende: false, nota: "Recepción" }] },
  { id: 4, nombre: "Clínica", descripcion: "Equipo completo, con una persona que administra.", modo: "completo", usuarios: [{ ...DUENO, atiende: false, nota: "Dueño" }, { rol: "admin", atiende: false, nota: "Administrador" }, { rol: "profesional", atiende: true, nota: "Profesional" }, { rol: "recepcion", atiende: false, nota: "Recepción" }] },
];

export const nivelDe = (id: number | null | undefined): Nivel | null => NIVELES.find((n) => n.id === id) ?? null;

/** Usuarios que el nivel propone y la clínica aún no tiene (por rol). */
export function faltantes(nivel: Nivel | null, rolesExistentes: readonly string[]): Sugerido[] {
  return nivel ? nivel.usuarios.filter((s) => !rolesExistentes.includes(s.rol)) : [];
}
