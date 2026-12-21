"use client";

import { useEffect, useState } from "react";
import { fechaEnZona, minutosDelDia } from "@/lib/agenda/tiempo";

/** Fecha y minuto actuales en la zona de la clínica; null hasta montar (evita diferencias entre servidor y navegador). */
export function useAhora(tz: string): { fecha: string; minutos: number } | null {
  const [ahora, setAhora] = useState<{ fecha: string; minutos: number } | null>(null);
  useEffect(() => {
    const actualizar = () => {
      const d = new Date();
      setAhora({ fecha: fechaEnZona(d, tz), minutos: minutosDelDia(d, tz) });
    };
    actualizar();
    const t = setInterval(actualizar, 30_000);
    return () => clearInterval(t);
  }, [tz]);
  return ahora;
}
