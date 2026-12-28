/** Lee todas las tablas de la clínica por páginas y comprueba que no falte ninguna fila. Corre en el navegador, con la sesión del dueño. */

export type Fila = Record<string, unknown>;
export type Tablas = Record<string, Fila[]>;

export interface Apertura {
  clinica: string;
  /** Cuántas filas tenía cada tabla al empezar. */
  filas: Record<string, number>;
  condiciones: Record<string, string>;
  medios: Record<string, string>;
  cups: Record<string, string>;
  municipios: Record<string, string>;
}
export interface Pagina { filas: Fila[]; ultimo: string | null; mas: boolean }

export class Cancelada extends Error {}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Repite ante un corte de red. Un permiso negado no se arregla repitiendo. */
export async function conReintentos<T>(f: () => Promise<T>, senal: AbortSignal, intentos = 4, pausa = 800): Promise<T> {
  for (let i = 1; ; i++) {
    if (senal.aborted) throw new Cancelada();
    try {
      return await f();
    } catch (e) {
      if (i >= intentos || (e as { code?: string }).code === "42501") throw e;
      await espera(pausa * i);
    }
  }
}

/** Hace `n` tareas a la vez, en orden de llegada. La primera que falla detiene las demás. */
export async function enParalelo<T>(lista: readonly T[], n: number, f: (x: T) => Promise<void>): Promise<void> {
  let i = 0, roto = false;
  await Promise.all(Array.from({ length: Math.min(n, lista.length) }, async () => {
    while (!roto && i < lista.length) {
      try { await f(lista[i++]); } catch (e) { roto = true; throw e; }
    }
  }));
}

export async function leerTablas(a: Apertura, pedir: (tabla: string, desde: string) => Promise<Pagina>, senal: AbortSignal, avance: (hechas: number, total: number) => void): Promise<Tablas> {
  const salida: Tablas = {};
  const nombres = Object.keys(a.filas);
  const total = Object.values(a.filas).reduce((s, n) => s + n, 0);
  let hechas = 0;
  await enParalelo(nombres, 4, async (tabla) => {
    const filas: Fila[] = (salida[tabla] = []);
    if (!a.filas[tabla]) return;
    for (let desde = ""; ; ) {
      const p = await conReintentos(() => pedir(tabla, desde), senal);
      for (const f of p.filas) filas.push(f);
      hechas += p.filas.length;
      avance(Math.min(hechas, total), total);
      if (!p.mas || p.ultimo === null) break;
      desde = p.ultimo;
    }
    // Nadie borra filas en PascalDent salvo ajustes sueltos: si llegan menos, la copia no sirve y no se entrega.
    if (filas.length < a.filas[tabla]) throw new Error(`Faltaron filas de ${tabla}: ${filas.length} de ${a.filas[tabla]}`);
  });
  return salida;
}
