import { ENVIO_DISTINTO } from "@/lib/envio";
const SIN_PERMISO = "No tienes permiso para esto en presupuestos, o el módulo está apagado en tu clínica.";

/** Traduce los errores de la base (códigos y pistas de las funciones de presupuestos) a un mensaje para la persona. */
export function mensajeDeBasePresupuesto(error: { code?: string; message?: string; hint?: string }): string {
  switch (error.hint) {
    case "envio_distinto": return ENVIO_DISTINTO;
    case "sin_items": return "Agrega al menos un servicio.";
    case "servicio_inactivo": return "Ese servicio está inactivo. Actívalo en Configuración → Servicios y precios o elige otro.";
    case "servicio_no_existe": return "No encontramos ese servicio.";
    case "plan_cerrado": return "Este presupuesto ya está cerrado: no admite más cambios en sus ítems.";
    case "plan_inmutable": case "item_inmutable": return "Un presupuesto que ya salió de borrador no se edita. Agrega un ítem adicional o crea una versión nueva.";
    case "transicion_invalida": return "Ese cambio de estado no está permitido desde el estado actual.";
    case "motivo_requerido": return "Escribe el motivo (mínimo 5 letras).";
    case "vigencia_vencida": return "La vigencia del presupuesto ya pasó. Pásalo a borrador y ponle una fecha nueva.";
    case "cambio_concurrente": return "El presupuesto cambió mientras lo revisabas. Ábrelo de nuevo y revísalo antes de aceptarlo.";
    case "descuento_excede": return "El descuento no puede ser mayor que el valor del ítem.";
    case "sin_convenios": return "Tu usuario no tiene habilitados los convenios.";
    case "convenio_no_vigente": return "Ese convenio está inactivo o fuera de su vigencia.";
    case "sin_historia": return "Solo quien puede leer la historia clínica trae tratamientos del odontograma.";
    case "origen_no_existe": return "Ese tratamiento del odontograma ya no está en plan.";
    case "solo_admin": return "Solo el dueño o el administrador anula un presupuesto con tratamientos ya realizados.";
    case "version_anterior_en_curso": return "La versión anterior ya está en curso y tiene trabajo o pagos asociados: no se puede reemplazar sin duplicar la deuda. Anula esta versión nueva y agrega ítems adicionales al presupuesto en curso.";
    case "hay_realizados": return "Ya hay tratamientos realizados: agrega ítems adicionales en lugar de una versión nueva.";
    case "no_aceptado": return "Solo se marca como realizado un ítem de un presupuesto aceptado.";
    case "sin_aceptacion": case "aun_vigente": return "No se pudo cambiar el estado.";
    case "cups_inactivo": return "El código CUPS no está activo en la versión vigente del catálogo.";
    default: break;
  }
  if (error.code === "42501") return SIN_PERMISO;
  if (error.code === "23505") return "Eso ya existe (por ejemplo, ese tratamiento ya está en este presupuesto o el nombre está repetido).";
  if (error.code === "23514") return "Los datos no cumplen las reglas del presupuesto. Revisa cantidades, descuentos y fechas.";
  if (error.code === "23503") return "No encontramos el registro al que se refiere.";
  if (error.code === "22P02" || error.code === "22003") return "Hay un valor con formato no válido.";
  return "No pudimos guardar. Intenta de nuevo.";
}
