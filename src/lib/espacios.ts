/** Cada navegador separa «a. m.» con un espacio distinto: se dejan todos iguales para que la página del servidor y la de Safari coincidan. */
export const espaciosIguales = (t: string): string => t.replace(/[\u00a0\u202f\u2009]/g, " ");
