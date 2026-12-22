"use client";

import { startTransition, useActionState, useId, useState } from "react";
import { createClinic, updateClinic } from "@/app/admin/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { CLINIC_STATUSES, MODE_LABEL, STATUS_LABEL, slugify, UI_MODES, type ActionResult } from "@/lib/admin-schemas";
import { conRespuesta } from "@/lib/respuesta";

interface Props {
  variant: "crear" | "editar";
  plans: { id: string; name: string }[];
  initial?: { id: string; name: string; slug: string; planId: string; mode: string; status: string };
}

export function ClinicForm({ variant, plans, initial }: Props) {
  const ids = { name: useId(), slug: useId(), plan: useId(), mode: useId(), status: useId() };
  const [state, action, pending] = useActionState<ActionResult | null, FormData>((prev, form) => conRespuesta((variant === "crear" ? createClinic : updateClinic)(prev, form)), null);
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(false);
  const fe = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const err = (k: string) => (fe as Record<string, string>)[k];

  // Con onSubmit (y no action=) React no vacía el formulario: si falla, lo escrito se conserva.
  return (
    <form onSubmit={(e) => { e.preventDefault(); const datos = new FormData(e.currentTarget); startTransition(() => action(datos)); }} noValidate className="grid gap-5">
      {initial ? <input type="hidden" name="id" value={initial.id} /> : null}
      {variant === "crear" ? (
        <>
          <div>
            <Label htmlFor={ids.name}>Nombre de la clínica</Label>
            <Input id={ids.name} name="name" value={name} autoComplete="off" onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} invalid={Boolean(err("name"))} aria-describedby={err("name") ? `${ids.name}-e` : undefined} />
            <FieldError id={`${ids.name}-e`}>{err("name")}</FieldError>
          </div>
          <div>
            <Label htmlFor={ids.slug}>Identificador (slug)</Label>
            <Input id={ids.slug} name="slug" value={slug} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value); }} invalid={Boolean(err("slug"))} aria-describedby={`${ids.slug}-h${err("slug") ? ` ${ids.slug}-e` : ""}`} />
            <p id={`${ids.slug}-h`} className="mt-1.5 text-sm text-tinta-suave">Letras minúsculas, números y guiones. No se puede cambiar después.</p>
            <FieldError id={`${ids.slug}-e`}>{err("slug")}</FieldError>
          </div>
        </>
      ) : null}
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor={ids.plan}>Plan</Label>
          <Select id={ids.plan} name="planId" defaultValue={initial?.planId ?? ""} invalid={Boolean(err("planId"))} aria-describedby={err("planId") ? `${ids.plan}-e` : undefined}>
            {variant === "crear" ? <option value="">Elige un plan…</option> : null}
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <FieldError id={`${ids.plan}-e`}>{err("planId")}</FieldError>
        </div>
        <div>
          <Label htmlFor={ids.mode}>Modo de interfaz</Label>
          <Select id={ids.mode} name="mode" defaultValue={initial?.mode ?? "simple"} invalid={Boolean(err("mode"))}>
            {UI_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
          </Select>
          <FieldError>{err("mode")}</FieldError>
        </div>
      </div>
      {variant === "editar" ? (
        <div className="sm:max-w-xs">
          <Label htmlFor={ids.status}>Estado</Label>
          <Select id={ids.status} name="status" defaultValue={initial?.status ?? "activa"} invalid={Boolean(err("status"))}>
            {CLINIC_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </Select>
          <FieldError>{err("status")}</FieldError>
        </div>
      ) : null}
      {state && !state.ok && !state.fieldErrors ? <Alert tone="peligro">{state.error}</Alert> : null}
      {state && !state.ok && state.fieldErrors ? <Alert tone="peligro">{state.error}</Alert> : null}
      {state?.ok ? <Alert tone="exito">{state.message}</Alert> : null}
      <div>
        <Button type="submit" loading={pending} loadingText="Guardando…" className="min-h-12 text-lg">{variant === "crear" ? "Crear clínica" : "Guardar cambios"}</Button>
      </div>
    </form>
  );
}
