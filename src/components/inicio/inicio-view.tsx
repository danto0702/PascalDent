import { BadgeCheck, CalendarClock, Check, ChevronRight, CircleAlert, FileClock, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { AvisoInstalar } from "@/components/instalar/instalacion";
import { Badge } from "@/components/ui/badge";
import { ESTADO_LABEL, ESTADO_TONO } from "@/lib/agenda/estados";
import { cn } from "@/lib/cn";
import { fraseEstados, pendientes, primerosPasos, vigila, type Paso, type Pendiente, type Resumen } from "@/lib/inicio/resumen";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { fechaLargaIso } from "@/lib/presupuestos/resumen";

const ICONO: Record<Pendiente["clave"], LucideIcon> = { verificar: BadgeCheck, confirmar: CalendarClock, cuotas: Wallet, presupuestos: FileClock };

const enlaceBoton = "inline-flex min-h-11 items-center justify-center rounded-lg border px-4 text-base font-semibold text-marino-900 no-underline";

function Atencion({ lista }: { lista: Pendiente[] }) {
  return (
    <section aria-labelledby="at-t" className="grid gap-2">
      <h2 id="at-t" className="text-xl font-bold text-marino-900">Necesita tu atención</h2>
      {lista.length === 0 ? (
        <p className="flex items-center gap-3 rounded-lg border border-exito-borde bg-exito-fondo p-4 text-base font-semibold text-exito">
          <Check aria-hidden="true" className="size-5 shrink-0" />Todo al día: no hay nada pendiente por ahora.
        </p>
      ) : (
        <ul className="divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie">
          {lista.map((p) => {
            const Icono = ICONO[p.clave];
            return (
              <li key={p.clave}>
                <Link href={p.href} className="flex min-h-16 items-center gap-3 p-3 no-underline hover:bg-amarillo-50 sm:px-4">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-amarillo-200 text-marino-900"><Icono aria-hidden="true" className="size-6" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold text-marino-900">{p.texto}</span>
                    <span className="datos block text-base text-tinta-suave">{p.detalle}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-marino-700" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PrimerosPasos({ pasos }: { pasos: Paso[] }) {
  const siguiente = pasos.find((p) => !p.listo);
  return (
    <section aria-labelledby="pp-t" className="grid gap-3 rounded-lg border-2 border-marino-900 bg-superficie p-4 sm:p-5">
      <div>
        <h2 id="pp-t" className="text-xl font-bold text-marino-900">Para empezar</h2>
        <p className="datos text-base text-tinta-suave">Llevas {pasos.filter((p) => p.listo).length} de {pasos.length} pasos.</p>
      </div>
      <ol className="divide-y divide-linea">
        {pasos.map((p, i) => (
          <li key={p.clave} className="flex flex-wrap items-center gap-3 py-3">
            <span aria-hidden="true" className={cn("datos flex size-10 shrink-0 items-center justify-center rounded-full border-2 text-base font-bold", p.listo ? "border-exito bg-exito-fondo text-exito" : "border-marino-900 text-marino-900")}>
              {p.listo ? <Check className="size-5" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1 basis-48">
              <span className="block text-lg font-bold text-marino-900">{p.titulo}{p.listo ? <span className="sr-only"> (hecho)</span> : null}</span>
              <span className="block text-base text-tinta-suave">{p.listo ? "Listo." : p.detalle}</span>
              {!p.listo && p.guia ? <Link href={`/ayuda/${p.guia}`} className="enlace inline-flex min-h-11 items-center text-base font-semibold">Ver cómo se hace<span className="sr-only">: {p.titulo}</span></Link> : null}
            </span>
            {p.listo ? null : (
              <Link href={p.href} className={cn(enlaceBoton, "w-full sm:w-auto", p === siguiente ? "border-amarillo-500 bg-amarillo-400 hover:bg-amarillo-300" : "border-marino-900 bg-superficie hover:bg-marino-50")}>
                Ir a este paso<span className="sr-only">: {p.titulo}</span>
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function AgendaHoy({ agenda }: { agenda: NonNullable<Resumen["agenda"]> }) {
  return (
    <section aria-labelledby="ah-t" className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="ah-t" className="text-xl font-bold text-marino-900">{agenda.solo_mias ? "Tus citas de hoy" : "Agenda de hoy"}</h2>
        {agenda.total > 0 ? <p className="datos text-base text-tinta-suave">{agenda.total} {agenda.total === 1 ? "cita" : "citas"}: {fraseEstados(agenda.por_estado)}</p> : null}
      </div>
      {agenda.sin_profesional ? (
        <p className="flex gap-3 rounded-lg border border-aviso-borde bg-aviso-fondo p-4 text-base text-aviso">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />Tu usuario todavía no está unido a un profesional de la agenda. Pídele al administrador que lo haga en Configuración.
        </p>
      ) : agenda.proximas.length === 0 ? (
        <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-4 text-base text-tinta-suave">{agenda.total > 0 ? "No quedan más citas pendientes por hoy." : "No hay citas para hoy."}</p>
      ) : (
        <ul className="divide-y divide-linea overflow-hidden rounded-lg border border-linea bg-superficie">
          {agenda.proximas.map((c) => (
            <li key={c.id} className="flex items-start gap-3 p-3 sm:px-4">
              <span className="datos w-14 shrink-0 text-lg font-bold text-marino-900">{c.hora}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="min-w-0 flex-1 basis-44">
                  <span className="block text-base font-semibold text-tinta">{c.paciente}</span>
                  <span className="block text-sm text-tinta-suave">{[c.motivo, agenda.solo_mias ? null : c.profesional].filter(Boolean).join(" · ")}</span>
                </span>
                <Badge tone={ESTADO_TONO[c.estado]}>{ESTADO_LABEL[c.estado]}</Badge>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div><Link href="/agenda" className={cn(enlaceBoton, "border-marino-900 bg-superficie hover:bg-marino-50")}>Abrir la agenda</Link></div>
    </section>
  );
}

function Fila({ etiqueta, valor, nota, href, enlace, children }: { etiqueta: string; valor: string; nota?: React.ReactNode; href?: string; enlace?: string; children?: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <dt className="text-base font-semibold text-tinta-suave">{etiqueta}</dt>
        <dd className="datos ml-auto text-2xl font-bold text-marino-900">{valor}</dd>
      </div>
      {nota ? <dd className="datos text-base text-tinta-suave">{nota}</dd> : null}
      {children}
      {href && enlace ? <dd><Link href={href} className="enlace inline-flex min-h-11 items-center text-base font-semibold">{enlace}</Link></dd> : null}
    </div>
  );
}

function Barra({ etiqueta, valor, tope, fuerte }: { etiqueta: string; valor: number; tope: number; fuerte?: boolean }) {
  return (
    <dd className="grid gap-0.5">
      <span className="datos flex justify-between gap-3 text-sm text-tinta-suave"><span>{etiqueta}</span><span className="font-semibold text-tinta">{formatoCop(valor)}</span></span>
      <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-superficie-2">
        <span className={cn("block h-full rounded-full", fuerte ? "bg-marino-900" : "bg-linea-fuerte")} style={{ width: `${tope > 0 ? Math.max(0, Math.min(100, (valor / tope) * 100)) : 0}%` }} />
      </span>
    </dd>
  );
}

function Cifras({ r }: { r: Resumen }) {
  const { caja, cartera, presupuestos, mes } = r;
  if (!caja && !cartera && !presupuestos && !mes) return null;
  return (
    <section aria-labelledby="ci-t" className="grid content-start gap-2">
      <h2 id="ci-t" className="text-xl font-bold text-marino-900">Cómo vamos</h2>
      <dl className="divide-y divide-linea rounded-lg border border-linea bg-superficie">
        {caja ? (
          <Fila etiqueta={caja.solo_mi_caja ? "Recaudado hoy en tu caja" : "Recaudado hoy"} valor={formatoCop(caja.recaudo_hoy)}
            nota={caja.caja_abierta ? "Tu caja está abierta." : "Tu caja está cerrada."} href="/caja" enlace={caja.caja_abierta ? "Ver la caja" : "Abrir mi caja"} />
        ) : null}
        {mes?.recaudo !== undefined ? (
          <Fila etiqueta="Este mes" valor={formatoCop(mes.recaudo)}>
            <Barra etiqueta={`Del 1 al ${fechaLargaIso(mes.hasta).replace(/ de \d{4}$/, "")}`} valor={mes.recaudo} tope={Math.max(mes.recaudo, mes.recaudo_anterior ?? 0)} fuerte />
            <Barra etiqueta={`Del 1 al ${fechaLargaIso(mes.anterior_hasta).replace(/ de \d{4}$/, "")}`} valor={mes.recaudo_anterior ?? 0} tope={Math.max(mes.recaudo, mes.recaudo_anterior ?? 0)} />
          </Fila>
        ) : null}
        {mes?.pacientes_nuevos !== undefined ? <Fila etiqueta="Pacientes nuevos este mes" valor={String(mes.pacientes_nuevos)} /> : null}
        {cartera ? (
          <Fila etiqueta="Por cobrar" valor={formatoCop(cartera.deuda_total)}
            nota={cartera.pacientes_con_deuda === 0 ? "Ningún paciente debe." : `${cartera.pacientes_con_deuda} ${cartera.pacientes_con_deuda === 1 ? "paciente con saldo pendiente" : "pacientes con saldo pendiente"}.`}
            href="/caja?pestana=cuentas" enlace="Ver quién debe" />
        ) : null}
        {presupuestos ? (
          <Fila etiqueta="Presupuestos sin respuesta" valor={String(presupuestos.esperando_respuesta)} href="/presupuestos?estado=presentado" enlace="Ver presupuestos presentados" />
        ) : null}
      </dl>
    </section>
  );
}

export function InicioView({ resumen }: { resumen: Resumen }) {
  const pasos = primerosPasos(resumen);
  const lista = pendientes(resumen);
  // Una clínica sin pacientes todavía no tiene nada «al día»: primero los pasos.
  const nueva = resumen.pasos?.pacientes === false;
  const hayAtencion = lista.length > 0 || (!nueva && vigila(resumen));
  const cifras = resumen.caja || resumen.cartera || resumen.presupuestos || resumen.mes;
  return (
    <div className={cn("grid items-start gap-6", cifras && "lg:grid-cols-[minmax(0,1fr)_22rem]")}>
      <div className="grid min-w-0 gap-6">
        <AvisoInstalar />
        {pasos.length ? <PrimerosPasos pasos={pasos} /> : null}
        {hayAtencion ? <Atencion lista={lista} /> : null}
        {resumen.agenda ? <AgendaHoy agenda={resumen.agenda} /> : null}
      </div>
      <Cifras r={resumen} />
    </div>
  );
}
