"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Resultado } from "@/app/(app)/rips/actions";
import { conRespuesta } from "@/lib/respuesta";

/** Ejecuta una acción con límite de espera y refresca la pantalla con lo que quedó en la base. */
export function useAccion() {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function ejecutar(accion: () => Promise<Resultado>): Promise<boolean> {
    setOcupado(true);
    setError(null);
    const r = await conRespuesta(accion());
    setOcupado(false);
    if (!r.ok) setError(r.error);
    router.refresh();
    return r.ok;
  }
  return { ocupado, error, ejecutar };
}
