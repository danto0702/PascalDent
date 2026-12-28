import { describe, expect, it } from "vitest";
import { responder } from "./buscar";
import { PREGUNTAS } from "./preguntas";
import { FRASES } from "./frases";

/** Preguntas con las que se midió a Pascalia. Las del último examen se escribieron con el código ya terminado: 22 de 25 de primera. */
const EXAMEN: Array<[string, string[]]> = [
  ["un paciente quiere que le devuelva la plata", ["devolucion"]],
  ["se me fue el internet que hago", ["sin-internet"]],
  ["como le mando la factura al cliente", ["factura"]],
  ["necesito bloquear la tarde del viernes porque no trabajo", ["bloquear"]],
  ["cuanto me deben en total", ["deben"]],
  ["quiero ver cuanto vendi este mes", ["reportes"]],
  ["como cambio el precio de una limpieza", ["servicios"]],
  ["el paciente no puede firmar que hago", ["consentimiento"]],
  ["borrar un paciente repetido", ["borrar-paciente"]],
  ["como cambio mi clave", ["contrasena"]],
  ["donde subo una radiografia", ["radiografias"]],
  ["como agrego otro odontologo", ["profesional"]],
  ["puedo usarlo en dos celulares", ["varios-equipos"]],
  ["como hago para que el paciente pague en 6 cuotas", ["cuotas"]],
  ["como mando el presupuesto por whatsapp", ["enviar-presupuesto"]],
  ["me equivoque cobrando", ["anular-pago"]],
  ["como descargo toda mi informacion", ["descargar-datos"]],
  ["mis datos estan seguros", ["seguridad"]],
  ["quiero hablar con una persona", ["persona"]],
  ["cuanto cuesta el programa", ["precio"]],
  ["como pongo el logo de mi consultorio", ["logotipo"]],
  ["el paciente llego tarde y toca correr la cita", ["reprogramar"]],
  ["como registro que pague el arriendo", ["gasto"]],
  ["que es rips", ["que-es-rips"]],
  ["como saco la incapacidad", ["incapacidad"]],
  ["necesito pasar al señor de las 3 para las 5", ["reprogramar"]],
  ["el paciente me dejo plantado", ["llego"]],
  ["quien me ayuda si esto no funciona", ["persona", "no-carga"]],
  ["necesito soporte", ["persona"]],
  ["se puede robar alguien la informacion de mis pacientes", ["seguridad"]],
  ["donde quedan guardados los datos", ["guardado", "seguridad"]],
  ["cuanto vale la mensualidad", ["precio", "suscripcion"]],
  ["la niña de recepcion renuncio que hago con su usuario", ["usuarios"]],
  ["me salio mal un recibo", ["anular-pago"]],
  ["como le devuelvo el dinero a un paciente", ["devolucion"]],
  ["quiero guardar la foto de la boca del paciente", ["radiografias"]],
  ["sacar una copia de todos mis pacientes", ["descargar-datos"]],
  ["como anoto que se le hizo una limpieza", ["evolucion", "realizado"]],
  ["el paciente tiene una alergia donde la pongo", ["historia"]],
  ["como pongo que falta una muela", ["odontograma"]],
  ["la mama firma por el niño", ["consentimiento"]],
  ["como hago una remision al especialista", ["remision"]],
  ["paga la mitad en nequi y la otra en efectivo", ["varios-medios"]],
  ["cuanto debe don pedro", ["deben"]],
  ["pagar el domicilio del laboratorio", ["gasto"]],
  ["no me carga la pagina", ["no-carga"]],
  ["como agrando la letra", ["letra"]],
  ["que significa cups", ["que-es-cups"]],
  ["quiero cambiar los colores de las citas", ["motivos"]],
  ["el viernes santo no abrimos", ["bloquear"]],
  ["me toca pasar la cita del martes al jueves", ["reprogramar"]],
  ["el doctor no viene mañana como cierro la agenda", ["bloquear"]],
  ["ya llego el paciente que le doy", ["llego"]],
  ["como le aviso al paciente que tiene cita mañana", ["recordar"]],
  ["no encuentro a una paciente que ya habia venido", ["buscar-paciente"]],
  ["escribi mal la cedula de un señor", ["editar-paciente"]],
  ["tengo los pacientes en un excel", ["importar"]],
  ["donde escribo lo que le hice hoy al paciente", ["evolucion"]],
  ["se me fue un error en la evolucion", ["corregir-historia"]],
  ["necesito mandarle un antibiotico al paciente en papel", ["receta"]],
  ["la auxiliar puede mirar las historias", ["quien-ve-historia"]],
  ["el paciente pide que le entregue su historia", ["imprimir-historia"]],
  ["puedo adjuntar una panoramica", ["radiografias"]],
  ["el paciente quiere pagar mensual", ["cuotas"]],
  ["me sobro plata al cerrar", ["cerrar-caja"]],
  ["cobre dos veces el mismo abono", ["anular-pago"]],
  ["donde saco otra vez el recibo", ["recibo"]],
  ["como le hago una rebaja", ["descuento"]],
  ["cuanto le toca al ortodoncista por lo que hizo", ["comisiones"]],
  ["el paciente necesita una excusa para el trabajo", ["incapacidad"]],
  ["quien puede entrar a ver mi informacion", ["seguridad", "quien-ve-historia"]],
  ["quiero que me llame un asesor", ["persona"]],
  ["hay algun numero para llamarlos", ["persona"]],
  ["quiero retirarme del servicio", ["terminar"]],
  ["sirve para llevar el inventario de guantes", ["no-hace"]],
  ["como miro los pacientes que tienen saldo", ["deben"]],
  ["donde anoto que pague una compra de algodon", ["gasto"]],
  ["como meto a la doctora nueva en la agenda", ["profesional"]],
  ["se puede cambiar la cita para mas tarde", ["reprogramar"]],
  ["el sistema me calcula lo del especialista", ["comisiones"]],
  ["como hago para que aparezca mi firma en las cotizaciones", ["firma-presupuesto"]],
  ["donde veo las ganancias del año", ["reportes"]],
  ["como confirmo que una transferencia si entro", ["verificar"]],
  ["mis pacientes pueden sacar la cita por la pagina", ["cita-internet"]],
  ["como cierro la agenda por vacaciones", ["bloquear"]],
  ["puedo guardar las placas en la historia", ["radiografias"]],
  ["como escribo el control de ortodoncia", ["evolucion"]],
  ["puedo recibir una parte en tarjeta y el resto en efectivo", ["varios-medios"]],
  ["como marco un puente en los dientes", ["odontograma"]],
  ["hay alguien que me pueda atender", ["persona"]],
  ["que pasa si se me va la señal", ["sin-internet"]],
  ["cual es el codigo cups y para que lo quieren", ["que-es-cups"]],
  ["como digo que ya termine una resina del presupuesto", ["realizado"]],
  ["se puede pagar el tratamiento en varios meses", ["cuotas"]],
  ["como elimino a alguien que registre mal", ["borrar-paciente"]],
  ["los avisos de las citas salen automaticamente", ["recordatorio-automatico"]],
  ["como cambio el nombre y la foto de mi clinica", ["logotipo"]],
  ["puedo manejar la nomina aqui", ["no-hace"]],
  ["como pongo pascaldent en mi tablet", ["instalar"]],
  ["como hago una factura para la empresa del paciente", ["factura"]],
  ["necesito darle una incapacidad de dos dias a un paciente", ["incapacidad"]],
  ["como le cobro menos a un paciente", ["descuento"]],
  ["tengo historias en papel las puedo meter", ["historias-viejas"]],
  ["como le hago la formula al paciente", ["receta"]],
  ["tengo 800 pacientes en otro programa como los paso", ["importar"]],
  ["como le escribo al paciente para confirmar la cita", ["recordar"]],
  ["que empleados ven la historia clinica", ["quien-ve-historia"]],
  ["para que son los rips", ["que-es-rips"]],
  ["quiero poner otra contraseña", ["contrasena"]],
  ["como cierro mi usuario al terminar", ["salir"]],
  ["como marco que un dia no hay atencion", ["bloquear"]],
  ["donde subo mi firma", ["firma-presupuesto"]],
  ["es mi primer dia usando esto por donde comienzo", ["por-donde"]],
  ["donde esta el consentimiento de cirugia", ["consentimiento"]],
  ["puedo trabajar cuando no hay internet", ["sin-internet"]],
  ["quiero que los recibos salgan con mi logo", ["logotipo"]],
  ["como le cambio la direccion a un paciente", ["editar-paciente"]],
  ["como imprimo el recibo de ayer", ["recibo"]],
  ["que pacientes estan atrasados con las cuotas", ["deben"]],
  ["una paciente cancelo como la quito de la agenda", ["cancelar-cita"]],
  ["quiero bajar una copia de mi informacion", ["descargar-datos"]],
  ["donde reviso si llego un pago por nequi", ["verificar"]],
  ["como cancelo pascaldent", ["terminar"]],
  ["puedo pasar una cita para la otra semana", ["reprogramar"]],
  ["como encuentro la ficha de un paciente", ["buscar-paciente"]],
];
/** De otros temas: puede ofrecer opciones, pero nunca responder como si supiera. */
const AJENAS = ["como hago una arepa", "que dia es hoy", "cuentame un chiste", "quien es el presidente de colombia", "cuanto es 25 por 4", "recomiendame una pelicula", "como arreglo mi carro", "donde queda bucaramanga", "que me pongo para la fiesta", "precio del dolar", "como cocino arroz", "va a llover hoy", "cuanto mide la torre eiffel", "traduceme esto al ingles", "quien invento el telefono", "ponme musica", "cual es el mejor celular", "resultados de la loteria", "como hago para dormir mejor", "escribe un poema"];

const directa = (t: string, ids: string[]) => { const r = responder(t); return r.tipo === "respuesta" && ids.includes(r.q.id); };

describe("examen de Pascalia", () => {
  it("responde de primera al menos 9 de cada 10", () => {
    const fallas = EXAMEN.filter(([t, ids]) => !directa(t, ids)).map(([t]) => t);
    expect(fallas.length, fallas.join("\n")).toBeLessThanOrEqual(EXAMEN.length * 0.1);
  });
  it("no contesta con seguridad lo que no es de PascalDent", () => {
    for (const t of AJENAS) expect(responder(t).tipo, t).not.toBe("respuesta");
  });
  it("siempre encuentra la salida a una persona", () => {
    for (const t of ["quiero hablar con una persona", "necesito soporte", "ayuda", "que me llame un asesor", "cual es el telefono de pascaldent", "necesito que alguien me ayude", "servicio al cliente"]) expect(directa(t, ["persona"]), t).toBe(true);
    for (const t of ["como le escribo a un paciente", "llamar a un paciente", "eres una persona"]) expect(directa(t, ["persona"]), t).toBe(false);
  });
  it("cada línea de frases es de una pregunta que existe", () => {
    const ids = new Set(PREGUNTAS.map((q) => q.id));
    for (const id of Object.keys(FRASES)) expect(ids.has(id), id).toBe(true);
    for (const id of ids) expect(FRASES[id]?.length ?? 0, id).toBeGreaterThan(0);
  });
});
