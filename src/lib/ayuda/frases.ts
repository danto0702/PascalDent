/**
 * Cómo lo dice la gente, además de «tambien». Una línea por pregunta, frases separadas por «|», sin tildes.
 * Si alguien pregunta algo y Pascalia no lo entiende (Dudas de los usuarios), se agrega aquí.
 */
const TEXTO = `
por-donde: acabo de entrar y no se que hacer|que hago primero|por donde arranco|explicame como funciona|como se maneja esto|quiero aprender a usarlo|hay un curso o tutorial|videos para aprender
instalar: como lo bajo al celular|ponerlo en la pantalla del telefono|tener el icono en el escritorio|se puede descargar en android|la aplicacion no me sale en la tienda|instalarla en la tablet|crear acceso directo
varios-equipos: lo puedo abrir en mi casa y en el consultorio|varias personas trabajando a la vez|usarlo en la tablet y en el portatil|en cuantos computadores sirve|puedo entrar desde otro lado|mi secretaria y yo al tiempo
sin-internet: si se va el wifi|se cae la conexion|sirve sin datos|no hay red que pasa con lo que estaba haciendo|se fue la luz y el internet
no-veo: a mi companera le sale y a mi no|no me sale el menu de caja|me falta un boton|por que no puedo entrar a reportes|dice que no tengo permiso|no me deja ver la historia|desaparecio una opcion
persona: algun numero para llamarlos a ustedes|a donde llamo si hay un problema|que alguien me ayude|con quien hablo|como los contacto|quiero que ustedes me llamen|tienen whatsapp|necesito que me atiendan|tengo un problema y no se resolverlo|me comunican con el encargado|pasame con alguien|esto no me sirve necesito hablar con ustedes|no te entiendo|no me entiendes
no-carga: se queda dando vueltas|la pantalla se puso blanca|no abre la pagina|esta muy lento hoy|se trabo|me sale un mensaje de error|se congelo|no responde al tocar el boton|esto se puso blanco|no hace nada cuando toco|me saca a cada rato|dice que hubo un problema
letra: no veo bien las letras|esta muy pequeno|se puede ver mas grande|agrandar la pantalla|soy mayor y no leo bien
no-hace: llevar control de materiales|cuantos guantes me quedan|stock de insumos|pagarle el sueldo a los empleados|libros contables|declarar impuestos|manejar bodega
solo-consulta: no me deja guardar nada|todo esta bloqueado|dice suscripcion vencida|solo puedo mirar|por que no puedo crear pacientes ni citas

agendar: apartarle un espacio a un paciente|anotar una cita|separar cupo|ponerle cita a alguien|dar una cita para el lunes|quiero agendar|hacer una reserva|meter un paciente en la agenda|citar a un paciente|programar la proxima cita|agendar el control|llamo alguien para pedir cita|quiere que lo vea el jueves|necesita que lo atiendan|quiere venir manana|le doy espacio a las cuatro|tiene que volver en quince dias
reprogramar: pasar la cita de un dia a otro|pasar la cita del lunes al viernes|cambiarle la hora a un paciente|el paciente no puede venir ese dia y quiere otro|correr una cita media hora|mover al paciente de la tarde a la manana|quedo en la hora equivocada|cambiar la fecha de la cita|poner la cita con otro doctor|el paciente pide otra fecha|le salio algo y quiere venir otro dia|que si lo puedo atender mas temprano|me toco cambiarle la hora|se atraso la consulta y hay que mover a los demas|quede de verlo el lunes pero mejor el martes
cancelar-cita: el paciente ya no va a venir|llamo a decir que no viene|quitar la cita|anular la cita|desagendar|suspender una cita|agende por error|aviso que siempre no viene|se enfermo y no puede venir|agende a quien no era|esa cita no va
llego: ya esta aqui el paciente|marcar que ya llego|el paciente esta en la sala|avisarle al doctor que llego|no aparecio el paciente|nunca llego|me quedo mal el paciente|incumplio la cita|como marco inasistencia|el paciente esta esperando afuera|lo estoy esperando y no llega|ya paso la hora y no vino|esta sentado en recepcion
recordar: avisarle que tiene cita|recordarle al paciente su cita de manana|mandar mensaje para confirmar|escribirle al paciente para que no se le olvide|como confirmo las citas|enviar aviso de la cita
recordatorio-automatico: pascaldent les escribe solo a los pacientes|se mandan automaticos los avisos|el sistema confirma las citas|programar los recordatorios|hay que mandar los mensajes uno por uno
sobrecupo: dos pacientes al mismo tiempo|meter un paciente entre dos citas|ya hay alguien a esa hora|atender una urgencia con la agenda llena|me dice que la hora esta ocupada
cita-internet: pagina para que reserven|que ellos mismos escojan la hora|link para pedir cita|autoagendamiento
bloquear: el doctor no viene manana|cerrar la agenda del viernes|me voy de viaje|voy a estar en un congreso|que no agenden en la tarde|apartar la hora del almuerzo|el lunes es festivo|la doctora esta incapacitada|no voy a atender esa semana|poner vacaciones|el sabado no hay consulta|tenemos un paseo|la proxima semana estoy por fuera|necesito la tarde libre|cerramos por navidad|me toca una reunion
horario: ahora abrimos mas temprano|vamos a trabajar los domingos|cambiar la hora de cierre|jornada continua|el doctor solo viene los martes|no me deja agendar tan tarde|ampliar el horario

crear-paciente: llego alguien nuevo|es primera vez que viene|inscribir a un paciente|meter los datos de alguien nuevo|abrirle ficha|registrar un nino|que datos le pido al paciente
buscar-paciente: donde esta la ficha de alguien|no lo encuentro en la lista|un paciente que vino hace tiempo|se perdio un paciente|no me sale cuando lo busco|encontrar a alguien por la cedula|consultar un paciente antiguo|ver mis pacientes
editar-paciente: quedo mal escrita la cedula|escribi mal el nombre|puse mal el documento|cambio de numero de telefono|cambio de direccion|actualizar la eps|corregir la fecha de nacimiento|agregar el correo de un paciente|poner el acudiente del nino|cambiar tarjeta de identidad por cedula|la paciente cambio de celular|ya no vive ahi|quedo con otro apellido|cumplio 18 y ya tiene cedula|se cambio de eps
borrar-paciente: esta dos veces el mismo paciente|cree un paciente por error|sacar un paciente de la lista|el paciente fallecio|unir dos fichas|esconder un paciente|tengo dos fichas de la misma persona|lo registre dos veces|ese paciente no existe
importar: tengo mis pacientes en excel|pasar mi base de datos|meter todos los pacientes de una vez|tengo una lista de pacientes|venimos de otro programa|no quiero escribirlos uno por uno
historias-viejas: tengo las historias en carpetas|que hago con las historias fisicas|pasar las historias del archivo|escanear las historias|historias de anos anteriores

historia: donde veo la historia de alguien|empezar a atender al paciente|donde escribo que es alergico|el paciente toma medicamentos donde lo pongo|es hipertenso donde lo anoto|motivo de consulta|abrir historia nueva|llenar los antecedentes|primera consulta|me dijo que sufre del corazon|esta embarazada|toma anticoagulantes|es la primera vez que lo reviso
odontograma: dibujar los dientes|anotar que tiene una caries|le falta un diente|marcar una corona|ya le sacaron esa muela|poner un implante|el diente ya fue tratado|pintar la cara del diente|ver los dientes del paciente|como marco una endodoncia|tiene una muela picada|le faltan dos dientes|tiene una calza vieja
evolucion: escribir lo que le hice al paciente|donde pongo lo de hoy|anotar el procedimiento|registrar lo que se hizo en la cita|le hice una resina donde lo escribo|nota de la consulta|escribir el control|poner el codigo del procedimiento|donde va el diagnostico|dejar por escrito la atencion|no quiero escribir siempre lo mismo|le hice una limpieza y quiero dejarlo anotado|le saque una muela donde lo escribo|le puse los brackets|le hice el conducto|termine de atender y ahora que lleno|le cambie el arco
corregir-historia: escribi algo mal en la evolucion|me falto anotar algo en la historia|se me fue un error al escribir la consulta|quiero cambiar lo que escribi ayer|marque el diente que no era|agregar algo a una consulta pasada|puse mal el diagnostico|la receta quedo mal|borrar algo de la historia|puse que era alergico y no es|escribi en el paciente equivocado|marque otra muela|me equivoque escribiendo la consulta de ayer
receta: mandarle un medicamento|escribir la formula del paciente|recetarle algo para la infeccion|imprimir la formula|darle una orden de medicamentos|ordenar antibiotico|entregarle la receta en papel|le voy a mandar unas pastillas|tiene que tomar algo para el dolor|necesita comprar un medicamento en la farmacia|que se tome un antibiotico
radiografias: poner una imagen en la historia|subir una foto|guardar la placa|donde pongo los rayos x|anexar un archivo|tomarle foto a los dientes|cargar un documento del paciente|escanear un examen
incapacidad: necesita un papel para el trabajo|excusa del colegio|carta de que estuvo en la cita|certificar que asistio|darle dias de reposo|justificante medico|tiene que llevar algo a la empresa|quedo inflamado y no puede trabajar
remision: mandarlo donde otro doctor|enviarlo al cirujano|remitir al endodoncista|pedirle una radiografia|ordenar examenes|carta para otro especialista|eso no lo hago yo lo mando a otro|necesita un cirujano maxilofacial
que-es-cups: que es el cups|que es cie 10|de donde saco el codigo|que son esos codigos|que codigo le pongo
consentimiento: autorizacion para el procedimiento|que firme antes de la cirugia|el papel que firma el paciente|firmar la autorizacion|es menor de edad quien firma|el paciente no sabe firmar|donde firma la mama|documento de extraccion para firmar|le voy a sacar una muela y tiene que firmar|vamos a hacer una cirugia que debe firmar|necesito que autorice antes de empezar
imprimir-historia: el paciente quiere una copia de su historia|entregarle la historia al paciente|me pidieron la historia de un paciente|sacar la historia en papel|mandar la historia al correo|un juzgado pide la historia|pasar la historia a pdf|se va para otra ciudad y quiere su historia|me pidio la historia para la eps
quien-ve-historia: mi secretaria puede ver las historias|el auxiliar puede leer la historia|quien tiene acceso a las historias|que no vean lo que escribo|quien miro la historia de un paciente|los empleados pueden mirar la historia

presupuesto: decirle cuanto le sale todo|cuanto le cobro por el tratamiento|hacer la cuenta de lo que necesita|pasarle los precios al paciente|armar el tratamiento con precios|sacar una cotizacion|plan de ortodoncia|quiere saber cuanto le cuesta una protesis|cuanto le valdria la ortodoncia|necesita varias cosas y quiere el total|pregunta el precio de todo lo que hay que hacerle|cuanto le saldria una corona
aceptar: el paciente acepto el tratamiento|dijo que si a la cotizacion|firmar la cotizacion|que apruebe el plan|empezar el tratamiento aprobado
cambiar-presupuesto: agregarle algo a la cotizacion|ya no se va a hacer ese tratamiento|quitar algo del plan|el presupuesto quedo mal|subir el valor del presupuesto|falto un servicio en el presupuesto
descuento: cobrarle menos|hacer una rebaja|dejarselo mas barato|precio especial para un familiar|bajarle al total|diez por ciento menos|es familiar mio y le quiero cobrar menos|le parecio caro|quiere que se lo deje en menos|pide rebaja
enviar-presupuesto: mandarle la cotizacion|compartir los precios con el paciente|darle la cotizacion impresa|enviar el plan al correo|que se lleve el presupuesto
realizado: ya termine el tratamiento|marcar que ya se hizo|ya le puse la corona|completar un servicio del plan|que falta por hacer del plan
convenio: trabajar con una empresa|descuento para empleados de una empresa|precios distintos para una aseguradora|tenemos acuerdo con un fondo|tarifa para afiliados

abono: me van a pagar|recibir un pago|el paciente trajo plata|dejo cien mil|pagar la consulta|como cobro|registrar que pago|quiere cancelar la cuenta|pago con tarjeta|cobrar la limpieza|donde anoto lo que me pago|me dio plata donde lo registro|me entrego 200 mil|trajo una parte|vino por la limpieza y ya pago|le cobre la consulta y como lo meto|va a dejar algo hoy
abrir-caja: empezar el dia en la caja|me pide abrir la caja|con cuanto empiezo|no puedo cobrar|no me sale recibir abono|abrir turno|poner la base
cerrar-caja: terminar el dia|entregar la caja|sobro plata al cerrar|falto plata al cerrar|contar la plata|no me cuadra|hay mas dinero del que dice|hacer el cierre|entregar turno|cuadre del dia|se me descuadro la plata|ya me voy a la casa que hago con la caja|conte y hay menos|al final del dia que hago
gasto: saque plata para comprar algo|pagar el agua y la luz|comprar materiales con la caja|le pague al mensajero|anotar una compra|meter mas plata a la caja|le pague al laboratorio|retirar efectivo|salida de efectivo|llevar el dinero al banco|compre tapabocas con la plata de la caja|mande por un almuerzo|le di plata al domiciliario|pague un recibo con lo que habia
anular-pago: puse un valor que no era|registre el pago dos veces|cobre doble|se lo puse a otro paciente|el abono quedo repetido|digite mal el pago|borrar un abono|quitar un recibo|reversar un pago|quedo mal el recibo|el pago era de otra persona|puse un cero de mas|puse 500 y eran 50|le cobre a quien no era|marque efectivo y era tarjeta
recibo: volver a sacar el recibo|el paciente perdio el recibo|darle otra vez el recibo|imprimir un recibo viejo|comprobante de un pago anterior|necesita soporte del pago|mandar el recibo|copia del recibo|se le boto el recibo|quiere que le de el papel del pago
cuotas: que pague cada mes|dividir el pago|pagar por partes|darle plazo|no puede pagar todo de una|pagar quincenal|fiar un tratamiento|pagos mensuales de ortodoncia|diferir el pago|no tiene toda la plata|quiere ir pagando poco a poco|me paga cada quincena
deben: quien esta atrasado|quienes no han pagado|cuanto falta por pagar|saldo de un paciente|cobrar a los que deben|lista de deudores|a quien tengo que cobrarle|cuanto le falta al paciente|a quien le tengo que cobrar este mes|quien me quedo debiendo|se fue sin pagar todo
verificar: me hicieron una transferencia|como se si llego la plata|dice pendiente|revisar las transferencias|el nequi no ha entrado|confirmar un pago del banco|dice que ya transfirio
varios-medios: paga con dos tarjetas|un poco en efectivo y otro poco por transferencia|combinar formas de pago|mitad y mitad|parte en nequi
saldo-favor: me dio plata de mas|dejo plata adelantada|le sobro dinero|tiene plata a favor|usar lo que ya habia pagado|pago antes de empezar
devolucion: regresarle la plata|devolverle lo que pago|ya no quiere el tratamiento y pide la plata|reintegrar un dinero|como hago un reembolso|no se hizo el tratamiento y hay que devolverle|quiere que le regrese lo que dio
factura: necesita factura|sacar factura|factura con nit|se conecta con la dian|mandar la factura|sirve para facturar|factura a nombre de una empresa

rips: hacer los rips|generar los rips del mes|sacar el archivo para el ministerio|mandar los rips|preparar el json|radicar en la eps
rips-falta: no me deja generar el rips|me sale rojo en rips|faltan datos en el rips|me devolvieron los rips|el rips tiene errores|rechazaron el archivo
que-es-rips: eso de los rips que es|quien tiene que hacer rips|es obligatorio el rips|un particular hace rips
reportes: cuanto hemos facturado|cuanta plata entro hoy|resumen del mes|cuanto se hizo la semana pasada|cuantos pacientes atendimos|ver las ventas|balance del mes|como va el negocio|que servicio se vende mas|cuanto hicimos este mes|como nos fue en enero|cuanta gente vino
comisiones: cuanto le pago al doctor|cuanto le toca al especialista|porcentaje de la doctora|sacar la cuenta de lo que hizo cada odontologo|pagarle por lo que atendio|honorarios del ortodoncista

logotipo: que salga mi logo|poner el nombre de mi consultorio|cambiar la direccion que sale en los recibos|poner el nit|mis datos en los papeles|imagen de la clinica|cambiar el telefono de la clinica
firma-presupuesto: que salga mi firma|guardar mi firma|subir la firma|la firma sale vacia en la cotizacion|poner sello y firma
servicios: subirle el precio a algo|agregar un tratamiento a la lista|la limpieza ahora vale mas|crear un servicio nuevo|poner lo que cobro|actualizar tarifas de este ano|cambiar lo que vale una consulta|donde estan los precios|quitar un servicio de la lista|ya no cobro lo mismo|subimos los precios en enero
profesional: va a entrar un doctor nuevo|contratamos un ortodoncista|que salga la doctora en la agenda|poner otro consultorio en la agenda|agregar higienista|entro un odontologo nuevo
motivos: cuanto dura cada cita|que la consulta dure media hora|cambiar el color de la cita|agregar tipo de consulta|las citas salen muy cortas|citas de una hora
qr: que me paguen por nequi|poner mi codigo qr|recibir transferencias|agregar daviplata|donde pongo la cuenta de ahorros|cobrar con codigo|poner mi numero de nequi|que me consignen directo|quiero que paguen con el celular
mensaje-whatsapp: cambiar lo que dice el mensaje|escribir otro texto en el recordatorio|personalizar el aviso|agregar la direccion al mensaje
sedes: tengo dos consultorios|abri otra sede|manejar otra clinica|atiendo en dos ciudades

contrasena: se me olvido la contrasena|no recuerdo la clave|no me deja entrar|quiero otra clave|poner una contrasena mas facil|me sale contrasena incorrecta|alguien sabe mi clave|puse la clave y dice que no es|la recepcionista no se acuerda de su clave
usuarios: entro una secretaria nueva|darle acceso a mi socio|renuncio la recepcionista|que ya no pueda entrar|despedi a un empleado|crearle cuenta a la auxiliar|cambiarle los permisos a alguien|que mi asistente tenga su propio usuario|agregar otra persona al sistema|quitarle el acceso|contrate a una muchacha para la recepcion|la nueva empieza el lunes|ya no trabaja con nosotros|como le doy entrada a mi ayudante
suscripcion: cuando tengo que pagar|como pago pascaldent|a donde consigno|hasta cuando tengo pago|ya pague la mensualidad|ver mi plan|se me va a vencer|recibo de mi suscripcion|donde les consigno a ustedes|como les pago este mes|ya les pague
precio: que vale pascaldent|es gratis|hay plan mas barato|cuanto pago al mes por esto|que planes tienen|cobran por usuario|quiero el plan completo
terminar: no quiero seguir|dejar de usar pascaldent|quiero cancelar el servicio|cerrar mi cuenta|me quiero salir|no voy a renovar|retirarme del servicio
salir: como me salgo|cerrar la cuenta en este computador|entrar con otro usuario|dejar la sesion cerrada
guardado: se guarda automatico|perdi lo que estaba escribiendo|se me cerro sin guardar|se pierde si apago el computador|donde quedo lo que escribi|si se me dana el equipo pierdo todo|en donde se guarda todo
seguridad: alguien mas puede ver mis pacientes|otras clinicas ven lo mio|me pueden robar los datos|que tan seguro es|donde esta guardada la informacion|cumple con la ley de datos|quien puede ver la informacion de mi clinica|ustedes ven mis pacientes|es seguro guardar aqui
descargar-datos: sacar todo a excel|quiero una copia de todo|si me voy que pasa con mis datos|bajar la base de datos|tener un respaldo|lista de pacientes en excel|exportar las historias|guardar todo en mi computador|pasar todo a otro programa
`;

export const FRASES: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  TEXTO.split("\n").filter((l) => l.includes(":")).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).split("|").map((f) => f.trim())]),
);
