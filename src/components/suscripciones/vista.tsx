import { Badge } from "@/components/ui/badge";
import { fechaLarga } from "@/lib/agenda/tiempo";
import { formatCop } from "@/lib/admin-schemas";
import { ESTADO_SUSCRIPCION, medioTexto, type PagoSuscripcion, type Suscripcion } from "@/lib/suscripciones";

export function EstadoSus({ s }: { s: Pick<Suscripcion, "estado"> }) {
  const e = ESTADO_SUSCRIPCION[s.estado];
  return <Badge tone={e.tono}>{e.texto}</Badge>;
}

export function ResumenSus({ s }: { s: Suscripcion }) {
  const filas: [string, string][] = [
    ["Plan", s.plan],
    ["Vence", s.vence ? fechaLarga(s.vence, true) : "Sin fecha"],
    ["Profesionales activos", `${s.profesionales} (${s.incluidos} ${s.incluidos === 1 ? "incluido" : "incluidos"})`],
    ["Precio base", formatCop(s.precio_base)],
    ["Profesionales adicionales", s.adicionales ? `${s.adicionales} × ${formatCop(s.precio_adicional)}` : "Ninguno"],
  ];
  return (
    <section aria-label="Resumen" className="rounded-lg border border-linea bg-superficie p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-2xl font-bold text-marino-900" data-datos="">{formatCop(s.valor_mes)} <span className="text-base font-normal text-tinta-suave">al mes</span></p>
        <EstadoSus s={s} />
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {filas.map(([t, d]) => <div key={t}><dt className="text-sm text-tinta-suave">{t}</dt><dd className="text-base font-semibold" data-datos="">{d}</dd></div>)}
      </dl>
    </section>
  );
}

export function PagosSus({ pagos, accion }: { pagos: PagoSuscripcion[]; accion?: (p: PagoSuscripcion) => React.ReactNode }) {
  if (!pagos.length) return <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-5 text-base text-tinta-suave">Aún no hay pagos registrados.</p>;
  return (
    <ul className="grid gap-3">
      {pagos.map((p) => (
        <li key={p.id} className="rounded-lg border border-linea bg-superficie p-4 text-base">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-lg font-bold" data-datos=""><span className={p.anulado_at ? "line-through" : undefined}>{formatCop(p.valor)}</span></p>
            {p.anulado_at ? <Badge tone="peligro">Anulado</Badge> : null}
          </div>
          <p>Del {fechaLarga(p.desde, true)} al {fechaLarga(p.hasta, true)}</p>
          <p className="text-tinta-suave">Plan {p.plan_nombre}{p.adicionales ? ` + ${p.adicionales} ${p.adicionales === 1 ? "profesional" : "profesionales"}` : ""} · {medioTexto(p.medio)}{p.referencia ? ` ${p.referencia}` : ""} · pagado el {fechaLarga(p.pagado_el, true)}</p>
          {p.valor !== p.valor_calculado ? <p className="text-tinta-suave" data-datos="">Valor calculado: {formatCop(p.valor_calculado)}</p> : null}
          {p.motivo_anulacion ? <p>Motivo: {p.motivo_anulacion}</p> : null}
          {accion?.(p)}
        </li>
      ))}
    </ul>
  );
}
