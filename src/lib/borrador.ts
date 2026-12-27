/**
 * Borradores: lo que se escribe y aún no se guarda sobrevive a cambiar de pestaña, usar el menú o recargar.
 * Son datos de salud en equipos que se comparten, por eso viven en sessionStorage (se borran al cerrar la ventana),
 * van separados por usuario, vencen a las 12 horas y se eliminan al salir de la cuenta.
 */
const PREFIJO = "pd-borrador:1:";
const VENCE_MS = 12 * 3600_000;

export interface Borrador<T> { valor: T; /** Sobre qué versión se escribió (para avisar si cambió). */ base: string; en: number }

const oyentes = new Set<() => void>();
export function escuchar(f: () => void) { oyentes.add(f); return () => void oyentes.delete(f); }
const avisar = () => oyentes.forEach((f) => f());

function almacen(): Storage | null {
  try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; }
}
function claves(a: Storage): string[] {
  return Array.from({ length: a.length }, (_, i) => a.key(i) ?? "").filter((k) => k.startsWith(PREFIJO));
}
const llave = (usuario: string, clave: string) => `${PREFIJO}${usuario}:${clave}`;

export function leer<T>(usuario: string, clave: string, ahora = Date.now()): Borrador<T> | null {
  try {
    const crudo = almacen()?.getItem(llave(usuario, clave));
    if (!usuario || !crudo) return null;
    const b = JSON.parse(crudo) as Borrador<T>;
    return b && b.valor && ahora - b.en < VENCE_MS ? b : null;
  } catch { return null; }
}

/** Devuelve false si el navegador no dejó guardar (sin espacio o bloqueado): la pantalla sigue funcionando igual. */
export function guardar(usuario: string, clave: string, valor: unknown, base = "", ahora = Date.now()): boolean {
  const a = almacen();
  if (!usuario || !a) return false;
  try { a.setItem(llave(usuario, clave), JSON.stringify({ valor, base, en: ahora })); } catch { return false; }
  avisar();
  return true;
}

export function borrar(usuario: string, clave: string) {
  const a = almacen();
  if (!a || a.getItem(llave(usuario, clave)) === null) return;
  a.removeItem(llave(usuario, clave));
  avisar();
}

/** Todos, o todos menos los de un usuario. */
export function borrarTodos(menosDe?: string) {
  const a = almacen();
  if (!a) return;
  claves(a).filter((k) => !menosDe || !k.startsWith(llave(menosDe, ""))).forEach((k) => a.removeItem(k));
  avisar();
}

/** Claves pendientes de un usuario, en texto (sirve de instantánea estable para React). */
export function pendientes(usuario: string): string {
  const a = almacen();
  const p = llave(usuario, "");
  return a && usuario ? claves(a).filter((k) => k.startsWith(p)).map((k) => k.slice(p.length)).filter((c) => leer(usuario, c)).sort().join("|") : "";
}
export const hayBorradores = () => { const a = almacen(); return !!a && claves(a).length > 0; };

const NOMBRES: Record<string, { nombre: string; pestana?: string }> = {
  "paciente-nuevo": { nombre: "un paciente nuevo" },
  anamnesis: { nombre: "una anamnesis", pestana: "historia" },
  evolucion: { nombre: "una evolución", pestana: "historia" },
  receta: { nombre: "una receta", pestana: "historia" },
  presupuesto: { nombre: "un presupuesto", pestana: "presupuestos" },
};

/** A dónde volver para seguir con un borrador. */
export function destino(clave: string): { nombre: string; ruta: string; href: string } | null {
  const [tipo, id] = clave.split(":");
  const n = NOMBRES[tipo];
  if (!n) return null;
  if (!n.pestana) return { nombre: n.nombre, ruta: "/pacientes/nuevo", href: "/pacientes/nuevo" };
  return { nombre: n.nombre, ruta: `/pacientes/${id}`, href: `/pacientes/${id}?pestana=${n.pestana}` };
}
