/** Datos de la empresa que presta PascalDent, según su RUT (DIAN, 18 de diciembre de 2026). Si cambian, se corrigen solo aquí. */
export const EMPRESA = {
  razonSocial: "PASCALIA S.A.S.",
  marca: "PascalIA",
  nit: "902.136.664-7",
  matricula: "50774",
  direccion: "Calle 13 No. 10-28, Ábrego, Norte de Santander, Colombia",
  correo: "contacto@pascalia.lat",
  telefono: "+57 312 388 5012",
} as const;

/** Mientras un abogado no los apruebe, los textos salen marcados como borrador y no se indexan. Cambiar versión y fecha al aprobarlos. */
export const LEGAL = { borrador: true, version: "0.2", fecha: "23 de diciembre de 2026" } as const;
