"use client";

import { Eraser } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type Punto = { x: number; y: number };

/** Lo mínimo para dar por buena una firma: no cuenta un toque suelto ni un lienzo en blanco. */
export const MIN_PUNTOS_FIRMA = 12;

/**
 * Lienzo para firmar con el dedo, el lápiz o el mouse (eventos de puntero; funciona en celular y tableta).
 * Las coordenadas se guardan como fracción del lienzo, así el trazo sobrevive a girar la pantalla.
 * Entrega un PNG (data URL) con fondo blanco, o null si está en blanco.
 */
export function FirmaPad({ etiqueta, onChange, alto = 200, disabled = false }: { etiqueta: string; onChange: (png: string | null) => void; alto?: number; disabled?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const trazos = useRef<Punto[][]>([]);
  const actual = useRef<Punto[] | null>(null);
  const [vacio, setVacio] = useState(true);

  const pintar = useCallback(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const { width: w, height: h } = c;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#0b1f3a";
    ctx.lineWidth = Math.max(2, w / 260);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const t of trazos.current) {
      if (!t.length) continue;
      ctx.beginPath();
      ctx.moveTo(t[0].x * w, t[0].y * h);
      if (t.length === 1) ctx.lineTo(t[0].x * w + 0.1, t[0].y * h);
      for (let i = 1; i < t.length - 1; i++) {
        const mx = ((t[i].x + t[i + 1].x) / 2) * w;
        const my = ((t[i].y + t[i + 1].y) / 2) * h;
        ctx.quadraticCurveTo(t[i].x * w, t[i].y * h, mx, my);
      }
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
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    pintar();
  }, [pintar]);

  useEffect(() => {
    ajustar();
    const c = canvas.current;
    if (!c || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(ajustar);
    ro.observe(c);
    return () => ro.disconnect();
  }, [ajustar]);

  const punto = (e: React.PointerEvent<HTMLCanvasElement>): Punto => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };

  function emitir() {
    const total = trazos.current.reduce((n, t) => n + t.length, 0);
    const valido = total >= MIN_PUNTOS_FIRMA;
    setVacio(!valido);
    onChange(valido && canvas.current ? canvas.current.toDataURL("image/png") : null);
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
    // Los eventos fusionados dan más puntos y un trazo más fino con el dedo.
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

  return (
    <div>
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
          className="block w-full cursor-crosshair rounded-lg border-2 border-dashed border-marino-400 bg-white"
        />
        {vacio ? <p aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-lg text-tinta-suave">Firma aquí con el dedo o el lápiz</p> : null}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-linea-fuerte" />
      </div>
      <div className="mt-2 flex items-center gap-3">
        <Button variant="secundario" onClick={borrar} disabled={vacio || disabled}><Eraser aria-hidden="true" className="size-5" />Borrar y firmar de nuevo</Button>
        <span role="status" className="text-base text-tinta-suave">{vacio ? "Aún no hay firma." : "Firma lista."}</span>
      </div>
    </div>
  );
}
