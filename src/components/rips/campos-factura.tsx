"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Opcion } from "@/lib/rips/datos";

export interface ValoresFactura {
  num_factura: string; fecha_factura: string; total_factura: string; total_moderador: string; periodo_desde: string; periodo_hasta: string;
  cobertura_plan: string; modalidad_pago: string; branch_id: string;
}

export function CamposFactura({ v, poner, sedes, coberturas, modalidades }: {
  v: ValoresFactura; poner: (c: keyof ValoresFactura, x: string) => void; sedes: Array<{ id: string; name: string }>; coberturas: Opcion[]; modalidades: Opcion[];
}) {
  const campo = (c: keyof ValoresFactura, etiqueta: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div>
      <Label htmlFor={`f-${c}`}>{etiqueta}</Label>
      <Input id={`f-${c}`} value={v[c]} onChange={(e) => poner(c, e.target.value)} autoComplete="off" {...props} />
    </div>
  );
  const lista = (c: keyof ValoresFactura, etiqueta: string, opciones: Opcion[]) => (
    <div>
      <Label htmlFor={`f-${c}`}>{etiqueta}</Label>
      <Select id={`f-${c}`} value={v[c]} onChange={(e) => poner(c, e.target.value)}>
        <option value="">Elegir…</option>
        {opciones.map((o) => <option key={o.codigo} value={o.codigo}>{o.nombre}</option>)}
      </Select>
    </div>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {campo("num_factura", "Número de la factura", { maxLength: 30, className: "datos", required: true })}
      {campo("fecha_factura", "Fecha de la factura", { type: "date", required: true })}
      {campo("total_factura", "Total de la factura (pesos)", { inputMode: "numeric", className: "datos", required: true })}
      {campo("total_moderador", "Copagos y cuotas de la factura", { inputMode: "numeric", className: "datos" })}
      {campo("periodo_desde", "Periodo: desde", { type: "date", required: true })}
      {campo("periodo_hasta", "Periodo: hasta", { type: "date", required: true })}
      {lista("cobertura_plan", "Cobertura o plan", coberturas)}
      {lista("modalidad_pago", "Modalidad de pago", modalidades)}
      {sedes.length > 1 ? (
        <div>
          <Label htmlFor="f-sede">Sede</Label>
          <Select id="f-sede" value={v.branch_id} onChange={(e) => poner("branch_id", e.target.value)}>
            {sedes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </div>
      ) : null}
    </div>
  );
}
