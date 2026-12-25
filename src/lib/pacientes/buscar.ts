/** Deja la búsqueda como está guardada: «1.090.123», «300 123 4567» o «+57 300…» se buscan sin puntos, espacios ni indicativo. */
export function limpiarBusqueda(q: string): string {
  const t = q.trim().slice(0, 100);
  if (!/^\+?[\d.\s-]+$/.test(t)) return t;
  return t.replace(/\D/g, "").replace(/^57(?=3\d{9}$)/, "");
}

/** Reparte lo que se escribió al buscar entre nombres y apellidos, para no pedirlo otra vez al crear al paciente. */
export function repartirNombre(texto: string): { nombres: string; apellidos: string } {
  const p = texto.trim().split(/\s+/).filter(Boolean);
  const corte = p.length >= 4 ? 2 : 1;
  return { nombres: p.slice(0, corte).join(" "), apellidos: p.slice(corte).join(" ") };
}
