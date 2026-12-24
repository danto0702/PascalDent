import type { Lugar } from "./preguntas";

export const EVENTO_MOSTRAR = "flor:mostrar";
export const EVENTO_PREGUNTAR = "flor:preguntar";

/** Lleva a la pantalla y señala el botón de verdad. Lo atiende el componente Senalador, que vive en el marco de la app. */
export const mostrar = (lugar: Lugar) => window.dispatchEvent(new CustomEvent<Lugar>(EVENTO_MOSTRAR, { detail: lugar }));
export const preguntarAFlor = (texto: string) => window.dispatchEvent(new CustomEvent<string>(EVENTO_PREGUNTAR, { detail: texto }));

const limpio = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const SELECTOR = "button, a, summary, label, [role=tab], input, textarea";

/** El control visible que lleva ese texto: primero el que lo dice exacto, luego el que lo contiene. */
export function encontrar(texto: string): HTMLElement | null {
  const t = limpio(texto);
  const vistos = [...document.querySelectorAll<HTMLElement>(SELECTOR)].filter((el) => !el.closest("[data-flor]") && el.getClientRects().length > 0);
  const dice = (el: HTMLElement) => [limpio(el.textContent), limpio(el.getAttribute("aria-label")), limpio(el.getAttribute("placeholder"))];
  return vistos.find((el) => dice(el).includes(t)) ?? vistos.find((el) => dice(el).some((x) => x.includes(t))) ?? null;
}
