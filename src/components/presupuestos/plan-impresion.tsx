import { EncabezadoImpresion, DatosPacienteImpresion } from "@/components/historia/encabezado-impresion";
import { fechaHora } from "@/lib/historia/formato";
import type { EncabezadoClinicaPresupuesto } from "@/lib/presupuestos/data.server";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { ESTADO_ITEM_LABEL, ESTADO_PLAN_LABEL } from "@/lib/presupuestos/estados";
import { fechaLargaIso, tituloPlan, ubicacionItem } from "@/lib/presupuestos/resumen";
import type { PlanCompleto } from "@/lib/presupuestos/tipos";
import type { PacienteFila } from "@/lib/pacientes/tipos";

/** Presupuesto imprimible: encabezado de la clínica, paciente, servicios, totales y, si existe, la aceptación con su firma. */
export function PlanImpresion({ clinica, paciente, plan, firmaDataUrl, impresoEn }: { clinica: EncabezadoClinicaPresupuesto; paciente: PacienteFila; plan: PlanCompleto; firmaDataUrl: string | null; impresoEn: string }) {
  const items = plan.items.filter((i) => i.estado !== "anulado");
  const a = plan.aceptacion;
  return (
    <article className="relative mx-auto max-w-[210mm] bg-superficie p-6 text-tinta print:p-0">
      <EncabezadoImpresion clinica={clinica} titulo={tituloPlan(plan)} derecha={<>{ESTADO_PLAN_LABEL[plan.estado]}<br />Vigente hasta {fechaLargaIso(plan.vigencia_hasta)}</>} />
      {plan.estado === "anulado" || plan.estado === "vencido" ? (
        <p role="alert" className="mt-3 rounded-md border-2 border-peligro bg-peligro-fondo px-3 py-2 text-lg font-bold text-peligro">
          {plan.estado === "anulado" ? "PRESUPUESTO ANULADO" : "PRESUPUESTO VENCIDO"}{plan.estado_motivo ? `. Motivo: ${plan.estado_motivo}` : ""}
        </p>
      ) : null}
      <DatosPacienteImpresion paciente={paciente} />
      {plan.convenio_nombre ? <p className="mt-2 text-base"><span className="font-semibold">Convenio: </span>{plan.convenio_nombre}{plan.convenio_descuento_pct ? <span className="datos"> ({plan.convenio_descuento_pct} % de descuento)</span> : null}</p> : null}
      {plan.profesional_nombre ? <p className="mt-1 text-base"><span className="font-semibold">Profesional: </span>{plan.profesional_nombre}</p> : null}

      <h2 className="mt-5 border-b-2 border-marino-900 pb-1 text-xl font-bold text-marino-900">Servicios</h2>
      <table className="mt-2 w-full border-collapse text-base">
        <thead>
          <tr className="border-b border-linea-fuerte text-left text-sm text-tinta-suave">
            <th scope="col" className="py-1 pr-2 font-semibold">Servicio</th>
            <th scope="col" className="px-2 py-1 text-right font-semibold">Cant.</th>
            <th scope="col" className="px-2 py-1 text-right font-semibold">Valor unitario</th>
            <th scope="col" className="px-2 py-1 text-right font-semibold">Descuento</th>
            <th scope="col" className="py-1 pl-2 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className="break-inside-avoid border-b border-linea align-top">
              <td className="py-1.5 pr-2">{i.descripcion}{ubicacionItem(i) ? <span className="datos block text-sm text-tinta-suave">{ubicacionItem(i)}</span> : null}{i.adicional ? <span className="block text-sm text-tinta-suave">Adicional</span> : null}{i.estado === "realizado" ? <span className="block text-sm text-tinta-suave">{ESTADO_ITEM_LABEL[i.estado]}</span> : null}</td>
              <td className="datos px-2 py-1.5 text-right">{i.cantidad}</td>
              <td className="datos px-2 py-1.5 text-right">{formatoCop(i.precio_unitario)}</td>
              <td className="datos px-2 py-1.5 text-right">{i.descuento_monto > 0 ? formatoCop(i.descuento_monto) : "—"}</td>
              <td className="datos py-1.5 pl-2 text-right font-semibold">{formatoCop(i.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 ml-auto grid w-72 gap-0.5 break-inside-avoid text-base">
        <p className="datos flex justify-between"><span>Subtotal</span><span>{formatoCop(plan.subtotal)}</span></p>
        {plan.descuento_total > 0 ? <p className="datos flex justify-between"><span>Descuentos</span><span>− {formatoCop(plan.descuento_total)}</span></p> : null}
        <p className="datos flex items-baseline justify-between border-t-2 border-marino-900 pt-1 text-marino-900"><span className="text-lg font-bold">Total</span><span className="text-2xl font-bold">{formatoCop(plan.total)}</span></p>
      </div>
      {plan.notas ? <p className="mt-4 whitespace-pre-line rounded-md border border-linea px-3 py-2 text-base"><span className="font-semibold">Notas: </span>{plan.notas}</p> : null}

      <section aria-label="Aceptación" className="mt-10 break-inside-avoid">
        {a ? (
          <div className="grid gap-1 text-base">
            <p className="font-semibold">Aceptado el <span className="datos">{fechaHora(a.aceptado_en)}</span> por un total de <span className="datos">{formatoCop(a.total_aceptado)}</span>.</p>
            {a.con_firma && firmaDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- la firma es una imagen privada incrustada como data URL
              <img src={firmaDataUrl} alt={`Firma de ${a.firmante_nombre}`} className="h-24 w-72 object-contain" />
            ) : null}
            {a.con_firma ? (
              <div className="w-72 border-t-2 border-tinta pt-1">
                <p className="font-bold">{a.firmante_nombre}</p>
                <p>{a.firmante_tipo === "representante" ? `${a.firmante_parentesco} del paciente · ` : ""}Documento <span className="datos">{a.firmante_documento}</span></p>
              </div>
            ) : <p>Aceptado en la clínica, sin firma en el documento.</p>}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-10 pt-10 text-base">
            <p className="border-t-2 border-tinta pt-1">Firma del paciente (opcional)</p>
            <p className="border-t-2 border-tinta pt-1">Fecha</p>
          </div>
        )}
      </section>
      <footer className="mt-8 border-t border-linea-fuerte pt-2 text-xs text-tinta-suave">
        Documento generado desde PascalDent el {impresoEn}. Los valores están en pesos colombianos (COP). Este presupuesto no es una factura.
      </footer>
    </article>
  );
}
