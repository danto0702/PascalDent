/** Numeración FDI de dentición permanente, en el orden en que se dibuja cada arcada (izquierda a derecha). */
export const FDI_UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28] as const;
export const FDI_LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38] as const;

export type ToothKind = "molar" | "premolar" | "canino" | "incisivo";

/** El segundo dígito FDI (1–8) indica la posición dentro del cuadrante. */
export function toothKind(fdi: number): ToothKind {
  const pos = fdi % 10;
  if (pos >= 6) return "molar";
  if (pos >= 4) return "premolar";
  if (pos === 3) return "canino";
  return "incisivo";
}
