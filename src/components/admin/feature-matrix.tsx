"use client";

import { Lock, RotateCcw } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { resetClinicFeature, setClinicFeature } from "@/app/admin/actions";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { dependentsTurnedOff, featureStatuses, groupByModule, missingDependencies, moduleLabel, ORIGIN_LABEL, type CatalogFeature, type ClinicFeatureInput, type FeatureOrigin } from "@/lib/feature-origin";
import { conRespuesta } from "@/lib/respuesta";

const ORIGIN_TONE: Record<FeatureOrigin, BadgeTone> = { plan: "aviso", modo: "info", clinica: "marino" };

interface Props {
  clinicId: string;
  input: ClinicFeatureInput;
}

export function FeatureMatrix({ clinicId, input: initial }: Props) {
  const [overrides, setOverrides] = useState(initial.clinicOverrides);
  const input = useMemo<ClinicFeatureInput>(() => ({ ...initial, clinicOverrides: overrides }), [initial, overrides]);
  const statuses = useMemo(() => featureStatuses(input), [input]);
  const groups = useMemo(() => groupByModule(input.catalog), [input.catalog]);
  const nameOf = (code: string) => input.catalog.find((f) => f.code === code)?.name ?? code;
  const [pendingOff, setPendingOff] = useState<{ code: string; also: CatalogFeature[] } | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "exito" | "peligro" | "aviso"; text: string } | null>(null);
  const [, startTransition] = useTransition();

  function write(code: string, enabled: boolean) {
    setPendingOff(null);
    setBusyCode(code);
    startTransition(async () => {
      const res = await conRespuesta(setClinicFeature({ clinicId, code, enabled }));
      setBusyCode(null);
      if (!res.ok) return setMessage({ tone: "peligro", text: res.error });
      const next = { ...overrides, [code]: enabled };
      setOverrides(next);
      const missing = enabled ? missingDependencies({ ...input, clinicOverrides: next }, code) : [];
      setMessage(
        missing.length
          ? { tone: "aviso", text: `«${nameOf(code)}» quedó activada, pero no regirá hasta activar: ${missing.map((m) => m.name).join(", ")}.` }
          : { tone: "exito", text: `«${nameOf(code)}» ${enabled ? "activada" : "apagada"}.` },
      );
    });
  }

  function toggle(code: string, enabled: boolean) {
    setMessage(null);
    if (!enabled) {
      const also = dependentsTurnedOff(input, code);
      if (also.length) return setPendingOff({ code, also });
    }
    write(code, enabled);
  }

  function reset(code: string) {
    setMessage(null);
    setPendingOff(null);
    setBusyCode(code);
    startTransition(async () => {
      const res = await conRespuesta(resetClinicFeature({ clinicId, code }));
      setBusyCode(null);
      if (!res.ok) return setMessage({ tone: "peligro", text: res.error });
      const { [code]: _removed, ...rest } = overrides;
      void _removed;
      setOverrides(rest);
      setMessage({ tone: "exito", text: `«${nameOf(code)}» volvió al valor del modo ${input.modeName}.` });
    });
  }

  return (
    <div>
      <p className="max-w-3xl text-tinta-suave">
        <strong className="text-tinta">Origen del valor:</strong> <Badge tone="aviso">Plan</Badge> el plan {input.planName} no la incluye; <Badge tone="info">Modo</Badge> lo trae el modo {input.modeName}; <Badge tone="marino">Clínica</Badge> ajuste puesto solo para esta clínica.
      </p>
      <div aria-live="polite" className="mt-4 min-h-0">{message ? <Alert tone={message.tone}>{message.text}</Alert> : null}</div>

      <div className="mt-4 grid gap-6">
        {groups.map((g) => (
          <section key={g.module} aria-labelledby={`mod-${g.module}`} className="overflow-hidden rounded-lg border border-linea bg-superficie">
            <h2 id={`mod-${g.module}`} className="border-b border-linea bg-superficie-2 px-4 py-2.5 text-lg font-bold text-marino-900">{moduleLabel(g.module)}</h2>
            <ul className="divide-y divide-linea">
              {g.items.map((f) => {
                const s = statuses[f.code];
                const locked = !s.inPlan;
                const hint = locked
                  ? s.lockedReason
                  : s.blockedBy.length
                    ? `No rige: necesita ${s.blockedBy.join(", ")} activada.`
                    : null;
                return (
                  <li key={f.code} className="px-4 py-3">
                    <div className="grid items-center gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-base font-semibold text-tinta">
                          {locked ? <Lock aria-hidden="true" className="size-4 shrink-0 text-aviso" /> : null}
                          {f.name}
                        </p>
                        {f.description ? <p className="text-sm text-tinta-suave">{f.description}</p> : null}
                        {f.dependsOn.length ? <p className="text-sm text-tinta-suave">Requiere: {f.dependsOn.map(nameOf).join(", ")}</p> : null}
                        {hint ? <p className={locked ? "mt-1 text-sm font-medium text-aviso" : "mt-1 text-sm font-medium text-peligro"}>{hint}</p> : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 md:justify-end">
                        <Badge tone={ORIGIN_TONE[s.origin]}>{ORIGIN_LABEL[s.origin]}</Badge>
                        <Badge tone={s.effective ? "exito" : "neutro"}>{s.effective ? "Activa" : "Apagada"}</Badge>
                      </div>
                      <div className="md:w-60">
                        {s.hasOverride && !locked ? (
                          <Button variant="fantasma" className="min-h-11 whitespace-nowrap px-2 text-sm" disabled={busyCode === f.code} onClick={() => reset(f.code)} aria-label={`Volver al valor del modo para ${f.name} (${s.modeValue ? "activa" : "apagada"})`}>
                            <RotateCcw aria-hidden="true" className="mr-1.5 inline size-4 align-[-2px]" />
                            Volver al modo ({s.modeValue ? "activa" : "apagada"})
                          </Button>
                        ) : null}
                      </div>
                      <div className="flex justify-end">
                        <Switch checked={s.wanted} disabled={locked || busyCode === f.code} onCheckedChange={(v) => toggle(f.code, v)} aria-label={`${f.name}${locked ? ", bloqueada por el plan" : ""}`} />
                      </div>
                    </div>
                    {pendingOff?.code === f.code ? (
                      <Alert tone="aviso" title={`Al apagar «${f.name}» también se apagan:`} className="mt-3">
                        <ul className="list-disc pl-5">{pendingOff.also.map((a) => <li key={a.code}>{a.name}</li>)}</ul>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button variant="peligro" onClick={() => write(f.code, false)}>Apagar todo</Button>
                          <Button variant="secundario" onClick={() => setPendingOff(null)}>Cancelar</Button>
                        </div>
                      </Alert>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
