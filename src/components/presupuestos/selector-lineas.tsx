"use client";

import { Minus, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { calcularItem, formatoCop, parsearPesos, parsearPorcentajeCentesimas, precioConConvenio, type TipoDescuento } from "@/lib/presupuestos/dinero";
import { filtrarServicios } from "@/lib/presupuestos/servicios";
import { LETRAS_SUPERFICIE } from "@/lib/presupuestos/resumen";
import type { Convenio, PrecioConvenio, Servicio, TratamientoOdonto } from "@/lib/presupuestos/tipos";
import type { ItemEntrada } from "@/app/(app)/presupuestos/actions";

export interface Linea {
  clave: string;
  servicio: Servicio;
  cantidad: number;
  diente: string;
  superficie: string;
  descTipo: "" | TipoDescuento;
  descValor: string;
  origen: string | null;
}

export const DIENTES: ReadonlyArray<{ grupo: string; valores: number[] }> = [
  { grupo: "Permanentes superiores", valores: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28] },
  { grupo: "Permanentes inferiores", valores: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38] },
  { grupo: "Temporales superiores", valores: [55, 54, 53, 52, 51, 61, 62, 63, 64, 65] },
  { grupo: "Temporales inferiores", valores: [85, 84, 83, 82, 81, 71, 72, 73, 74, 75] },
];

let contador = 0;
export function nuevaLinea(servicio: Servicio, extra: Partial<Linea> = {}): Linea {
  contador += 1;
  return { clave: `l${Date.now()}-${contador}`, servicio, cantidad: 1, diente: "", superficie: "", descTipo: "", descValor: "", origen: null, ...extra };
}

/** Precio que verá el paciente: el específico del convenio (prima) o el descuento general redondeado; sin convenio, el precio base. */
export function precioDeLinea(s: Servicio, convenio: Convenio | null, precios: readonly PrecioConvenio[]): number {
  if (!convenio) return s.precio_base;
  const especifico = precios.find((p) => p.agreement_id === convenio.id && p.service_id === s.id);
  return especifico ? especifico.precio : precioConConvenio(s.precio_base, Math.round(convenio.descuento_pct * 100));
}

export function calcularLinea(l: Linea, convenio: Convenio | null, precios: readonly PrecioConvenio[]) {
  let descValor: number | null = null;
  if (l.descTipo === "porcentaje") descValor = parsearPorcentajeCentesimas(l.descValor);
  else if (l.descTipo === "valor") descValor = parsearPesos(l.descValor);
  if (l.descTipo && descValor === null) return { error: l.descTipo === "porcentaje" ? "Escribe un porcentaje de 0 a 100 (hasta 2 decimales)." : "Escribe el descuento en pesos, sin decimales." };
  return calcularItem({ precioUnitario: precioDeLinea(l.servicio, convenio, precios), cantidad: l.cantidad, descTipo: l.descTipo || null, descValor });
}

/** Lo que se envía al servidor: servicio, cantidad, ubicación y descuento. El precio y los totales los calcula la base. */
export function lineaAEntrada(l: Linea): ItemEntrada {
  const pct = l.descTipo === "porcentaje" ? parsearPorcentajeCentesimas(l.descValor) : null;
  const valor = l.descTipo === "valor" ? parsearPesos(l.descValor) : null;
  return {
    service_id: l.servicio.id, cantidad: l.cantidad, diente: l.diente ? Number(l.diente) : null, superficie: l.superficie || null,
    desc_tipo: l.descTipo || null, desc_valor: l.descTipo === "porcentaje" ? (pct === null ? null : pct / 100) : valor, origen_odontograma_id: l.origen,
  };
}

function TraerOdontograma({ tratamientos, servicios, usados, onAgregar }: { tratamientos: TratamientoOdonto[]; servicios: Servicio[]; usados: ReadonlySet<string>; onAgregar: (l: Linea[]) => void }) {
  const [abierto, setAbierto] = useState(false);
  const pendientes = tratamientos.filter((t) => !usados.has(t.entry_id));
  const [eleccion, setEleccion] = useState<Record<string, { incluir: boolean; servicio: string }>>({});
  const porCups = (cups: string | null) => (cups ? servicios.find((s) => s.cups_codigo === cups)?.id ?? "" : "");
  const estado = (t: TratamientoOdonto) => eleccion[t.entry_id] ?? { incluir: !!porCups(t.cups_codigo), servicio: porCups(t.cups_codigo) };

  function agregar() {
    const nuevas = pendientes.map((t) => ({ t, e: estado(t) })).filter(({ e }) => e.incluir && e.servicio).map(({ t, e }) => {
      const s = servicios.find((x) => x.id === e.servicio) as Servicio;
      return nuevaLinea(s, { diente: String(t.diente), superficie: t.superficie ?? "", origen: t.entry_id });
    });
    if (nuevas.length) onAgregar(nuevas);
    setAbierto(false);
  }

  return (
    <div className="grid gap-2">
      <Button variant="secundario" className="w-fit" onClick={() => setAbierto((a) => !a)} aria-expanded={abierto}>
        Traer tratamientos del odontograma ({pendientes.length})
      </Button>
      {abierto ? (
        <div className="grid gap-2 rounded-lg border border-marino-300 bg-marino-50 p-3">
          {pendientes.length ? (
            <>
              <p className="text-base text-tinta">Estos son los tratamientos marcados «plan» en el odontograma. Elige el servicio de tu lista de precios para cada uno.</p>
              <ul className="grid gap-2">
                {pendientes.map((t) => {
                  const e = estado(t);
                  return (
                    <li key={t.entry_id} className="grid gap-2 rounded-lg border border-linea bg-superficie p-3 md:grid-cols-[auto_1fr_2fr] md:items-center">
                      <input type="checkbox" className="size-5" aria-label={`Incluir diente ${t.diente}`} checked={e.incluir && !!e.servicio} disabled={!e.servicio} onChange={(ev) => setEleccion({ ...eleccion, [t.entry_id]: { ...e, incluir: ev.target.checked } })} />
                      <span className="datos text-base font-semibold">Diente {t.diente}{t.superficie ? ` · ${LETRAS_SUPERFICIE[t.superficie]}` : ""}{t.cups_codigo ? ` · CUPS ${t.cups_codigo}` : ""}</span>
                      <Select aria-label={`Servicio para el diente ${t.diente}`} value={e.servicio} onChange={(ev) => setEleccion({ ...eleccion, [t.entry_id]: { incluir: !!ev.target.value, servicio: ev.target.value } })}>
                        <option value="">{t.cups_codigo && !porCups(t.cups_codigo) ? `Sin servicio con CUPS ${t.cups_codigo}: elige uno` : "Elige el servicio"}</option>
                        {servicios.map((s) => <option key={s.id} value={s.id}>{s.nombre} · {formatoCop(s.precio_base)}</option>)}
                      </Select>
                    </li>
                  );
                })}
              </ul>
              <div className="flex gap-3"><Button onClick={agregar}>Agregar al presupuesto</Button><Button variant="fantasma" onClick={() => setAbierto(false)}>Cerrar</Button></div>
            </>
          ) : <p className="text-base text-tinta-suave">No hay tratamientos en «plan» pendientes de traer. Márcalos en el odontograma (pestaña Historia).</p>}
        </div>
      ) : null}
    </div>
  );
}

export function SelectorLineas({ servicios, convenio, precios, lineas, onChange, tratamientos = [], puedeTraerOdonto = false, usadosOdonto, bloqueaDescuento = false }: {
  servicios: Servicio[]; convenio: Convenio | null; precios: PrecioConvenio[]; lineas: Linea[]; onChange: (l: Linea[]) => void;
  tratamientos?: TratamientoOdonto[]; puedeTraerOdonto?: boolean; usadosOdonto?: ReadonlySet<string>; bloqueaDescuento?: boolean;
}) {
  const [q, setQ] = useState("");
  const resultados = useMemo(() => (q.trim() ? filtrarServicios(servicios, q).slice(0, 8) : []), [q, servicios]);
  const set = (clave: string, c: Partial<Linea>) => onChange(lineas.map((l) => (l.clave === clave ? { ...l, ...c } : l)));

  return (
    <div className="grid gap-4">
      {!servicios.length ? (
        <Alert tone="aviso" title="Todavía no hay servicios en tu lista de precios">Pídele al dueño o a un administrador que los cree en Configuración → Servicios y precios. Sin servicios no se puede armar un presupuesto.</Alert>
      ) : (
        <div>
          <label htmlFor="sl-buscar" className="mb-1.5 block text-base font-semibold text-tinta">Agregar un servicio</label>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" />
            <Input id="sl-buscar" type="search" autoComplete="off" className="pl-10" placeholder="Busca por nombre, categoría o código CUPS" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {q.trim() ? (
            <ul aria-label="Servicios encontrados" className="mt-1 max-h-64 divide-y divide-linea overflow-y-auto rounded-lg border border-linea bg-superficie">
              {resultados.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => { onChange([...lineas, nuevaLinea(s)]); setQ(""); }} className="flex min-h-12 w-full items-center gap-3 px-3.5 py-1.5 text-left hover:bg-marino-50">
                    <span className="min-w-0 flex-1 text-base"><span className="font-semibold">{s.nombre}</span>{s.cups_codigo ? <span className="datos ml-2 text-sm text-tinta-suave">CUPS {s.cups_codigo}</span> : null}</span>
                    <span className="datos text-base font-bold text-marino-900">{formatoCop(precioDeLinea(s, convenio, precios))}</span>
                    <Plus aria-hidden="true" className="size-5 text-marino-700" />
                  </button>
                </li>
              ))}
              {!resultados.length ? <li className="px-3.5 py-3 text-base text-tinta-suave">Ningún servicio coincide.</li> : null}
            </ul>
          ) : null}
        </div>
      )}

      {puedeTraerOdonto && servicios.length ? <TraerOdontograma tratamientos={tratamientos} servicios={servicios} usados={usadosOdonto ?? new Set()} onAgregar={(n) => onChange([...lineas, ...n])} /> : null}

      {lineas.length ? (
        <ul className="grid gap-3" aria-label="Servicios del presupuesto">
          {lineas.map((l) => {
            const r = calcularLinea(l, convenio, precios);
            const precio = precioDeLinea(l.servicio, convenio, precios);
            const id = `ln-${l.clave}`;
            return (
              <li key={l.clave} className="grid gap-3 rounded-lg border border-linea bg-superficie p-3">
                <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
                  <p className="min-w-48 flex-1 text-base font-semibold text-tinta">{l.servicio.nombre}{l.origen ? <span className="ml-2 text-sm font-normal text-tinta-suave">(del odontograma)</span> : null}</p>
                  <p className="datos text-base text-tinta-suave">{formatoCop(precio)} c/u{convenio && precio !== l.servicio.precio_base ? <span> · lista {formatoCop(l.servicio.precio_base)}</span> : null}</p>
                  <Button variant="fantasma" onClick={() => onChange(lineas.filter((x) => x.clave !== l.clave))} aria-label={`Quitar ${l.servicio.nombre}`}><Trash2 aria-hidden="true" className="size-5" />Quitar</Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[auto_1fr_1fr_1.4fr]">
                  <div>
                    <span id={`${id}-c`} className="mb-1.5 block text-sm font-semibold text-tinta">Cantidad</span>
                    <div role="group" aria-labelledby={`${id}-c`} className="flex items-center gap-1">
                      <Button variant="secundario" className="size-11 px-0" aria-label="Menos" disabled={l.cantidad <= 1} onClick={() => set(l.clave, { cantidad: l.cantidad - 1 })}><Minus aria-hidden="true" className="size-5" /></Button>
                      <Input aria-label={`Cantidad de ${l.servicio.nombre}`} inputMode="numeric" className="datos w-16 text-center" value={l.cantidad} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, "")); set(l.clave, { cantidad: Math.min(999, Math.max(1, n || 1)) }); }} />
                      <Button variant="secundario" className="size-11 px-0" aria-label="Más" disabled={l.cantidad >= 999} onClick={() => set(l.clave, { cantidad: l.cantidad + 1 })}><Plus aria-hidden="true" className="size-5" /></Button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor={`${id}-d`} className="mb-1.5 block text-sm font-semibold text-tinta">Diente (opcional)</label>
                    <Select id={`${id}-d`} value={l.diente} onChange={(e) => set(l.clave, { diente: e.target.value })}>
                      <option value="">Sin diente</option>
                      {DIENTES.map((g) => <optgroup key={g.grupo} label={g.grupo}>{g.valores.map((d) => <option key={d} value={d}>{d}</option>)}</optgroup>)}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor={`${id}-s`} className="mb-1.5 block text-sm font-semibold text-tinta">Superficie</label>
                    <Select id={`${id}-s`} value={l.superficie} disabled={!l.diente} onChange={(e) => set(l.clave, { superficie: e.target.value })}>
                      <option value="">Diente completo</option>
                      {Object.entries(LETRAS_SUPERFICIE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor={`${id}-t`} className="mb-1.5 block text-sm font-semibold text-tinta">Descuento</label>
                    <div className="flex gap-2">
                      <Select id={`${id}-t`} className="w-44 shrink-0" value={l.descTipo} disabled={bloqueaDescuento} onChange={(e) => set(l.clave, { descTipo: e.target.value as Linea["descTipo"], descValor: "" })}>
                        <option value="">Ninguno</option><option value="porcentaje">Porcentaje (%)</option><option value="valor">Valor ($)</option>
                      </Select>
                      {l.descTipo ? <Input aria-label={`Valor del descuento de ${l.servicio.nombre}`} inputMode="decimal" className="datos min-w-0" placeholder={l.descTipo === "porcentaje" ? "10" : "5000"} value={l.descValor} onChange={(e) => set(l.clave, { descValor: e.target.value })} /> : null}
                    </div>
                  </div>
                </div>
                {"error" in r ? <p role="alert" className="text-base font-semibold text-peligro">{r.error}</p> : (
                  <p className="datos text-right text-base">{r.descuento > 0 ? <span className="mr-3 text-tinta-suave">Descuento {formatoCop(r.descuento)}</span> : null}<span className="text-lg font-bold text-marino-900">{formatoCop(r.total)}</span></p>
                )}
              </li>
            );
          })}
        </ul>
      ) : servicios.length ? <p className="rounded-lg border border-dashed border-linea-fuerte p-4 text-base text-tinta-suave">Busca un servicio arriba para empezar el presupuesto.</p> : null}
    </div>
  );
}

/** Suma de la vista previa. El total oficial lo calcula la base al guardar. */
export function totalesDeLineas(lineas: Linea[], convenio: Convenio | null, precios: readonly PrecioConvenio[]) {
  let subtotal = 0, descuento = 0, total = 0, error = false;
  for (const l of lineas) {
    const r = calcularLinea(l, convenio, precios);
    if ("error" in r) { error = true; continue; }
    subtotal += r.bruto; descuento += r.descuento; total += r.total;
  }
  return { subtotal, descuento, total, error };
}
