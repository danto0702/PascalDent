const SIN_PERMISO = "No tienes permiso para esto en caja y cobros, o el módulo está apagado en tu clínica.";

/** Traduce los errores de la base (códigos y pistas de las funciones de cobros) a un mensaje claro para la persona. */
export function mensajeDeBaseCobros(error: { code?: string; message?: string; hint?: string }): string {
  switch (error.hint) {
    case "sin_caja_abierta": return "Primero abre tu caja. Si el pago es de una caja ya cerrada, la anulación se registra en tu caja actual, que debe estar abierta.";
    case "caja_ya_abierta": return "Ya tienes una caja abierta.";
    case "caja_cerrada": case "ya_cerrada": return "Esa caja ya está cerrada.";
    case "solo_propia": return "Solo cierra esta caja quien la abrió o un administrador.";
    case "diferencia_sin_nota": return "Hay una diferencia entre el conteo y lo esperado. Explícala en la nota (mínimo 5 letras).";
    case "efectivo_insuficiente": return "No hay tanto efectivo en la caja para sacar ese valor.";
    case "llave_requerida": return "No pudimos validar el envío. Recarga la página e intenta de nuevo.";
    case "llave_repetida": return "Ese envío ya se usó en otro cobro. Recarga la página e intenta de nuevo.";
    case "monto_invalido": return "El valor debe ser un número entero en pesos, mayor que cero.";
    case "medio_invalido": return "Ese medio de pago no existe o está inactivo.";
    case "sin_medios": return "Indica el medio de pago y el valor.";
    case "referencia_requerida": return "Ese medio de pago exige una referencia.";
    case "referencia_larga": return "La referencia admite hasta 60 caracteres.";
    case "sin_flexibles": return "Esa opción (varios medios, reparto a mano, saldo a favor o cuotas) no está incluida en tu plan o tu usuario.";
    case "excede_saldo": return `El valor supera lo que falta por pagar${error.message ? ` (${limpiarMensaje(error.message)})` : ""}.`;
    case "reparto_excede": return "El reparto supera el valor del abono.";
    case "reparto_invalido": return "El reparto no es válido: cada ítem lleva un valor entero y no se repite.";
    case "item_no_cobrable": case "item_invalido": return "Ese ítem no se puede cobrar: está anulado, su presupuesto no está aceptado o es de otro paciente.";
    case "sin_saldo_favor": return "El paciente no tiene saldo a favor.";
    case "favor_insuficiente": return "El saldo a favor no alcanza para ese valor.";
    case "sin_deuda": return "No hay deuda a la que aplicar ese valor.";
    case "credito_usado": return "No se puede anular este pago: su saldo a favor ya se usó (se aplicó a otros ítems o se devolvió al paciente).";
    case "ya_anulado": return "Ese pago o cronograma ya está anulado.";
    case "motivo_requerido": return "Escribe el motivo (mínimo 5 letras).";
    case "pago_no_cuadra": return "El pago no cuadra. No se guardó nada; intenta de nuevo.";
    case "cuotas_existentes": return "Este presupuesto ya tiene un cronograma de cuotas. Anúlalo para crear otro.";
    case "cuotas_invalidas": return "Revisa las cuotas: entre 2 y 60, con fechas en orden y valores enteros.";
    case "suma_no_cuadra": return "Las cuotas no suman exactamente el saldo a financiar.";
    case "fecha_pasada": return "La primera cuota no puede estar en el pasado.";
    case "plan_no_aceptado": return "Las cuotas se arman sobre un presupuesto aceptado o en curso.";
    case "fechas_invalidas": return "Revisa las fechas del reporte.";
    case "rango_largo": return "El reporte admite hasta un año por vez.";
    case "cuenta_invalida": return "Esa cuenta de cobro ya no existe. Vuelve a elegirla.";
    case "cuenta_inactiva": return "Esa cuenta de cobro está inactiva. Elige otra.";
    case "cuenta_medio": return "Esa cuenta no corresponde al medio de pago elegido.";
    case "sin_qr": return "Cobrar con QR o con la cuenta de la clínica no está incluido en tu plan o tu usuario.";
    case "comprobante_invalido": return "El comprobante no es válido para este medio de pago. Súbelo de nuevo.";
    case "comprobante_repetido": return "Ese comprobante ya respalda otro pago. Toma o elige otra foto.";
    case "no_verificable": return "Ese pago no necesita verificación o ya no se puede verificar.";
    case "qr_invalido": return "La imagen del QR no es válida. Súbela de nuevo.";
    case "sin_permiso": return SIN_PERMISO;
    default: break;
  }
  if (error.code === "42501") return SIN_PERMISO;
  if (error.code === "23505") return "Eso ya existe o ya se registró.";
  if (error.code === "23514") return "Los datos no cumplen las reglas de caja y cobros. Revisa los valores.";
  if (error.code === "23503") return "No encontramos el registro al que se refiere.";
  if (error.code === "22P02" || error.code === "22003") return "Hay un valor con formato no válido (en pesos no hay centavos).";
  return "No pudimos guardar. Intenta de nuevo.";
}

/** Quita las comillas y saldos técnicos del mensaje de la base antes de mostrarlo. */
function limpiarMensaje(m: string): string {
  const x = /ítem «([^»]+)»(?: \(debe (\d+)\))?/.exec(m);
  if (!x) return "";
  return x[2] ? `«${x[1]}» debe $ ${Number(x[2]).toLocaleString("es-CO")}` : `«${x[1]}»`;
}
