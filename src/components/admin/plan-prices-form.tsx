"use client";

import { startTransition, useActionState, useId } from "react";
import { updatePlanPrices } from "@/app/admin/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionResult } from "@/lib/admin-schemas";
import { conRespuesta } from "@/lib/respuesta";

export function PlanPricesForm({ planId, base, extra }: { planId: string; base: number | null; extra: number | null }) {
  const id = useId();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>((prev, form) => conRespuesta(updatePlanPrices(prev, form)), null);
  const fe = (state && !state.ok ? state.fieldErrors : undefined) ?? {};
  // Con onSubmit (y no action=) React no vacía el formulario: si falla, lo escrito se conserva.
  return (
    <form onSubmit={(e) => { e.preventDefault(); const datos = new FormData(e.currentTarget); startTransition(() => action(datos)); }} noValidate className="grid gap-4">
      <input type="hidden" name="planId" value={planId} />
      <div>
        <Label htmlFor={`${id}-b`}>Precio base mensual (COP, incluye 1 profesional)</Label>
        <Input id={`${id}-b`} name="basePrice" inputMode="numeric" placeholder="Sin definir" defaultValue={base ?? ""} invalid={Boolean(fe.basePrice)} aria-describedby={fe.basePrice ? `${id}-be` : undefined} />
        <FieldError id={`${id}-be`}>{fe.basePrice}</FieldError>
      </div>
      <div>
        <Label htmlFor={`${id}-x`}>Por profesional adicional (COP al mes)</Label>
        <Input id={`${id}-x`} name="extraPrice" inputMode="numeric" placeholder="Sin definir" defaultValue={extra ?? ""} invalid={Boolean(fe.extraPrice)} aria-describedby={fe.extraPrice ? `${id}-xe` : undefined} />
        <FieldError id={`${id}-xe`}>{fe.extraPrice}</FieldError>
      </div>
      {state && !state.ok ? <Alert tone="peligro">{state.error}</Alert> : null}
      {state?.ok ? <Alert tone="exito">{state.message}</Alert> : null}
      <div><Button type="submit" loading={pending} loadingText="Guardando…">Guardar precios</Button></div>
    </form>
  );
}
