import { EncabezadoMembrete, PieMembrete } from "@/components/membrete/membrete";
import { cn } from "@/lib/cn";
import { fechaHora } from "@/lib/historia/formato";
import { TEXTO_NO_FACTURA } from "@/lib/cobros/recibo";
import type { Recibo } from "@/lib/cobros/tipos";
import { formatoCop } from "@/lib/presupuestos/dinero";

export type FormatoRecibo = "media" | "tira";

/** Recibo de caja: se imprime en media carta o en tira de 80 mm. Todo sale de la copia inmutable que se guardó al cobrar. */
export function ReciboImpresion({ recibo, formato = "media" }: { recibo: Recibo; formato?: FormatoRecibo }) {
  const d = recibo.datos;
  const e = d.membrete ?? {};
  const m = { clinica: d.clinica, direccion: d.direccion, telefono: d.telefono, razonSocial: e.razon_social ?? null, nit: e.nit ?? null, ciudad: e.ciudad ?? null, correo: e.correo ?? null, web: e.web ?? null, pie: e.pie ?? null, logo: recibo.logo ?? null };
  const tira = formato === "tira";
  const anulado = recibo.estado === "anulado";
  return (
    <article aria-label={`Recibo de caja número ${recibo.numero}`} className={cn("relative mx-auto bg-superficie text-tinta", tira ? "w-[74mm] p-2 text-[13px] leading-5" : "w-full max-w-[128mm] p-5 text-base print:p-0")}>
      <EncabezadoMembrete m={m} tamano={tira ? "tira" : "media"} />

      <div className={cn("mt-3 flex items-baseline justify-between gap-2", tira && "flex-col items-center")}>
        <h2 className={cn("font-bold uppercase tracking-wide text-marino-900", tira ? "text-base" : "text-xl")}>Recibo de caja</h2>
        <p className={cn("datos font-bold text-marino-900", tira ? "text-lg" : "text-2xl")}>N.º {recibo.numero}</p>
      </div>
      <p className="datos mt-0.5 text-tinta-suave">{fechaHora(d.fecha)}</p>

      {anulado ? (
        <p role="alert" className="mt-3 rounded-md border-2 border-peligro bg-peligro-fondo px-3 py-2 text-center font-bold text-peligro">
          RECIBO ANULADO{recibo.anulado_en ? ` el ${fechaHora(recibo.anulado_en)}` : ""}
          {recibo.anulado_motivo ? <span className="block text-sm font-semibold">Motivo: {recibo.anulado_motivo}</span> : null}
        </p>
      ) : null}

      <section aria-label="Paciente" className="mt-3">
        <p className="text-sm font-semibold text-tinta-suave">Recibimos de</p>
        <p className="text-lg font-bold">{d.paciente}</p>
        <p className="datos text-tinta-suave">{d.documento}</p>
      </section>

      <section aria-label="Conceptos" className="mt-3">
        <p className="border-b border-linea-fuerte pb-0.5 text-sm font-semibold text-tinta-suave">Concepto</p>
        <ul className="divide-y divide-linea">
          {d.conceptos.map((c, i) => (
            <li key={i} className="flex items-start justify-between gap-3 py-1.5 break-inside-avoid">
              <span className="min-w-0">
                {c.descripcion}
                <span className="block text-sm text-tinta-suave">Presupuesto N.º {c.plan_numero}{c.plan_version > 1 ? ` (v${c.plan_version})` : ""}</span>
              </span>
              <span className="datos shrink-0 font-semibold">{formatoCop(c.monto)}</span>
            </li>
          ))}
          {d.a_favor > 0 ? (
            <li className="flex items-start justify-between gap-3 py-1.5">
              <span>{d.asignado === 0 ? "Anticipo (saldo a favor)" : "Excedente (saldo a favor)"}</span>
              <span className="datos shrink-0 font-semibold">{formatoCop(d.a_favor)}</span>
            </li>
          ) : null}
        </ul>
      </section>

      <section aria-label="Medios de pago" className="mt-3">
        <p className="border-b border-linea-fuerte pb-0.5 text-sm font-semibold text-tinta-suave">Medios de pago</p>
        <ul>
          {d.medios.map((m, i) => (
            <li key={i} className="flex justify-between gap-3 py-0.5">
              <span>
                {m.nombre}{m.referencia ? <span className="datos text-sm text-tinta-suave"> · ref. {m.referencia}</span> : null}
                {/* Solo el NOMBRE de la cuenta que se usó; el número no va en el recibo. */}
                {m.cuenta ? <span className="block text-sm text-tinta-suave">Cuenta: {m.cuenta}</span> : null}
              </span>
              <span className="datos font-semibold">{formatoCop(m.monto)}</span>
            </li>
          ))}
        </ul>
        <p className="datos mt-1 flex items-baseline justify-between border-t-2 border-marino-900 pt-1 text-marino-900">
          <span className="font-bold">Total recibido</span>
          <span className={cn("font-bold", tira ? "text-xl" : "text-2xl")}>{formatoCop(d.total)}</span>
        </p>
      </section>

      <section aria-label="Saldos" className="mt-3 rounded-md border border-linea px-3 py-2 text-sm break-inside-avoid">
        <p className="datos flex justify-between"><span>Saldo pendiente antes</span><span>{formatoCop(d.deuda_antes)}</span></p>
        <p className="datos flex justify-between font-bold"><span>Saldo pendiente después</span><span>{formatoCop(d.deuda_despues)}</span></p>
        {d.favor_despues > 0 || d.favor_antes > 0 ? <p className="datos flex justify-between"><span>Saldo a favor después</span><span>{formatoCop(d.favor_despues)}</span></p> : null}
      </section>

      {d.nota ? <p className="justificado mt-2 text-sm"><span className="font-semibold">Nota: </span>{d.nota}</p> : null}
      {d.cajero ? <p className="mt-3 text-sm text-tinta-suave">Recibido por {d.cajero}</p> : null}
      <PieMembrete m={m} className="mt-3"><p className="text-center font-semibold text-tinta">{TEXTO_NO_FACTURA}</p></PieMembrete>
    </article>
  );
}
