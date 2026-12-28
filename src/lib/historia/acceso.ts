/** Quién puede ver y escribir la historia clínica. Espejo de pascaldent.can_read_history() y can_write_history(): la base de datos decide; esto solo oculta la interfaz. */
export const ROLES_LECTURA_HISTORIA = ["owner", "profesional", "asistente", "auxiliar"] as const;
export const ROLES_ESCRITURA_HISTORIA = ["owner", "profesional"] as const;
/** El administrador lee y escribe la historia solo si también atiende pacientes (profesional activo con su cuenta). */
const entra = (roles: readonly string[], rol: string | null | undefined, atiende: boolean) => !!rol && (roles.includes(rol) || (rol === "admin" && atiende));

export interface AccesoHistoria {
  /** Ve la pestaña Historia (rol permitido y feature historia_clinica activa). */
  puedeLeer: boolean;
  puedeEscribir: boolean;
  /** La feature «odontograma» está activa para el usuario. */
  odontograma: boolean;
}

export function calcularAcceso(rol: string | null | undefined, features: { historia_clinica: boolean; odontograma: boolean }, atiende: boolean): AccesoHistoria {
  const lee = entra(ROLES_LECTURA_HISTORIA, rol, atiende) && features.historia_clinica;
  const escribe = lee && entra(ROLES_ESCRITURA_HISTORIA, rol, atiende);
  return { puedeLeer: lee, puedeEscribir: escribe, odontograma: lee && features.odontograma };
}

/** Evoluciones, recetas, consentimientos e imágenes: mismo rol que la historia, cada uno con su propia feature. */
export function calcularModulos(rol: string | null | undefined, features: { historia_clinica: boolean; evoluciones: boolean; recetas: boolean; consentimientos: boolean; imagenes: boolean }, atiende: boolean) {
  const lee = entra(ROLES_LECTURA_HISTORIA, rol, atiende) && features.historia_clinica;
  return { evoluciones: lee && features.evoluciones, recetas: lee && features.recetas, consentimientos: lee && features.consentimientos, imagenes: lee && features.imagenes };
}

export const ROLES_PLANTILLAS = ["owner", "admin"] as const;
