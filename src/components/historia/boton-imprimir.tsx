"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BotonImprimir() {
  return (
    <Button onClick={() => window.print()} className="print:hidden"><Printer aria-hidden="true" className="size-5" />Imprimir o guardar en PDF</Button>
  );
}
