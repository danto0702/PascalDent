/** Quién puede ver y escribir la historia clínica. Espejo de pascaldent.can_read_history() y can_write_history(): la base de datos decide; esto solo oculta la interfaz. */
export const ROLES_LECTURA_HISTORIA = ["owner", "admin", "profesional", "asistente"] as const;
export const ROLES_ESCRITURA_HISTORIA = ["owner", "admin", "profesional"] as const;

export interface AccesoHistoria {
  /** Ve la pestaña Historia (rol permitido y feature historia_clinica activa). */
  puedeLeer: boolean;
  puedeEscribir: boolean;
  /** La feature «odontograma» está activa para el usuario. */
  odontograma: boolean;
}

export function calcularAcceso(rol: string | null | undefined, features: { historia_clinica: boolean; odontograma: boolean }): AccesoHistoria {
  const lee = !!rol && (ROLES_LECTURA_HISTORIA as readonly string[]).includes(rol) && features.historia_clinica;
  const escribe = lee && (ROLES_ESCRITURA_HISTORIA as readonly string[]).includes(rol as string);
  return { puedeLeer: lee, puedeEscribir: escribe, odontograma: lee && features.odontograma };
}

/** Evoluciones, recetas y consentimientos: mismo rol que la historia, cada uno con su propia feature. */
export function calcularModulos(rol: string | null | undefined, features: { historia_clinica: boolean; evoluciones: boolean; recetas: boolean; consentimientos: boolean }) {
  const lee = !!rol && (ROLES_LECTURA_HISTORIA as readonly string[]).includes(rol) && features.historia_clinica;
  return { evoluciones: lee && features.evoluciones, recetas: lee && features.recetas, consentimientos: lee && features.consentimientos };
}

export const ROLES_PLANTILLAS = ["owner", "admin"] as const;
