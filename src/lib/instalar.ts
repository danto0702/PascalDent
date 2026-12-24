/** Cómo se instala PascalDent en cada equipo. Solo Chrome, Edge y parecidos dejan instalar con un botón; en los demás se explican los pasos. */
export type Equipo = "instalada" | "directo" | "ios" | "integrado" | "android" | "escritorio" | "mac" | "otro";
export interface Navegador { ua: string; toques: number; suelta: boolean; aviso: boolean }

export function detectar({ ua, toques, suelta, aviso }: Navegador): Equipo {
  if (suelta) return "instalada";
  if (aviso) return "directo";
  // Los navegadores que abren los enlaces dentro de otra aplicación no dejan instalar.
  if (/FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|TikTok|musical_ly|; wv\)/i.test(ua)) return "integrado";
  // El iPad se presenta como Mac, pero tiene pantalla táctil.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && toques > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Edg\/|Chrome\//.test(ua)) return "escritorio";
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Firefox/.test(ua)) return "mac";
  return "otro";
}

export type Guia = Exclude<Equipo, "instalada" | "directo" | "otro">;
export const PASOS: Record<Guia, { titulo: string; pasos: readonly string[] }> = {
  android: { titulo: "Celular o tableta Android", pasos: ["Abre esta página en Chrome.", "Toca el menú de tres puntos, arriba a la derecha.", "Elige «Instalar aplicación» o «Agregar a la pantalla principal» y confirma."] },
  ios: { titulo: "iPhone o iPad", pasos: ["Abre esta página en Safari.", "Toca el botón Compartir, el cuadro con una flecha hacia arriba.", "Baja en la lista, elige «Agregar a inicio» y toca «Agregar»."] },
  escritorio: { titulo: "Computador con Chrome o Edge", pasos: ["Abre esta página en Chrome o en Edge.", "Haz clic en el ícono de instalar, al final de la barra de direcciones. Si no aparece, abre el menú del navegador y busca «Instalar PascalDent».", "Confirma con «Instalar». Queda con su propio ícono, como cualquier programa."] },
  mac: { titulo: "Mac con Safari", pasos: ["Abre esta página en Safari.", "En el menú Archivo, elige «Agregar al Dock».", "Confirma con «Agregar»."] },
  integrado: { titulo: "Si abriste el enlace desde WhatsApp, Instagram o Facebook", pasos: ["Abre el menú de tres puntos de esta ventana.", "Elige «Abrir en el navegador», «Abrir en Chrome» o «Abrir en Safari».", "Ya en el navegador, vuelve a tocar «Descargar la aplicación»."] },
};
