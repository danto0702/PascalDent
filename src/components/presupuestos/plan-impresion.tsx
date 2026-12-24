import { EncabezadoImpresion, DatosPacienteImpresion } from "@/components/historia/encabezado-impresion";
import { cn } from "@/lib/cn";
import { fechaHora } from "@/lib/historia/formato";
import type { Membrete } from "@/lib/membrete/membrete";
import { PieMembrete } from "@/components/membrete/membrete";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { ESTADO_ITEM_LABEL, ESTADO_PLAN_LABEL } from "@/lib/presupuestos/estados";
import { fechaLargaIso, tituloPlan, ubicacionItem } from "@/lib/presupuestos/resumen";
import type { PlanCompleto } from "@/lib/presupuestos/tipos";
import type { PacienteFila } from "@/lib/pacientes/tipos";

/** Presupuesto imprimible: encabezado de la clínica, paciente, servicios, totales y, si existe, la aceptación con su firma. */
export function PlanImpresion({ clinica, paciente, plan, firmaDataUrl, firmaClinica, impresoEn }: { clinica: Membrete; paciente: PacienteFila; plan: PlanCompleto; firmaDataUrl: string | null; /** Firma guardada del profesional o de la clínica. */ firmaClinica: { nombre: string; cargo: string | null; dataUrl: string } | null; impresoEn: string }) {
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
      {/* En el celular la tabla no cabe: cada servicio va en su bloque. En papel siempre sale la tabla. */}
      <ul className="divide-y divide-linea border-b border-linea text-base sm:hidden print:hidden">
        {items.map((i) => (
          <li key={i.id} className="py-2">
            <div className="flex items-start justify-between gap-3"><span className="min-w-0 font-semibold">{i.descripcion}</span><span className="datos shrink-0 font-semibold">{formatoCop(i.total)}</span></div>
            <p className="datos text-sm text-tinta-suave">{[ubicacionItem(i), i.adicional && "Adicional", i.estado === "realizado" && ESTADO_ITEM_LABEL[i.estado]].filter(Boolean).join(" · ")}</p>
            <p className="datos text-sm text-tinta-suave">{i.cantidad} × {formatoCop(i.precio_unitario)}{i.descuento_monto > 0 ? ` · descuento ${formatoCop(i.descuento_monto)}` : ""}</p>
          </li>
        ))}
      </ul>
      <table className="mt-2 hidden w-full border-collapse text-base sm:table print:table">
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
              <td className="datos whitespace-nowrap px-2 py-1.5 text-right">{formatoCop(i.precio_unitario)}</td>
              <td className="datos whitespace-nowrap px-2 py-1.5 text-right">{i.descuento_monto > 0 ? formatoCop(i.descuento_monto) : "—"}</td>
              <td className="datos whitespace-nowrap py-1.5 pl-2 text-right font-semibold">{formatoCop(i.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 ml-auto grid w-72 max-w-full gap-0.5 break-inside-avoid text-base">
        <p className="datos flex justify-between"><span>Subtotal</span><span>{formatoCop(plan.subtotal)}</span></p>
        {plan.descuento_total > 0 ? <p className="datos flex justify-between"><span>Descuentos</span><span>− {formatoCop(plan.descuento_total)}</span></p> : null}
        <p className="datos flex items-baseline justify-between border-t-2 border-marino-900 pt-1 text-marino-900"><span className="text-lg font-bold">Total</span><span className="text-2xl font-bold">{formatoCop(plan.total)}</span></p>
      </div>
      {plan.notas ? <p className="justificado mt-4 whitespace-pre-line rounded-md border border-linea px-3 py-2 text-base"><span className="font-semibold">Notas: </span>{plan.notas}</p> : null}

      <section aria-label="Aceptación" className={cn("mt-10 break-inside-avoid", firmaClinica && "grid gap-x-10 gap-y-6 sm:grid-cols-2 print:grid-cols-2", firmaClinica && "items-start")}>
        {a ? <p className="mb-2 text-base font-semibold sm:col-span-full print:col-span-full">Aceptado el <span className="datos">{fechaHora(a.aceptado_en)}</span> por un total de <span className="datos">{formatoCop(a.total_aceptado)}</span>.</p> : null}
        {a ? (
          <div className="text-base">
            {a.con_firma && firmaDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- la firma es una imagen privada incrustada como data URL
              <img src={firmaDataUrl} alt={`Firma de ${a.firmante_nombre}`} className="h-24 w-72 max-w-full object-contain object-bottom" />
            ) : null}
            {a.con_firma ? (
              <div className="w-72 max-w-full border-t-2 border-tinta pt-1">
                <p className="font-bold">{a.firmante_nombre}</p>
                <p>{a.firmante_tipo === "representante" ? `${a.firmante_parentesco} del paciente · ` : ""}Documento <span className="datos">{a.firmante_documento}</span></p>
              </div>
            ) : <p>Aceptado en la clínica, sin firma en el documento.</p>}
          </div>
        ) : (
          <div className={cn("grid gap-10 text-base", firmaClinica ? "pt-10 sm:pt-24 print:pt-24" : "grid-cols-2 pt-10")}>
            <p className="border-t-2 border-tinta pt-1">Firma del paciente (opcional)</p>
            {firmaClinica ? null : <p className="border-t-2 border-tinta pt-1">Fecha</p>}
          </div>
        )}
        {firmaClinica ? (
          <div className="text-base">
            {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada incrustada como data URL */}
            <img src={firmaClinica.dataUrl} alt={`Firma de ${firmaClinica.nombre}`} className="h-24 w-72 max-w-full object-contain object-bottom" />
            <div className="border-t-2 border-tinta pt-1"><p className="font-bold">{firmaClinica.nombre}</p>{firmaClinica.cargo ? <p>{firmaClinica.cargo}</p> : null}</div>
          </div>
        ) : null}
      </section>
      <PieMembrete m={clinica} className="mt-8">
        Documento generado desde PascalDent el {impresoEn.replace(/\.$/, "")}. Los valores están en pesos colombianos (COP). Este presupuesto no es una factura.
      </PieMembrete>
    </article>
  );
}
