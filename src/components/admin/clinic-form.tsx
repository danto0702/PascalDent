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
import { NIVELES, nivelDe } from "@/lib/perfiles";
import { conRespuesta } from "@/lib/respuesta";

interface Props {
  variant: "crear" | "editar";
  plans: { id: string; name: string }[];
  initial?: { id: string; name: string; slug: string; planId: string; mode: string; status: string; nivel: number | null };
}

export function ClinicForm({ variant, plans, initial }: Props) {
  const ids = { name: useId(), slug: useId(), plan: useId(), mode: useId(), status: useId() };
  const [state, action, pending] = useActionState<ActionResult | null, FormData>((prev, form) => conRespuesta((variant === "crear" ? createClinic : updateClinic)(prev, form)), null);
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(false);
  const [nivel, setNivel] = useState<number | null>(variant === "crear" ? 1 : (initial?.nivel ?? null));
  const [modo, setModo] = useState(initial?.mode ?? "simple");
  const [modoTocado, setModoTocado] = useState(false);
  const sugerido = nivelDe(nivel)?.modo;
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
      <fieldset>
        <legend className="text-lg font-bold text-marino-900">¿Cómo es tu consultorio?</legend>
        <p className="mb-2 text-base text-tinta-suave">Nos sirve para proponerte el modo y los usuarios. No cambia el precio ni bloquea nada.</p>
        <div className="divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie">
          {NIVELES.map((n) => (
            <label key={n.id} className={`flex min-h-14 cursor-pointer items-start gap-3 px-3.5 py-2.5 hover:bg-amarillo-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-marino-900 ${nivel === n.id ? "bg-amarillo-50" : ""}`}>
              <input type="radio" name="nivel" value={n.id} checked={nivel === n.id} onChange={() => { setNivel(n.id); if (variant === "crear" && !modoTocado) setModo(n.modo); }} className="mt-1 size-5 shrink-0 accent-marino-900" />
              <span className="min-w-0">
                <span className="block text-base font-bold text-marino-900">{n.nombre}</span>
                <span className="block text-base text-tinta-suave">{n.descripcion}</span>
                {nivel === n.id ? <span className="mt-1 block text-base text-tinta">Usuarios sugeridos: {n.usuarios.map((u) => u.nota).join(", ")}.</span> : null}
              </span>
            </label>
          ))}
        </div>
        <FieldError>{err("nivel")}</FieldError>
      </fieldset>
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
          <Select id={ids.mode} name="mode" value={modo} onChange={(e) => { setModo(e.target.value); setModoTocado(true); }} aria-describedby={sugerido && sugerido !== modo ? `${ids.mode}-h` : undefined} invalid={Boolean(err("mode"))}>
            {UI_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
          </Select>
          {sugerido && sugerido !== modo ? <p id={`${ids.mode}-h`} className="mt-1.5 text-sm text-tinta-suave">Para este consultorio sugerimos el modo {MODE_LABEL[sugerido]}.</p> : null}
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
