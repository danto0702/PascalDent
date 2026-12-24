"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { ESTADO_BLOQUE, ESTADO_LABEL, ESTADO_TONO, sePuedeMover } from "@/lib/agenda/estados";
import { ajustarAIntervalo, distribuirCarriles, generarFilas, huecosFueraDeHorario, posicionBloque, pxPorMinuto, type Rango } from "@/lib/agenda/grilla";
import { aInstante, horaCorta, horaLegible, minutosDelDia } from "@/lib/agenda/tiempo";
import type { Cita, Motivo } from "@/lib/agenda/tipos";
import type { CambioCita, Columna } from "./tipos-vista";
import { useAhora } from "./uso-ahora";

interface Props {
  columnas: Columna[];
  rango: Rango;
  intervalo: number;
  timezone: string;
  motivos: ReadonlyMap<string, Motivo>;
  citaSeleccionada: string | null;
  onHueco: (columna: Columna, minutos: number) => void;
  onCita: (cita: Cita) => void;
  onCambio: (cambio: CambioCita) => void;
  etiqueta: string;
}

type Arrastre = { id: string; tipo: "mover" | "redimensionar"; inicio: number; fin: number; columna: number } | null;

const UMBRAL_PX = 5;

/** Grilla de horas con columnas. Toque en un hueco = nueva cita; arrastrar (solo con mouse) mueve o redimensiona. */
export function GrillaAgenda({ columnas, rango, intervalo, timezone, motivos, citaSeleccionada, onHueco, onCita, onCambio, etiqueta }: Props) {
  const pxMin = pxPorMinuto(intervalo);
  const alto = (rango.fin - rango.inicio) * pxMin;
  const filas = useMemo(() => generarFilas(rango, intervalo), [rango, intervalo]);
  const ahora = useAhora(timezone);
  const contenedor = useRef<HTMLDivElement>(null);
  const cuerpos = useRef<Array<HTMLDivElement | null>>([]);
  const [arrastre, setArrastre] = useState<Arrastre>(null);
  const arrastreRef = useRef<Arrastre>(null);
  const yaDesplazado = useRef(false);
  const suprimirClick = useRef(false);

  // La semana abre con el día de hoy (o el primero) a la vista.
  const primera = columnas[0]?.clave;
  const hoyListo = !!ahora;
  useEffect(() => {
    const c = contenedor.current;
    const i = columnas.findIndex((x) => x.href && x.fecha === ahora?.fecha);
    if (c) c.scrollLeft = i > 0 ? i * (cuerpos.current[i]?.offsetWidth ?? 0) : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al cambiar de semana o de vista, no con cada minuto
  }, [primera, hoyListo]);

  // Al abrir, lleva la vista a la hora actual (si es hoy) o al inicio de la jornada.
  useEffect(() => {
    if (yaDesplazado.current || !contenedor.current) return;
    if (ahora && columnas.some((c) => c.fecha === ahora.fecha)) {
      contenedor.current.scrollTop = Math.max(0, (ahora.minutos - rango.inicio - 60) * pxMin);
    }
    if (ahora) yaDesplazado.current = true;
  }, [ahora, columnas, rango.inicio, pxMin]);

  function iniciarArrastre(e: React.PointerEvent, cita: Cita, tipo: "mover" | "redimensionar", indiceColumna: number) {
    // Arrastrar es solo de escritorio (mouse); en pantallas táctiles se usa el botón «Reprogramar».
    if (e.pointerType !== "mouse" || e.button !== 0 || !sePuedeMover(cita.estado)) return;
    const y0 = e.clientY;
    const x0 = e.clientX;
    const inicio0 = minutosDelDia(cita.inicio, timezone);
    const dur = Math.round((Date.parse(cita.fin) - Date.parse(cita.inicio)) / 60000);
    let movido = false;
    e.stopPropagation();

    const mover = (ev: PointerEvent) => {
      const dy = ev.clientY - y0;
      if (!movido && Math.abs(dy) < UMBRAL_PX && Math.abs(ev.clientX - x0) < UMBRAL_PX) return;
      movido = true;
      let columna = indiceColumna;
      if (tipo === "mover") {
        const hallada = cuerpos.current.findIndex((el) => el && ev.clientX >= el.getBoundingClientRect().left && ev.clientX < el.getBoundingClientRect().right);
        if (hallada >= 0) columna = hallada;
      }
      const delta = dy / pxMin;
      let inicio: number;
      let fin: number;
      if (tipo === "mover") {
        inicio = Math.min(Math.max(ajustarAIntervalo(inicio0 + delta, intervalo), rango.inicio), rango.fin - Math.min(dur, rango.fin - rango.inicio));
        fin = inicio + dur;
      } else {
        inicio = inicio0;
        fin = Math.min(Math.max(ajustarAIntervalo(inicio0 + dur + delta, intervalo), inicio0 + intervalo), rango.fin);
      }
      const estado = { id: cita.id, tipo, inicio, fin, columna };
      arrastreRef.current = estado;
      setArrastre(estado);
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
      const fin = arrastreRef.current;
      arrastreRef.current = null;
      setArrastre(null);
      if (!movido || !fin) return; // un clic sin arrastre lo atiende onClick
      suprimirClick.current = true;
      setTimeout(() => void (suprimirClick.current = false), 0);
      const col = columnas[fin.columna];
      const cambioDeColumna = fin.columna !== indiceColumna;
      if (!cambioDeColumna && fin.inicio === inicio0 && fin.fin === inicio0 + dur) return;
      onCambio({ cita, inicio: aInstante(col.fecha, fin.inicio, timezone).getTime(), fin: aInstante(col.fecha, fin.fin, timezone).getTime(), columna: col });
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
  }

  // En el celular la semana no cabe entera: cada día guarda un ancho legible y se desliza hacia el lado.
  const semana = columnas.some((c) => c.href);
  const anchoColumna = semana ? "min-w-[7rem] flex-1 md:min-w-[11rem]" : "min-w-0 flex-1 md:min-w-[11rem]";
  return (
    <div
      ref={contenedor}
      role="region"
      aria-label={etiqueta}
      className="relative max-h-[calc(100dvh-17rem)] min-h-[28rem] overflow-auto rounded-lg border border-linea-fuerte bg-superficie shadow-sm lg:max-h-[calc(100dvh-14rem)]"
    >
      <div className={cn("flex min-w-full md:min-w-(--ancho)", semana && "max-md:w-max")} style={{ "--ancho": `calc(4.25rem + ${columnas.length} * 11rem)` } as React.CSSProperties}>
        {/* Eje de horas */}
        <div className="sticky left-0 z-20 w-[4.25rem] shrink-0 border-r border-linea-fuerte bg-superficie-2">
          <div className="sticky top-0 z-30 h-[3.75rem] border-b border-linea-fuerte bg-superficie-2" />
          <div className="relative" style={{ height: alto }} aria-hidden="true">
            {filas.map((m) => (
              <div key={m} className={cn("absolute right-2 -translate-y-1/2 text-xs leading-none", m % 60 === 0 ? "font-bold text-tinta" : "text-tinta-suave")} style={{ top: (m - rango.inicio) * pxMin + (m === rango.inicio ? 8 : 0) }}>
                <span className="datos">{m % 60 === 0 ? horaCorta(m) : `:${String(m % 60).padStart(2, "0")}`}</span>
              </div>
            ))}
            {ahora && columnas.some((c) => c.fecha === ahora.fecha) && ahora.minutos >= rango.inicio && ahora.minutos <= rango.fin ? (
              <div className="absolute right-0 z-10 -translate-y-1/2 rounded-l-md bg-amarillo-400 px-1.5 py-0.5 text-xs font-bold leading-none text-marino-900" style={{ top: (ahora.minutos - rango.inicio) * pxMin }}>
                <span className="datos">{horaCorta(ahora.minutos)}</span>
              </div>
            ) : null}
          </div>
        </div>

        {columnas.map((col, ci) => {
          const items = col.citas.map((c) => ({ c, inicio: Math.max(minutosDelDia(c.inicio, timezone), rango.inicio), fin: Math.min(Math.max(minutosDelDia(c.fin, timezone), minutosDelDia(c.inicio, timezone) + 1), rango.fin) }));
          const carriles = distribuirCarriles(items.map((x) => ({ ...x, inicio: x.inicio, fin: x.fin })));
          const fuera = huecosFueraDeHorario(rango, col.tramos);
          const esHoy = ahora?.fecha === col.fecha;
          const fantasma = arrastre && arrastre.columna === ci ? arrastre : null;
          return (
            <div key={col.clave} className={cn(anchoColumna, "border-r border-linea last:border-r-0", col.ocultaEnMovil && "max-md:hidden")} data-columna={col.clave}>
              <div className={cn("sticky top-0 z-20 flex h-[3.75rem] flex-col justify-center border-b border-linea-fuerte px-2 text-center", esHoy ? "bg-amarillo-50" : "bg-superficie-2")}>
                {col.href ? (
                  <Link href={col.href} className={cn("rounded-md px-1 leading-tight font-bold text-marino-900 hover:bg-marino-50", !col.festivo && "min-h-11 py-0.5")}>
                    <span className="block truncate text-base">{col.titulo}</span>
                    {col.subtitulo ? <span className="block truncate text-xs font-normal text-tinta-suave">{col.subtitulo}</span> : null}
                  </Link>
                ) : (
                  <>
                    <span className="flex items-center justify-center gap-2 truncate text-base font-bold text-marino-900">
                      {col.color ? <span aria-hidden="true" className="size-3 shrink-0 rounded-full border border-white shadow-[0_0_0_1px_var(--color-linea-fuerte)]" style={{ background: col.color }} /> : null}
                      <span className="truncate">{col.titulo}</span>
                    </span>
                    {col.subtitulo ? <span className="truncate text-xs text-tinta-suave">{col.subtitulo}</span> : null}
                  </>
                )}
                {col.festivo ? <span className="truncate text-xs leading-tight font-semibold text-aviso">Festivo: {col.festivo}</span> : null}
              </div>

              <div
                ref={(el) => void (cuerpos.current[ci] = el)}
                className="relative"
                style={{ height: alto }}
              >
                {/* Huecos tocables */}
                {filas.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onHueco(col, m)}
                    aria-label={`Agendar a las ${horaLegible(m)}, ${col.titulo}`}
                    className={cn(
                      "absolute inset-x-0 block cursor-pointer rounded-none border-t focus-visible:z-10",
                      m % 60 === 0 ? "border-linea-fuerte/60" : "border-linea",
                      "hover:bg-amarillo-50 focus-visible:bg-amarillo-50",
                    )}
                    style={{ top: (m - rango.inicio) * pxMin, height: intervalo * pxMin }}
                  />
                ))}

                {/* Fuera de horario */}
                {fuera.map((h) => {
                  const p = posicionBloque(h.inicio, h.fin, rango, pxMin);
                  return <div key={h.inicio} aria-hidden="true" className="pointer-events-none absolute inset-x-0 bg-superficie-2/80 [background-image:repeating-linear-gradient(135deg,transparent_0_6px,rgb(122_139_160/0.18)_6px_7px)]" style={p} />;
                })}

                {/* Bloqueos */}
                {col.bloqueos.map(({ bloqueo, inicio, fin }) => {
                  const p = posicionBloque(inicio, fin, rango, pxMin);
                  if (p.height <= 0) return null;
                  return (
                    <div key={bloqueo.id} className="pointer-events-none absolute inset-x-0.5 z-[1] overflow-hidden rounded-md border border-dashed border-linea-fuerte bg-superficie-2 px-1.5 py-0.5 text-xs font-semibold text-tinta-suave" style={p}>
                      <span className="flex items-center gap-1"><Lock aria-hidden="true" className="size-3.5 shrink-0" />Bloqueado{bloqueo.motivo ? `: ${bloqueo.motivo}` : ""}</span>
                    </div>
                  );
                })}

                {/* Línea de «ahora» */}
                {esHoy && ahora && ahora.minutos >= rango.inicio && ahora.minutos <= rango.fin ? (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[1] h-0.5 bg-amarillo-400 shadow-[0_0_0_1px_rgb(2_56_103/0.35)]" style={{ top: (ahora.minutos - rango.inicio) * pxMin - 1 }}>
                    <span className="absolute -left-1 -top-[5px] size-3 rounded-full border-2 border-marino-900 bg-amarillo-400" />
                  </div>
                ) : null}

                {/* Citas */}
                {carriles.map(({ item, carril, carriles: n }) => {
                  const cita = item.c;
                  const enArrastre = arrastre?.id === cita.id;
                  const p = posicionBloque(item.inicio, item.fin, rango, pxMin);
                  const motivo = cita.visit_reason_id ? motivos.get(cita.visit_reason_id) : undefined;
                  const movible = sePuedeMover(cita.estado);
                  const horas = `${horaCorta(minutosDelDia(cita.inicio, timezone))}–${horaCorta(minutosDelDia(cita.fin, timezone))}`;
                  return (
                    <div
                      key={cita.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${cita.paciente.nombre}, ${horas}, ${ESTADO_LABEL[cita.estado]}${cita.sobrecupo ? ", sobrecupo" : ""}`}
                      aria-pressed={citaSeleccionada === cita.id}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onCita(cita); } }}
                      onClick={(e) => { e.stopPropagation(); if (!suprimirClick.current) onCita(cita); }}
                      onPointerDown={(e) => iniciarArrastre(e, cita, "mover", ci)}
                      data-cita={cita.id}
                      className={cn(
                        "absolute z-[2] select-none overflow-hidden rounded-md border-2 pl-2.5 pr-1.5 text-left text-sm shadow-sm",
                        movible ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                        ESTADO_BLOQUE[cita.estado],
                        citaSeleccionada === cita.id && "ring-2 ring-marino-900 ring-offset-1",
                        enArrastre && "opacity-40",
                        cita.sobrecupo && "border-dashed",
                      )}
                      style={{ top: p.top + 1, height: Math.max(p.height - 2, 18), left: `calc(${(carril / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` }}
                    >
                      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5" style={{ background: motivo?.color ?? "#7A8BA0" }} />
                      {p.height < 44 ? (
                        <span className="flex h-full items-center gap-1.5 truncate leading-tight">
                          <span className="datos shrink-0 font-semibold">{horaCorta(minutosDelDia(cita.inicio, timezone))}</span>
                          <span className="truncate font-semibold">{cita.paciente.nombre}</span>
                          <span className="shrink-0 text-xs">· {ESTADO_LABEL[cita.estado]}{cita.sobrecupo ? " · Sobrecupo" : ""}</span>
                        </span>
                      ) : p.height < 84 ? (
                        <span className="flex h-full min-h-0 flex-col justify-center leading-tight">
                          <span className="truncate font-bold">{cita.paciente.nombre}</span>
                          <span className="datos truncate text-xs text-tinta-suave">{horas} · <span className="font-semibold text-tinta">{ESTADO_LABEL[cita.estado]}</span>{cita.sobrecupo ? " · Sobrecupo" : ""}</span>
                        </span>
                      ) : (
                        <span className="flex h-full min-h-0 flex-col gap-0.5 py-1 leading-tight">
                          <span className="shrink-0 truncate font-bold">{cita.paciente.nombre}</span>
                          <span className="datos shrink-0 truncate text-xs text-tinta-suave">{horas}{motivo ? ` · ${motivo.nombre}` : ""}</span>
                          <span className="mt-auto flex shrink-0 flex-wrap items-center gap-1">
                            <Badge tone={ESTADO_TONO[cita.estado]} className="min-h-6 px-1.5 text-xs">{ESTADO_LABEL[cita.estado]}</Badge>
                            {cita.sobrecupo ? <Badge tone="aviso" className="min-h-6 px-1.5 text-xs">Sobrecupo</Badge> : null}
                          </span>
                        </span>
                      )}
                      {movible ? (
                        <span
                          aria-hidden="true"
                          onPointerDown={(e) => iniciarArrastre(e, cita, "redimensionar", ci)}
                          className="absolute inset-x-0 bottom-0 flex h-2.5 cursor-ns-resize items-center justify-center max-md:hidden"
                        >
                          <span className="h-1 w-8 rounded-full bg-tinta-suave/40" />
                        </span>
                      ) : null}
                    </div>
                  );
                })}

                {/* Vista previa al arrastrar */}
                {fantasma ? (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-1 z-[6] rounded-md border-2 border-dashed border-marino-900 bg-marino-900/10 px-2 py-1 text-sm font-bold text-marino-900" style={posicionBloque(fantasma.inicio, fantasma.fin, rango, pxMin)}>
                    <span className="datos">{horaLegible(fantasma.inicio)} – {horaLegible(fantasma.fin)}</span>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
