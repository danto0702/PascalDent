import { ESTADO_LABEL } from "@/lib/agenda/estados";
import type { EstadoCita } from "@/lib/agenda/tipos";
import { celdaCsv, etiquetaOrigen } from "@/lib/cobros/reporte";
import type { FilaRecaudo } from "@/lib/cobros/tipos";
import { REGIMEN_LABEL, SEXO_LABEL, ZONA_LABEL } from "@/lib/pacientes/constantes";
import type { HojaXlsx } from "@/lib/pacientes/importar/archivo";
import { ESTADO_ITEM_LABEL, ESTADO_PLAN_LABEL } from "@/lib/presupuestos/estados";
import type { EstadoItem, EstadoPlan } from "@/lib/presupuestos/tipos";
import { momento, numero, texto, type Indice } from "./indice";
import type { Fila, Tablas } from "./leer";

type Celda = string | number;
type Columna = [titulo: string, ancho: number, valor: (f: Fila) => Celda];
const etiqueta = (mapa: Record<string, string>, v: unknown) => mapa[texto(v)] ?? texto(v);
const siNo = (v: unknown) => (v ? "Sí" : "No");
const mayuscula = (v: unknown) => texto(v).replace(/^./, (c) => c.toUpperCase());

/** Excel no acepta más de 32.767 letras en una celda. Lo completo queda en la historia y en «Para otro programa». */
const celda = (v: Celda): Celda => (typeof v === "string" && v.length > 32000 ? `${v.slice(0, 32000)}…` : v);

function hoja(nombre: string, filas: readonly Fila[] | undefined, orden: (f: Fila) => string, columnas: readonly Columna[]): HojaXlsx {
  const ordenadas = (filas ?? []).map((f) => [orden(f), f] as const).sort((a, b) => a[0].localeCompare(b[0], "es"));
  return { nombre, anchos: columnas.map((c) => c[1]), filas: [columnas.map((c) => c[0]), ...ordenadas.map(([, f]) => columnas.map((c) => celda(c[2](f))))] };
}

/** Las hojas de «Datos de la clínica.xlsx». */
export function armarHojas(t: Tablas, x: Indice): HojaXlsx[] {
  const profesionales = x.porId("professionals"), motivos = x.porId("visit_reasons"), sedes = x.porId("branches"), pagos = x.porId("payments"), cuotasDe = x.porId("installment_plans"), convenios = x.porId("agreements");
  const recibos = new Map((t.receipts ?? []).map((r) => [texto(r.payment_id), r]));
  const convenioDe = new Map((t.patient_agreements ?? []).map((r) => [texto(r.patient_id), texto(convenios.get(texto(r.agreement_id))?.nombre)]));
  const plan = (id: unknown) => { const p = x.planes.get(texto(id)); return p ? numero(p.numero) : ""; };
  const quien: Columna[] = [["Paciente", 32, (f) => x.paciente(f.patient_id)], ["Documento", 18, (f) => x.documento(f.patient_id)]];
  return [
    hoja("Pacientes", t.patients, (f) => `${texto(f.apellidos)} ${texto(f.nombres)}`, [
      ["Tipo de documento", 24, (f) => x.tipoDocumento(f.tipo_documento)], ["Número", 16, (f) => texto(f.numero_documento)], ["Apellidos", 24, (f) => texto(f.apellidos)], ["Nombres", 24, (f) => texto(f.nombres)],
      ["Nacimiento", 12, (f) => texto(f.fecha_nacimiento)], ["Sexo", 14, (f) => etiqueta(SEXO_LABEL, f.sexo)], ["Género", 14, (f) => texto(f.genero)], ["Celular", 15, (f) => texto(f.telefono_movil)], ["Teléfono fijo", 15, (f) => texto(f.telefono_fijo)],
      ["Correo", 28, (f) => texto(f.email)], ["Dirección", 30, (f) => texto(f.direccion)], ["Municipio", 20, (f) => x.municipio(f.municipio_codigo)], ["Zona", 10, (f) => etiqueta(ZONA_LABEL, f.zona)], ["EPS", 22, (f) => texto(f.eps)],
      ["Régimen", 14, (f) => etiqueta(REGIMEN_LABEL, f.regimen)], ["Convenio", 22, (f) => convenioDe.get(texto(f.id)) ?? ""], ["Ocupación", 20, (f) => texto(f.ocupacion)], ["Acudiente", 26, (f) => texto(f.acudiente_nombre)],
      ["Teléfono del acudiente", 20, (f) => texto(f.acudiente_telefono)], ["Parentesco", 14, (f) => texto(f.acudiente_parentesco)], ["Alertas médicas", 36, (f) => texto(f.alertas_medicas)], ["Observaciones", 36, (f) => texto(f.observaciones)],
      ["Autorizó el uso de sus datos", 26, (f) => siNo(f.consentimiento_datos)], ["Fecha de la autorización", 22, (f) => momento(f.consentimiento_fecha)], ["Estado", 10, (f) => mayuscula(f.estado)],
      ["Debe", 14, (f) => x.debe.get(texto(f.id)) ?? 0], ["Saldo a favor", 14, (f) => x.favor.get(texto(f.id)) ?? 0], ["Registrado", 17, (f) => momento(f.created_at)],
    ]),
    hoja("Citas", t.appointments, (f) => momento(f.inicio), [
      ["Inicio", 17, (f) => momento(f.inicio)], ["Fin", 17, (f) => momento(f.fin)], ...quien, ["Profesional", 26, (f) => texto(profesionales.get(texto(f.professional_id))?.nombre)], ["Motivo", 22, (f) => texto(motivos.get(texto(f.visit_reason_id))?.nombre)],
      ["Estado", 14, (f) => etiqueta(ESTADO_LABEL as Record<EstadoCita, string>, f.estado)], ["Motivo de cancelación", 28, (f) => texto(f.motivo_cancelacion)], ["Notas", 36, (f) => texto(f.notas)], ["Sobrecupo", 11, (f) => siNo(f.sobrecupo)],
      ["Sede", 18, (f) => texto(sedes.get(texto(f.branch_id))?.name)], ["Creada por", 22, (f) => x.usuario(f.creada_por)],
    ]),
    hoja("Presupuestos", t.treatment_plans, (f) => `${texto(f.numero).padStart(9, "0")} ${texto(f.version)}`, [
      ["Número", 10, (f) => numero(f.numero)], ["Versión", 9, (f) => numero(f.version)], ["Fecha", 17, (f) => momento(f.created_at)], ...quien, ["Profesional", 26, (f) => texto(f.profesional_nombre)], ["Convenio", 20, (f) => texto(f.convenio_nombre)],
      ["Estado", 13, (f) => etiqueta(ESTADO_PLAN_LABEL as Record<EstadoPlan, string>, f.estado)], ["Subtotal", 14, (f) => numero(f.subtotal)], ["Descuento", 14, (f) => numero(f.descuento_total)], ["Total", 14, (f) => numero(f.total)],
      ["Debe", 14, (f) => x.deudaPlan.get(texto(f.id)) ?? 0], ["Aceptado", 17, (f) => momento(f.aceptado_en)], ["Notas", 36, (f) => texto(f.notas)],
    ]),
    hoja("Tratamientos", t.treatment_plan_items, (f) => `${texto(plan(f.plan_id)).padStart(9, "0")} ${texto(x.planes.get(texto(f.plan_id))?.version)} ${texto(f.orden).padStart(5, "0")}`, [
      ["Presupuesto", 12, (f) => plan(f.plan_id)], ["Versión", 9, (f) => numero(x.planes.get(texto(f.plan_id))?.version)], ...quien, ["Tratamiento", 40, (f) => texto(f.descripcion)], ["CUPS", 10, (f) => texto(f.cups_codigo)], ["Diente", 8, (f) => (f.diente ? numero(f.diente) : "")],
      ["Superficie", 11, (f) => texto(f.superficie)], ["Cantidad", 10, (f) => numero(f.cantidad)], ["Precio", 13, (f) => numero(f.precio_unitario)], ["Descuento", 13, (f) => numero(f.descuento_monto)], ["Total", 13, (f) => numero(f.total)],
      ["Abonado", 13, (f) => x.pagadoItem.get(texto(f.id)) ?? 0], ["Estado", 12, (f) => etiqueta(ESTADO_ITEM_LABEL as Record<EstadoItem, string>, f.estado)], ["Realizado", 17, (f) => momento(f.realizado_en)], ["Realizado por", 24, (f) => x.usuario(f.realizado_por)],
    ]),
    hoja("Pagos", t.payment_lines, (f) => `${texto(pagos.get(texto(f.payment_id))?.created_at)} ${texto(f.id)}`, [
      ["Fecha", 17, (f) => momento(pagos.get(texto(f.payment_id))?.created_at)], ["Recibo", 10, (f) => { const r = recibos.get(texto(f.payment_id)); return r ? numero(r.numero) : ""; }],
      ["Paciente", 32, (f) => x.paciente(pagos.get(texto(f.payment_id))?.patient_id)], ["Documento", 18, (f) => x.documento(pagos.get(texto(f.payment_id))?.patient_id)], ["Medio", 18, (f) => x.medio(f.medio)], ["Valor", 14, (f) => numero(f.monto)],
      ["Referencia", 20, (f) => texto(f.referencia)], ["Cuenta", 24, (f) => texto(f.cuenta_nombre)], ["Estado", 11, (f) => mayuscula(pagos.get(texto(f.payment_id))?.estado)], ["Motivo de anulación", 30, (f) => texto(pagos.get(texto(f.payment_id))?.anulado_motivo)],
      ["Recibió", 24, (f) => texto(pagos.get(texto(f.payment_id))?.created_by_nombre)], ["Nota", 30, (f) => texto(pagos.get(texto(f.payment_id))?.nota)],
    ]),
    hoja("Devoluciones", t.credit_refunds, (f) => texto(f.created_at), [
      ["Fecha", 17, (f) => momento(f.created_at)], ...quien, ["Medio", 18, (f) => x.medio(f.medio)], ["Valor", 14, (f) => numero(f.monto)], ["Referencia", 20, (f) => texto(f.referencia)], ["Motivo", 36, (f) => texto(f.motivo)], ["Registró", 24, (f) => x.usuario(f.created_by)],
    ]),
    hoja("Cuotas", t.installments, (f) => `${texto(f.fecha_vencimiento)} ${texto(f.id)}`, [
      ["Vence", 12, (f) => texto(f.fecha_vencimiento)], ["Paciente", 32, (f) => x.paciente(cuotasDe.get(texto(f.installment_plan_id))?.patient_id)], ["Documento", 18, (f) => x.documento(cuotasDe.get(texto(f.installment_plan_id))?.patient_id)],
      ["Presupuesto", 12, (f) => plan(cuotasDe.get(texto(f.installment_plan_id))?.plan_id)], ["Cuota", 8, (f) => numero(f.numero)], ["Valor", 14, (f) => numero(f.valor)], ["Plan de cuotas", 15, (f) => mayuscula(cuotasDe.get(texto(f.installment_plan_id))?.estado)],
    ]),
    hoja("Caja", t.cash_movements, (f) => texto(f.created_at), [
      ["Fecha", 17, (f) => momento(f.created_at)], ["Tipo", 10, (f) => mayuscula(f.tipo)], ["Concepto", 24, (f) => etiquetaOrigen(f.origen as FilaRecaudo["origen"]) ?? texto(f.origen)], ["Medio", 18, (f) => x.medio(f.medio)],
      ["Valor", 14, (f) => (f.tipo === "egreso" ? -numero(f.monto) : numero(f.monto))], ["Referencia", 20, (f) => texto(f.referencia)], ["Motivo", 36, (f) => texto(f.motivo)], ["Caja de", 24, (f) => x.usuario(f.caja_user)], ["Registró", 24, (f) => x.usuario(f.user_id)],
    ]),
    hoja("Servicios", t.services, (f) => texto(f.nombre), [
      ["Servicio", 40, (f) => texto(f.nombre)], ["Código CUPS", 13, (f) => texto(f.cups_codigo)], ["Categoría", 20, (f) => texto(f.categoria)], ["Precio (COP)", 14, (f) => numero(f.precio_base)], ["Duración (min)", 14, (f) => (f.duracion_min ? numero(f.duracion_min) : "")], ["Activo", 9, (f) => siNo(f.activo)],
    ]),
    hoja("Equipo", t.professionals, (f) => texto(f.nombre), [
      ["Profesional", 30, (f) => texto(f.nombre)], ["Especialidad", 24, (f) => texto(f.especialidad)], ["Registro profesional", 20, (f) => texto(f.registro_profesional)], ["Activo", 9, (f) => siNo(f.activo)],
    ]),
  ];
}

/** Una tabla tal como está en la base, para pasarla a otro programa. */
export function tablaACsv(filas: readonly Fila[], omitir: readonly string[] = []): string {
  const columnas = [...new Set(filas.flatMap((f) => Object.keys(f)))].filter((c) => !omitir.includes(c));
  const valor = (v: unknown) => celdaCsv(typeof v === "number" ? v : v !== null && typeof v === "object" ? JSON.stringify(v) : texto(v));
  return `\ufeff${[columnas.join(";"), ...filas.map((f) => columnas.map((c) => valor(f[c])).join(";"))].join("\r\n")}`;
}
