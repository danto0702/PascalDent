"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { buscarCandidatas, crearBorrador, type Candidata } from "@/app/(app)/rips/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";
import type { Opcion } from "@/lib/rips/datos";
import { fechaHora } from "@/lib/rips/formato";
import { normalizarNombre } from "@/lib/rips/referencias";
import { CamposFactura, type ValoresFactura } from "./campos-factura";

interface Convenio { id: string; nombre: string; cobertura_plan: string | null; modalidad_pago: string | null }
const CAJA = "grid gap-4 rounded-lg border border-linea bg-superficie p-4 sm:p-5";

export function NuevoRips({ hoy, sedes, convenios, coberturas, modalidades }: {
  hoy: string; sedes: Array<{ id: string; name: string }>; convenios: Convenio[]; coberturas: Opcion[]; modalidades: Opcion[];
}) {
  const router = useRouter();
  // Lo habitual para un particular se preselecciona por el nombre que trae la tabla; siempre se puede cambiar.
  const porNombre = (l: Opcion[], n: string) => l.find((o) => normalizarNombre(o.nombre) === n)?.codigo ?? "";
  const particular = { cobertura_plan: porNombre(coberturas, "particular"), modalidad_pago: porNombre(modalidades, "pago por evento") };
  const [v, setV] = useState<ValoresFactura>({
    num_factura: "", fecha_factura: hoy, total_factura: "", total_moderador: "0", periodo_desde: `${hoy.slice(0, 8)}01`, periodo_hasta: hoy,
    branch_id: sedes[0].id, ...particular,
  });
  const [convenio, setConvenio] = useState("");
  const [items, setItems] = useState<Candidata[] | null>(null);
  const [elegidas, setElegidas] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [buscando, buscar] = useTransition();
  const [creando, crear] = useTransition();

  const poner = (c: keyof ValoresFactura, x: string) => {
    setV((p) => ({ ...p, [c]: x }));
    if (c === "periodo_desde" || c === "periodo_hasta") setItems(null);
  };
  function elegirConvenio(id: string) {
    setConvenio(id);
    setItems(null);
    const a = convenios.find((c) => c.id === id);
    setV((p) => ({ ...p, ...(a ? { cobertura_plan: a.cobertura_plan ?? "", modalidad_pago: a.modalidad_pago ?? "" } : particular) }));
  }
  function cargar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    buscar(async () => {
      const r = await conRespuesta(buscarCandidatas({ desde: v.periodo_desde, hasta: v.periodo_hasta, convenio: convenio || null }), 25_000, SIN_CARGA);
      if (!r.ok) { setError(r.error); return; }
      if ("items" in r) { setItems(r.items); setElegidas(new Set()); }
    });
  }
  function guardar() {
    setError(null);
    crear(async () => {
      const r = await conRespuesta(crearBorrador({ ...v, agreement_id: convenio || null }, [...elegidas]));
      if (!r.ok) setError(r.error);
      else if ("id" in r) router.push(`/rips/${r.id}`);
    });
  }

  const pacientes = [...new Map((items ?? []).map((i) => [i.patient_id, i])).values()];
  const marcar = (ids: string[], si: boolean) => setElegidas((p) => {
    const n = new Set(p);
    for (const id of ids) if (si) n.add(id); else n.delete(id);
    return n;
  });

  return (
    <>
      <form onSubmit={cargar} className={CAJA}>
        <h2 className="text-xl font-bold text-marino-900">1. La factura</h2>
        <div>
          <Label htmlFor="f-quien">¿Quién paga?</Label>
          <Select id="f-quien" value={convenio} onChange={(e) => elegirConvenio(e.target.value)}>
            <option value="">El paciente (particular)</option>
            {convenios.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </Select>
        </div>
        <CamposFactura v={v} poner={poner} sedes={sedes} coberturas={coberturas} modalidades={modalidades} />
        <div><Button type="submit" variant={items ? "secundario" : "primario"} loading={buscando} loadingText="Buscando…">Buscar atenciones del periodo</Button></div>
      </form>

      {items ? (
        <section className={CAJA} aria-labelledby="t-atenciones">
          <h2 id="t-atenciones" className="text-xl font-bold text-marino-900">2. Las atenciones de esta factura</h2>
          {items.length === 0 ? <p className="text-base text-tinta-suave">No hay evoluciones sin RIPS en ese periodo. Revisa las fechas o quién paga.</p> : null}
          {items.length >= 1000 ? <Alert tone="aviso">Se muestran las primeras 1.000. Acorta el periodo.</Alert> : null}
          {pacientes.map((p) => {
            const suyas = items.filter((i) => i.patient_id === p.patient_id);
            const posibles = suyas.filter((i) => i.uso !== "AT").map((i) => i.procedure_id);
            const todas = posibles.length > 0 && posibles.every((id) => elegidas.has(id));
            return (
              <fieldset key={p.patient_id} className="rounded-lg border border-linea">
                <legend className="sr-only">{p.paciente}</legend>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-linea bg-superficie-2 px-3 py-2">
                  <input type="checkbox" className="size-6 shrink-0 accent-marino-900" checked={todas} disabled={!posibles.length} onChange={(e) => marcar(posibles, e.target.checked)} />
                  <span className="min-w-0">
                    <span className="block text-lg font-bold text-marino-900">{p.paciente}</span>
                    <span className="block text-base text-tinta-suave">{p.documento}{p.convenio && !convenio ? ` · Tiene convenio ${p.convenio}` : ""}</span>
                  </span>
                </label>
                <ul className="divide-y divide-linea">
                  {suyas.map((i) => (
                    <li key={i.procedure_id}>
                      <label className="flex min-h-14 cursor-pointer items-start gap-3 px-3 py-3">
                        <input type="checkbox" className="mt-1 size-6 shrink-0 accent-marino-900" disabled={i.uso === "AT"} checked={elegidas.has(i.procedure_id)} onChange={(e) => marcar([i.procedure_id], e.target.checked)} />
                        <span className="min-w-0 text-base">
                          <span className="block font-semibold text-tinta">{i.descripcion}{i.diente ? ` · diente ${i.diente}` : ""}{i.cantidad > 1 ? ` · ${i.cantidad} veces` : ""}</span>
                          <span className="block text-tinta-suave">{fechaHora(i.fecha)} · CUPS {i.cups ?? "sin código"} · {i.profesional ?? "Sin profesional"}</span>
                          {i.uso === "AT" ? <span className="block font-semibold text-aviso">Es de «otros servicios»: todavía no se puede reportar.</span> : null}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            );
          })}
          {items.length ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={guardar} disabled={!elegidas.size} loading={creando} loadingText="Creando…" className="min-h-12 px-8 text-lg">Crear borrador</Button>
              <p aria-live="polite" className="text-base text-tinta-suave">{elegidas.size} {elegidas.size === 1 ? "atención elegida" : "atenciones elegidas"}</p>
            </div>
          ) : null}
        </section>
      ) : null}
      {error ? <Alert tone="peligro">{error}</Alert> : null}
    </>
  );
}
