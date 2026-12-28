import { EMPRESA } from "@/lib/legal/empresa";

/** WhatsApp del equipo de PascalDent. El mensaje no lleva lo que la persona escribió: podría tener datos de un paciente. */
export const TELEFONO = EMPRESA.telefono.replace("+57 ", "");
export const PERSONA = `https://wa.me/${EMPRESA.telefono.replace(/\D/g, "")}?text=${encodeURIComponent("Hola, uso PascalDent y necesito ayuda.")}`;
