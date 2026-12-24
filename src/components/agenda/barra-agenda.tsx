"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { diasDeSemana, fechaCorta, fechaLarga, sumarDias } from "@/lib/agenda/tiempo";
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
  const opciones = estado.vista === "semana" || estado.modo === "profesional"
    ? profesionales.filter((p) => p.activo).map((p) => ({ id: p.id, nombre: p.nombre }))
    : sillones.filter((s) => s.activa).map((s) => ({ id: s.id, nombre: s.name }));
  // Con un solo profesional y un solo sillón no hay nada que comparar: se oculta el cambio de columnas.
  const variasColumnas = profesionales.filter((p) => p.activo).length > 1 || sillones.filter((s) => s.activa).length > 1 || estado.modo === "sillon";
  // En el computador la vista Día muestra todas las columnas; el selector solo hace falta en el celular y en la semana.
  const selectorSoloMovil = estado.vista === "dia";

  return (
    <section aria-label="Controles de la agenda" className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-linea-fuerte bg-superficie p-1">
          <Link href={ir({ fecha: sumarDias(estado.fecha, -paso) })} replace aria-label={estado.vista === "semana" ? "Semana anterior" : "Día anterior"} className={cn(enlaceBase, "min-w-11 px-0 text-marino-900 hover:bg-marino-50")}>
            <ChevronLeft aria-hidden="true" className="size-6" />
          </Link>
          <label className="relative flex min-h-11 min-w-0 flex-1 items-center justify-center">
            <span className="sr-only">Elegir el día</span>
            <span aria-hidden="true" className="datos px-2 text-center text-base font-bold text-marino-900 sm:min-w-[17rem]">{titulo}</span>
            <input
              type="date"
              value={estado.fecha}
              onChange={(e) => e.target.value && router.replace(ir({ fecha: e.target.value }))}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              aria-label="Elegir el día"
            />
          </label>
          <Link href={ir({ fecha: sumarDias(estado.fecha, paso) })} replace aria-label={estado.vista === "semana" ? "Semana siguiente" : "Día siguiente"} className={cn(enlaceBase, "min-w-11 px-0 text-marino-900 hover:bg-marino-50")}>
            <ChevronRight aria-hidden="true" className="size-6" />
          </Link>
        </div>
        <Link href={ir({ fecha: hoy })} replace className={cn(enlaceBase, "border border-marino-900 bg-superficie text-marino-900 hover:bg-marino-50")}>Hoy</Link>
        <button type="button" onClick={onNueva} className={cn(enlaceBase, "ml-auto gap-2 border border-amarillo-500 bg-amarillo-400 text-marino-900 shadow-sm hover:bg-amarillo-300")}>
          <Plus aria-hidden="true" className="size-5" />Nueva cita
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="Vista" className="flex gap-1 rounded-lg border border-linea-fuerte bg-superficie p-1">
          <Segmento activo={estado.vista === "dia"} href={ir({ vista: "dia", col: null })}>Día</Segmento>
          <Segmento activo={estado.vista === "semana"} href={ir({ vista: "semana", col: estado.modo === "profesional" ? estado.col : null })}>Semana</Segmento>
        </div>
        {estado.vista === "dia" && variasColumnas ? (
          <div role="group" aria-label="Columnas" className="flex gap-1 rounded-lg border border-linea-fuerte bg-superficie p-1">
            <Segmento activo={estado.modo === "profesional"} href={ir({ modo: "profesional", col: null })}>Por profesional</Segmento>
            <Segmento activo={estado.modo === "sillon"} href={ir({ modo: "sillon", col: null })}>Por sillón</Segmento>
          </div>
        ) : null}
        {opciones.length > 1 ? (
          <div className={cn("flex min-w-0 items-center gap-2", selectorSoloMovil && "md:hidden")}>
            <label htmlFor="agenda-col" className="shrink-0 text-base font-semibold text-tinta">{estado.vista === "dia" && estado.modo === "sillon" ? "Sillón" : "Profesional"}</label>
            <Select id="agenda-col" value={seleccion ?? ""} onChange={(e) => router.replace(ir({ col: e.target.value }))} className="min-w-0 max-w-64">
              {opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
            </Select>
          </div>
        ) : null}
      </div>
    </section>
  );
}
