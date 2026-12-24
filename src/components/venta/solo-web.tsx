"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useEquipo } from "@/components/instalar/instalacion";

/** Quien ya instaló la aplicación no necesita la página de venta: pasa directo a entrar. */
export function SoloWeb() {
  const instalada = useEquipo() === "instalada";
  const router = useRouter();
  useEffect(() => { if (instalada) router.replace("/login"); }, [instalada, router]);
  return null;
}
