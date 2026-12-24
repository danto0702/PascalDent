"use client";

import { Eraser } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FlorPascalSign } from "./marca";

type Punto = { x: number; y: number };
export type MetodoFirma = "dibujada" | "escrita";
export interface FirmaCapturada {
  /** PNG (data URL) con fondo transparente, recortado al trazo (igual que PascalSign). */
  png: string;
  metodo: MetodoFirma;
}

/** Lo mínimo para dar por buena una firma dibujada: no cuenta un toque suelto ni un recuadro en blanco. */
export const MIN_PUNTOS_FIRMA = 12;
const TINTA = "#1e3a8a"; // el azul de tinta de PascalSign

/** Recorta el canvas al trazo (con un margen de 6 px), como hace PascalSign antes de incrustar la firma en el PDF. */
export function recortar(canvas: HTMLCanvasElement): string | null {
  const { width, height } = canvas;
  const d = canvas.getContext("2d")?.getImageData(0, 0, width, height).data;
  if (!d) return null;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (d[(y * width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  const p = 6;
  x0 = Math.max(0, x0 - p); y0 = Math.max(0, y0 - p); x1 = Math.min(width - 1, x1 + p); y1 = Math.min(height - 1, y1 + p);
  const o = document.createElement("canvas");
  o.width = x1 - x0 + 1;
  o.height = y1 - y0 + 1;
  o.getContext("2d")?.drawImage(canvas, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL("image/png");
}

const FUENTE_ESCRITA = '"Segoe Script", "Brush Script MT", "Snell Roundhand", "Apple Chancery", cursive';

function firmaEscrita(texto: string): string | null {
  const t = texto.trim();
  if (!t) return null;
  const c = document.createElement("canvas");
  c.width = 900;
  c.height = 220;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  let size = 110;
  ctx.font = `italic ${size}px ${FUENTE_ESCRITA}`;
  while (size > 24 && ctx.measureText(t).width > c.width - 40) { size -= 4; ctx.font = `italic ${size}px ${FUENTE_ESCRITA}`; }
  ctx.fillStyle = TINTA;
  ctx.textBaseline = "middle";
  ctx.fillText(t, 20, c.height / 2);
  return recortar(c);
}

/**
 * Recuadro de firma de PascalSign para la clínica: el paciente firma con el dedo, el lápiz o el mouse (pestaña «Dibujar»)
 * o escribe su firma (pestaña «Escribir»). Misma tinta, recorte y PNG que la app PascalSign; el servidor lo incrusta en el PDF.
 * Las coordenadas se guardan como fracción del recuadro, así el trazo sobrevive a girar la pantalla.
 */
export function FirmaPascalSign({ etiqueta, onChange, alto = 220, disabled = false, nombreSugerido = "" }: {
  etiqueta: string; onChange: (f: FirmaCapturada | null) => void; alto?: number; disabled?: boolean; nombreSugerido?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const trazos = useRef<Punto[][]>([]);
  const actual = useRef<Punto[] | null>(null);
  const [modo, setModo] = useState<MetodoFirma>("dibujada");
  const [vacio, setVacio] = useState(true);
  const [escrita, setEscrita] = useState("");

  const pintar = useCallback(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const { width: w, height: h } = c;
    ctx.clearRect(0, 0, w, h);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    ctx.strokeStyle = TINTA;
    ctx.lineWidth = 3.2 * dpr;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const t of trazos.current) {
      if (!t.length) continue;
      ctx.beginPath();
      ctx.moveTo(t[0].x * w, t[0].y * h);
      if (t.length === 1) ctx.lineTo(t[0].x * w + 0.1, t[0].y * h);
      for (let i = 1; i < t.length - 1; i++) ctx.quadraticCurveTo(t[i].x * w, t[i].y * h, ((t[i].x + t[i + 1].x) / 2) * w, ((t[i].y + t[i + 1].y) / 2) * h);
      if (t.length > 1) ctx.lineTo(t[t.length - 1].x * w, t[t.length - 1].y * h);
      ctx.stroke();
    }
  }, []);

  const ajustar = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(c.clientWidth * dpr));
    const h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    pintar();
  }, [pintar]);

  useEffect(() => {
    if (modo !== "dibujada") return;
    ajustar();
    const c = canvas.current;
    if (!c || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(ajustar);
    ro.observe(c);
    return () => ro.disconnect();
  }, [ajustar, modo]);

  const punto = (e: React.PointerEvent<HTMLCanvasElement>): Punto => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };

  function emitir() {
    const total = trazos.current.reduce((n, t) => n + t.length, 0);
    const valido = total >= MIN_PUNTOS_FIRMA;
    setVacio(!valido);
    const png = valido && canvas.current ? recortar(canvas.current) : null;
    onChange(png ? { png, metodo: "dibujada" } : null);
  }
  function abajo(e: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    actual.current = [punto(e)];
    trazos.current.push(actual.current);
    pintar();
  }
  function mueve(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!actual.current) return;
    e.preventDefault();
    const eventos = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [];
    const r = e.currentTarget.getBoundingClientRect();
    if (eventos.length) for (const ev of eventos) actual.current.push({ x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) });
    else actual.current.push(punto(e));
    pintar();
  }
  function arriba(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!actual.current) return;
    e.preventDefault();
    actual.current = null;
    emitir();
  }
  function borrar() {
    trazos.current = [];
    actual.current = null;
    pintar();
    setVacio(true);
    onChange(null);
  }
  function cambiarModo(m: MetodoFirma) {
    if (m === modo) return;
    setModo(m);
    if (m === "escrita") { const png = firmaEscrita(escrita); onChange(png ? { png, metodo: "escrita" } : null); }
    else onChange(vacio ? null : (() => { const png = canvas.current ? recortar(canvas.current) : null; return png ? { png, metodo: "dibujada" as const } : null; })());
  }
  function escribir(v: string) {
    setEscrita(v);
    const png = firmaEscrita(v);
    onChange(png ? { png, metodo: "escrita" } : null);
  }

  const lista = modo === "dibujada" ? !vacio : escrita.trim().length > 0;
  return (
    <div className="rounded-xl border-2 border-amarillo-400 bg-amarillo-50 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-2 text-base font-bold text-tinta"><FlorPascalSign className="size-6" />PascalSign</span>
        <div role="group" aria-label="Cómo firmar" className="ml-auto grid grid-cols-2 gap-1">
          {([["dibujada", "Dibujar"], ["escrita", "Escribir"]] as const).map(([id, t]) => (
            <button key={id} type="button" aria-pressed={modo === id} disabled={disabled} onClick={() => cambiarModo(id)}
              className={`min-h-11 min-w-24 rounded-lg border-2 px-4 text-base font-semibold ${modo === id ? "border-tinta bg-tinta text-white" : "border-linea-fuerte bg-superficie text-tinta hover:bg-superficie-2"}`}>{t}</button>
          ))}
        </div>
      </div>
      {modo === "dibujada" ? (
        <div className="relative">
          <canvas
            ref={canvas}
            role="img"
            aria-label={`${etiqueta}. Área para firmar con el dedo, el lápiz o el mouse.`}
            onPointerDown={abajo}
            onPointerMove={mueve}
            onPointerUp={arriba}
            onPointerCancel={arriba}
            style={{ height: alto, touchAction: "none" }}
            className="block w-full cursor-crosshair rounded-xl bg-white shadow-[inset_0_0_0_2px_#fdc303]"
          />
          {vacio ? <p aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-lg text-tinta-suave">Firma aquí con el dedo o el lápiz</p> : null}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-linea-fuerte" />
        </div>
      ) : (
        <div className="grid gap-2">
          <label htmlFor="firma-escrita" className="text-base font-semibold">Escribe el nombre con el que firma</label>
          <Input id="firma-escrita" value={escrita} onChange={(e) => escribir(e.target.value)} placeholder={nombreSugerido || "Nombre completo"} maxLength={60} autoComplete="off" disabled={disabled} />
          {nombreSugerido && !escrita ? <Button variant="secundario" className="w-fit" onClick={() => escribir(nombreSugerido)} disabled={disabled}>Usar {nombreSugerido}</Button> : null}
          <div aria-hidden="true" className="grid min-h-28 place-items-center rounded-xl bg-white px-4 py-3 shadow-[inset_0_0_0_2px_#fdc303]" style={{ fontFamily: FUENTE_ESCRITA, fontStyle: "italic", fontSize: 44, color: TINTA }}>{escrita || <span className="text-lg not-italic text-tinta-suave" style={{ fontFamily: "inherit" }}>Así se verá tu firma</span>}</div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {modo === "dibujada" ? <Button variant="secundario" onClick={borrar} disabled={vacio || disabled}><Eraser aria-hidden="true" className="size-5" />Borrar y firmar de nuevo</Button> : null}
        <span role="status" className="text-base text-tinta-suave">{lista ? "Firma lista." : "Aún no hay firma."}</span>
      </div>
    </div>
  );
}
