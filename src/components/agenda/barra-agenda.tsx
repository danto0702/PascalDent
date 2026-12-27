"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { diasDeSemana, fechaCorta, fechaLarga, nombreDia, sumarDias } from "@/lib/agenda/tiempo";
import type { Profesional, Sillon } from "@/lib/agenda/tipos";
import { hrefAgenda, type EstadoUrl } from "@/lib/agenda/url";
import { Select } from "@/components/ui/select";

interface Props {
  estado: EstadoUrl;
  hoy: string;
  profesionales: Profesional[];
  sillones: Sillon[];
  seleccion: string | null;
  onNueva: () => void;
}

const enlaceBase = "inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-base font-semibold";

function Segmento({ activo, href, children }: { activo: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} replace aria-current={activo ? "true" : undefined} className={cn(enlaceBase, "px-4", activo ? "bg-marino-900 text-white" : "text-marino-900 hover:bg-marino-50")}>
      {children}
    </Link>
  );
}

export function BarraAgenda({ estado, hoy, profesionales, sillones, seleccion, onNueva }: Props) {
  const router = useRouter();
  const paso = estado.vista === "semana" ? 7 : 1;
  const ir = (cambios: Partial<EstadoUrl>) => hrefAgenda(estado, cambios, hoy);
  const dias = diasDeSemana(estado.fecha);
  const largo = fechaLarga(estado.fecha, true);
  const titulo = estado.vista === "semana" ? `Semana del ${fechaCorta(dias[0])} al ${fechaCorta(dias[6])}` : largo.charAt(0).toUpperCase() + largo.slice(1);
  const corto = estado.vista === "semana"
    ? `${dias[0].slice(5, 7) === dias[6].slice(5, 7) ? Number(dias[0].slice(8)) : fechaCorta(dias[0])}–${fechaCorta(dias[6])}`
    : `${nombreDia(estado.fecha, true)} ${fechaCorta(estado.fecha)}`;
  const esHoy = estado.vista === "semana" ? dias.includes(hoy) : estado.fecha === hoy;
  const profs = profesionales.filter((p) => p.activo).map((p) => ({ id: p.id, nombre: p.nombre }));
  const sills = sillones.filter((s) => s.activa).map((s) => ({ id: s.id, nombre: s.name }));
  const enSillon = estado.vista === "dia" && estado.modo === "sillon";
  const opciones = enSillon ? sills : profs;
  // En el celular un solo selector elige de quién (o de qué sillón) es la agenda. Con un profesional y un sillón no hay qué elegir.
  const movil = estado.vista === "semana" ? profs : profs.length > 1 || sills.length > 1 || enSillon ? [...profs, ...sills] : [];
  // Con un solo profesional y un solo sillón no hay nada que comparar: se oculta el cambio de columnas.
  const variasColumnas = profesionales.filter((p) => p.activo).length > 1 || sillones.filter((s) => s.activa).length > 1 || estado.modo === "sillon";

  return (
    <section aria-label="Controles de la agenda" className="grid gap-2 md:gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 items-center rounded-lg border border-linea-fuerte bg-superficie max-md:flex-1 max-md:basis-44 md:gap-1 md:p-1">
          <Link href={ir({ fecha: sumarDias(estado.fecha, -paso) })} replace aria-label={estado.vista === "semana" ? "Semana anterior" : "Día anterior"} className={"inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-marino-900 hover:bg-marino-50"}>
            <ChevronLeft aria-hidden="true" className="size-6" />
          </Link>
          <label className="relative flex min-h-11 min-w-0 flex-1 items-center justify-center">
            <span className="sr-only">Elegir el día</span>
            <span aria-hidden="true" className="datos px-2 text-center text-base font-bold text-marino-900 max-md:hidden sm:min-w-[17rem]">{titulo}</span>
            <span aria-hidden="true" className="datos text-center text-base leading-tight font-bold text-marino-900 md:hidden">{corto}</span>
            <input
              type="date"
              value={estado.fecha}
              onChange={(e) => e.target.value && router.replace(ir({ fecha: e.target.value }))}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              aria-label="Elegir el día"
            />
          </label>
          <Link href={ir({ fecha: sumarDias(estado.fecha, paso) })} replace aria-label={estado.vista === "semana" ? "Semana siguiente" : "Día siguiente"} className={"inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-marino-900 hover:bg-marino-50"}>
            <ChevronRight aria-hidden="true" className="size-6" />
          </Link>
        </div>
        <Link href={ir({ fecha: hoy })} replace className={cn(enlaceBase, "max-md:hidden border border-marino-900 bg-superficie text-marino-900 hover:bg-marino-50")}>Hoy</Link>
        <button type="button" onClick={onNueva} className={cn(enlaceBase, "ml-auto gap-2 border border-amarillo-500 max-md:min-h-12 max-md:gap-1 max-md:px-3 bg-amarillo-400 text-marino-900 shadow-sm hover:bg-amarillo-300")}>
          <Plus aria-hidden="true" className="size-5" />Nueva cita
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 md:gap-x-4">
        <div role="group" aria-label="Vista" className="flex gap-1 rounded-lg border border-linea-fuerte bg-superficie p-1">
          <Segmento activo={estado.vista === "dia"} href={ir({ vista: "dia", col: null })}>Día</Segmento>
          <Segmento activo={estado.vista === "semana"} href={ir({ vista: "semana", col: estado.modo === "profesional" ? estado.col : null })}>Semana</Segmento>
        </div>
        {movil.length > 1 ? (
          <Select aria-label="Qué agenda ver" value={`${enSillon ? "s" : "p"}:${seleccion ?? ""}`} className="w-auto min-w-0 flex-1 basis-28 md:hidden"
            onChange={(e) => { const [tipo, id] = e.target.value.split(":"); router.replace(ir({ modo: tipo === "s" ? "sillon" : "profesional", col: id })); }}>
            <optgroup label="Por profesional">{profs.map((o) => <option key={o.id} value={`p:${o.id}`}>{o.nombre}</option>)}</optgroup>
            {estado.vista === "dia" && sills.length ? <optgroup label="Por sillón">{sills.map((o) => <option key={o.id} value={`s:${o.id}`}>{o.nombre}</option>)}</optgroup> : null}
          </Select>
        ) : null}
        {esHoy ? null : <Link href={ir({ fecha: hoy })} replace className={cn(enlaceBase, "border border-marino-900 bg-superficie px-3 text-marino-900 md:hidden")}>Hoy</Link>}
        {estado.vista === "dia" && variasColumnas ? (
          <div role="group" aria-label="Columnas" className="flex gap-1 max-md:hidden rounded-lg border border-linea-fuerte bg-superficie p-1">
            <Segmento activo={estado.modo === "profesional"} href={ir({ modo: "profesional", col: null })}>Por profesional</Segmento>
            <Segmento activo={estado.modo === "sillon"} href={ir({ modo: "sillon", col: null })}>Por sillón</Segmento>
          </div>
        ) : null}
        {opciones.length > 1 && estado.vista === "semana" ? (
          <div className="flex min-w-0 items-center gap-2 max-md:hidden">
            <label htmlFor="agenda-col" className="shrink-0 text-base font-semibold text-tinta">Profesional</label>
            <Select id="agenda-col" value={seleccion ?? ""} onChange={(e) => router.replace(ir({ col: e.target.value }))} className="min-w-0 max-w-64">
              {opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
            </Select>
          </div>
        ) : null}
      </div>
    </section>
  );
}
