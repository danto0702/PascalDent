"use client";

import { Check, X } from "lucide-react";
import { useId } from "react";
import { FieldError } from "@/components/ui/field-error";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import { ordenarRoles, perfilDe, puedeAtender } from "@/lib/perfiles";

interface Rol { id: string; code: string; name: string }
interface Props {
  roles: readonly Rol[];
  roleId: string;
  atiende: boolean;
  onCambio: (v: { roleId: string; atiende: boolean }) => void;
  error?: string;
  disabled?: boolean;
}

/** Elegir el rol leyendo qué abre y qué no. El elegido se despliega con el detalle y, si aplica, con «También atiende pacientes». */
export function ElegirPerfil({ roles, roleId, atiende, onCambio, error, disabled }: Props) {
  const id = useId();
  return (
    <fieldset disabled={disabled} aria-describedby={error ? `${id}-e` : undefined}>
      <legend className="mb-1.5 text-base font-semibold text-tinta">Rol: qué podrá hacer</legend>
      <div className={cn("divide-y divide-linea overflow-hidden rounded-lg border bg-superficie", error ? "border-peligro" : "border-linea-fuerte")}>
        {ordenarRoles(roles).map((r) => {
          const elegido = r.id === roleId;
          const p = perfilDe(r.code, elegido && atiende);
          return (
            <div key={r.id} className={cn(elegido && "bg-amarillo-50")}>
              <label className="flex min-h-14 cursor-pointer items-start gap-3 px-3.5 py-2.5 hover:bg-amarillo-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-marino-900">
                <input type="radio" name={`${id}-rol`} value={r.id} checked={elegido} onChange={() => onCambio({ roleId: r.id, atiende: false })} className="mt-1 size-5 shrink-0 accent-marino-900" />
                <span className="min-w-0">
                  <span className="block text-base font-bold text-marino-900">{r.name}</span>
                  {p ? <span className="block text-base text-tinta-suave">{p.resumen}</span> : null}
                </span>
              </label>
              {elegido ? (
                <div className="grid gap-3 px-3.5 pb-4">
                  {puedeAtender(r.code) ? (
                    <div className="flex items-center gap-3 rounded-lg border border-linea-fuerte bg-superficie px-3 py-2">
                      <span id={`${id}-at`} className="min-w-0 flex-1">
                        <span className="block text-base font-semibold text-tinta">También atiende pacientes</span>
                        <span className="block text-sm text-tinta-suave">{r.code === "owner" ? "Le abre su columna en la agenda." : "Le abre su columna en la agenda y la historia clínica."} Cuenta como un profesional en el plan.</span>
                      </span>
                      <Switch checked={atiende} onCheckedChange={(v) => onCambio({ roleId: r.id, atiende: v })} disabled={disabled} aria-labelledby={`${id}-at`} />
                    </div>
                  ) : null}
                  {p ? <DetallePerfil puede={p.puede} noPuede={p.noPuede} /> : <p className="text-base text-tinta-suave">Rol propio de esta clínica.</p>}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <FieldError id={`${id}-e`}>{error}</FieldError>
    </fieldset>
  );
}

export function DetallePerfil({ puede, noPuede }: { puede: readonly string[]; noPuede: readonly string[] }) {
  return (
    <div className="grid gap-3 text-base">
      {([["Puede", puede, Check, "text-exito"], ["No puede", noPuede, X, "text-peligro"]] as const).map(([titulo, lista, Icono, tono]) => (
        <div key={titulo}>
          <p className="font-semibold text-tinta">{titulo}</p>
          <ul className="mt-1 grid gap-1">
            {lista.map((x) => <li key={x} className="flex gap-2 text-tinta"><Icono aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", tono)} /><span>{x}</span></li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}
