"use client";

import { Download, FileUp, Pencil, Plus, Search, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { buscarCupsServicio, cambiarActivoServicio, guardarServicio, importarServicios, type InformeImportacion } from "@/app/(app)/configuracion/servicios/actions";
import { BuscarCups } from "@/components/historia/buscar-cups";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { descargarArchivo, MIME_XLSX } from "@/lib/descargar";
import type { OpcionCups } from "@/lib/historia/tipos";
import { crearCsv, crearXlsx, leerArchivo } from "@/lib/pacientes/importar/archivo";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { CATEGORIAS_SUGERIDAS, ENCABEZADOS_SERVICIOS, filtrarServicios, INSTRUCCIONES_SERVICIOS, leerServiciosDeFilas, plantillaServicios, serviciosAFilas, type ResultadoImportacion } from "@/lib/presupuestos/servicios";
import type { Servicio } from "@/lib/presupuestos/tipos";
import { conRespuesta, MS_LOTE } from "@/lib/respuesta";

interface Formulario { id: string | null; nombre: string; cups: OpcionCups | null; categoria: string; precio: string; duracion: string; activo: boolean }
const VACIO: Formulario = { id: null, nombre: "", cups: null, categoria: "", precio: "", duracion: "", activo: true };

function EstadoVacio({ onCrear, onImportar, onPlantilla }: { onCrear: () => void; onImportar: () => void; onPlantilla: () => void }) {
  return (
    <section aria-labelledby="sv-vacio" className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-6">
      <h2 id="sv-vacio" className="text-xl font-bold text-marino-900">Aún no hay servicios en tu lista de precios</h2>
      <p className="mt-2 max-w-2xl text-base text-tinta-suave">
        Aquí defines qué servicios ofrece tu clínica y cuánto cuestan. Los presupuestos se arman con esta lista. PascalDent no trae precios: los pones tú.
      </p>
      <ol className="mt-3 grid max-w-2xl list-decimal gap-1 pl-6 text-base text-tinta">
        <li>Crea tus servicios uno por uno, con su precio en pesos.</li>
        <li>O descarga el archivo de ejemplo, llénalo en Excel y súbelo para cargarlos todos de una vez.</li>
        <li>Si trabajas con RIPS, agrega a cada servicio su código CUPS.</li>
      </ol>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button onClick={onCrear}><Plus aria-hidden="true" className="size-5" />Crear el primer servicio</Button>
        <Button variant="secundario" onClick={onImportar}><FileUp aria-hidden="true" className="size-5" />Importar desde Excel o CSV</Button>
        <Button variant="fantasma" onClick={onPlantilla}><Download aria-hidden="true" className="size-5" />Descargar archivo de ejemplo</Button>
      </div>
    </section>
  );
}

export function ServiciosView({ inicial, cupsConDatos }: { inicial: Servicio[]; cupsConDatos: boolean }) {
  const [servicios, setServicios] = useState(inicial);
  const [q, setQ] = useState("");
  const [verInactivos, setVerInactivos] = useState(false);
  const [form, setForm] = useState<Formulario | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [importacion, setImportacion] = useState<ResultadoImportacion | null>(null);
  const [informe, setInforme] = useState<InformeImportacion | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const archivo = useRef<HTMLInputElement>(null);

  const lista = useMemo(() => filtrarServicios(servicios.filter((s) => verInactivos || s.activo), q), [servicios, q, verInactivos]);
  const inactivos = servicios.filter((s) => !s.activo).length;

  function nuevo() { setForm({ ...VACIO }); setError(null); setAviso(null); }
  function editar(s: Servicio) {
    setForm({ id: s.id, nombre: s.nombre, cups: s.cups_codigo ? { codigo: s.cups_codigo, descripcion: "", usos: 0 } : null, categoria: s.categoria ?? "", precio: String(s.precio_base), duracion: s.duracion_min ? String(s.duracion_min) : "", activo: s.activo });
    setError(null); setAviso(null);
  }

  async function guardar() {
    if (!form) return;
    setOcupado(true); setError(null);
    const r = await conRespuesta(guardarServicio(form.id, { nombre: form.nombre, cups_codigo: form.cups?.codigo ?? null, categoria: form.categoria, precio: form.precio, duracion_min: form.duracion || null, activo: form.activo }));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    setServicios(r.servicios); setForm(null); setAviso(form.id ? "Servicio guardado." : "Servicio creado.");
  }

  async function alternar(s: Servicio) {
    setOcupado(true); setError(null);
    const r = await conRespuesta(cambiarActivoServicio(s.id, !s.activo));
    setOcupado(false); setConfirmando(null);
    if (!r.ok) return setError(r.error);
    setServicios(r.servicios); setAviso(s.activo ? `«${s.nombre}» quedó inactivo. Los presupuestos que ya lo tienen no cambian.` : `«${s.nombre}» volvió a estar activo.`);
  }

  function exportar(tipo: "csv" | "xlsx") {
    const filas = serviciosAFilas(servicios);
    if (tipo === "csv") descargarArchivo(crearCsv(filas), "servicios-y-precios.csv", "text/csv;charset=utf-8");
    else descargarArchivo(crearXlsx([{ nombre: "Servicios", filas, anchos: [40, 14, 20, 16, 16, 10] }]), "servicios-y-precios.xlsx", MIME_XLSX);
  }
  function ejemplo() {
    descargarArchivo(crearXlsx([
      { nombre: "Servicios", filas: plantillaServicios(), anchos: [40, 14, 20, 16, 16, 10] },
      { nombre: "Instrucciones", filas: INSTRUCCIONES_SERVICIOS, anchos: [20, 14, 90] },
    ]), "ejemplo-servicios-y-precios.xlsx", MIME_XLSX);
  }

  async function elegirArchivo(f: File | undefined) {
    if (!f) return;
    setError(null); setInforme(null); setImportacion(null);
    try {
      const r = leerServiciosDeFilas(await leerArchivo(f));
      if (r.fatal) setError(r.fatal); else setImportacion(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos leer el archivo.");
    }
    if (archivo.current) archivo.current.value = "";
  }
  async function confirmarImportacion() {
    if (!importacion) return;
    setOcupado(true); setError(null);
    const r = await conRespuesta(importarServicios(importacion.validas.map(({ fila: _f, ...x }) => { void _f; return x; })), MS_LOTE);
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    setServicios(r.servicios); setInforme(r.informe ?? null); setImportacion(null);
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold text-marino-900">Servicios y precios</h1>
        <Button onClick={nuevo}><Plus aria-hidden="true" className="size-5" />Nuevo servicio</Button>
        <Button variant="secundario" onClick={() => archivo.current?.click()}><Upload aria-hidden="true" className="size-5" />Importar</Button>
        {servicios.length ? (
          <>
            <Button variant="secundario" onClick={() => exportar("xlsx")}><Download aria-hidden="true" className="size-5" />Excel</Button>
            <Button variant="secundario" onClick={() => exportar("csv")}><Download aria-hidden="true" className="size-5" />CSV</Button>
          </>
        ) : null}
        <input ref={archivo} type="file" accept=".xlsx,.csv,.txt" className="sr-only" aria-label="Archivo de servicios (.xlsx o .csv)" onChange={(e) => void elegirArchivo(e.target.files?.[0])} />
      </div>

      {error ? <Alert tone="peligro">{error}</Alert> : null}
      {aviso ? <Alert tone="exito">{aviso}</Alert> : null}

      {importacion ? (
        <section aria-labelledby="sv-imp" className="grid gap-3 rounded-lg border border-marino-300 bg-marino-50 p-4">
          <h2 id="sv-imp" className="text-lg font-bold text-marino-900">Revisa antes de importar</h2>
          <p className="text-base">
            <strong>{importacion.validas.length}</strong> {importacion.validas.length === 1 ? "servicio listo" : "servicios listos"} para guardar. Si un nombre ya existe, se actualiza su precio y datos.
            {importacion.errores.length ? <> <strong>{importacion.errores.length}</strong> {importacion.errores.length === 1 ? "fila tiene un problema y se omite" : "filas tienen problemas y se omiten"}.</> : null}
          </p>
          {importacion.errores.length ? (
            <ul className="max-h-40 overflow-y-auto rounded-lg border border-peligro-borde bg-peligro-fondo p-3 text-base text-peligro">
              {importacion.errores.slice(0, 50).map((e) => <li key={e.fila}>Fila {e.fila}: {e.mensaje}</li>)}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void confirmarImportacion()} loading={ocupado} loadingText="Importando…" disabled={!importacion.validas.length}>Importar {importacion.validas.length} {importacion.validas.length === 1 ? "servicio" : "servicios"}</Button>
            <Button variant="fantasma" onClick={() => setImportacion(null)}>Cancelar</Button>
          </div>
          <p className="text-sm text-tinta-suave">Columnas que se leen: {ENCABEZADOS_SERVICIOS.join(", ")}.</p>
        </section>
      ) : null}
      {informe ? (
        <Alert tone={informe.errores.length ? "aviso" : "exito"} title="Importación terminada">
          {informe.creados} {informe.creados === 1 ? "servicio nuevo" : "servicios nuevos"} y {informe.actualizados} {informe.actualizados === 1 ? "actualizado" : "actualizados"}.
          {informe.errores.length ? <ul className="mt-1 list-disc pl-5">{informe.errores.slice(0, 20).map((e) => <li key={e.fila}>{e.mensaje}</li>)}</ul> : null}
        </Alert>
      ) : null}

      {form ? (
        <section aria-labelledby="sv-form" className="grid gap-4 rounded-lg border border-linea bg-superficie p-4 lg:p-5">
          <h2 id="sv-form" className="text-xl font-bold text-marino-900">{form.id ? "Editar servicio" : "Nuevo servicio"}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2"><Label htmlFor="sv-nombre">Nombre del servicio *</Label><Input id="sv-nombre" value={form.nombre} maxLength={160} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Como lo verá el paciente en el presupuesto" /></div>
            <div><Label htmlFor="sv-precio">Precio base (pesos) *</Label><Input id="sv-precio" inputMode="numeric" value={form.precio} onChange={(e) => setForm({ ...form, precio: e.target.value })} placeholder="Por ejemplo 80000" className="datos" /><p className="mt-1 text-sm text-tinta-suave">Solo pesos enteros, sin centavos.</p></div>
            <div><Label htmlFor="sv-cat">Categoría</Label><Input id="sv-cat" list="sv-cats" value={form.categoria} maxLength={60} onChange={(e) => setForm({ ...form, categoria: e.target.value })} /><datalist id="sv-cats">{CATEGORIAS_SUGERIDAS.map((c) => <option key={c} value={c} />)}</datalist></div>
            <div><Label htmlFor="sv-dur">Duración en minutos (opcional)</Label><Input id="sv-dur" inputMode="numeric" value={form.duracion} onChange={(e) => setForm({ ...form, duracion: e.target.value })} className="datos" /></div>
            {form.id ? <label className="flex min-h-11 items-center gap-2 self-end text-base"><input type="checkbox" className="size-5" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />Servicio activo (se puede usar en presupuestos)</label> : null}
            <div className="md:col-span-2">
              <BuscarCups valor={form.cups} onChange={(c) => setForm({ ...form, cups: c })} obligatorio={false} catalogoConDatos={cupsConDatos} buscar={buscarCupsServicio} etiqueta="Código CUPS" ayuda="Busca por código o por nombre. Sirve para RIPS y para traer tratamientos del odontograma." />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void guardar()} loading={ocupado} loadingText="Guardando…">Guardar servicio</Button>
            <Button variant="fantasma" onClick={() => setForm(null)}>Cancelar</Button>
          </div>
        </section>
      ) : null}

      {!servicios.length && !form && !importacion ? (
        <EstadoVacio onCrear={nuevo} onImportar={() => archivo.current?.click()} onPlantilla={ejemplo} />
      ) : null}

      {servicios.length ? (
        <section aria-label="Lista de servicios" className="grid gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-60 flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" />
              <Input type="search" aria-label="Buscar servicios por nombre, categoría o código CUPS" placeholder="Buscar por nombre, categoría o código CUPS" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
            </div>
            {inactivos ? <label className="flex min-h-11 items-center gap-2 text-base"><input type="checkbox" className="size-5" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} />Ver inactivos ({inactivos})</label> : null}
            <Button variant="fantasma" onClick={ejemplo}><Download aria-hidden="true" className="size-5" />Archivo de ejemplo</Button>
          </div>
          <p role="status" className="text-sm text-tinta-suave">{lista.length} {lista.length === 1 ? "servicio" : "servicios"}{q ? " encontrados" : ""}</p>
          {lista.length ? (
            <ul className="divide-y divide-linea overflow-hidden rounded-lg border border-linea bg-superficie">
              {lista.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-56 flex-1">
                    <p className="text-base font-semibold text-tinta">{s.nombre}{!s.activo ? <Badge tone="neutro" className="ml-2">Inactivo</Badge> : null}</p>
                    <p className="datos text-sm text-tinta-suave">{[s.cups_codigo ? `CUPS ${s.cups_codigo}` : null, s.categoria, s.duracion_min ? `${s.duracion_min} min` : null].filter(Boolean).join(" · ") || "Sin código CUPS ni categoría"}</p>
                  </div>
                  <p className="datos w-32 text-right text-lg font-bold text-marino-900">{formatoCop(s.precio_base)}</p>
                  <div className="flex items-center gap-2">
                    <Button variant="secundario" onClick={() => editar(s)} aria-label={`Editar ${s.nombre}`}><Pencil aria-hidden="true" className="size-5" />Editar</Button>
                    {confirmando === s.id ? (
                      <>
                        <Button variant={s.activo ? "peligro" : "primario"} onClick={() => void alternar(s)} loading={ocupado}>{s.activo ? "Sí, inactivar" : "Sí, activar"}</Button>
                        <Button variant="fantasma" onClick={() => setConfirmando(null)}>No</Button>
                      </>
                    ) : (
                      <Button variant="fantasma" onClick={() => setConfirmando(s.id)} aria-label={`${s.activo ? "Inactivar" : "Activar"} ${s.nombre}`}>{s.activo ? "Inactivar" : "Activar"}</Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-linea bg-superficie p-5 text-base text-tinta-suave">Ningún servicio coincide con «{q}».</p>
          )}
          <p className="text-sm text-tinta-suave">Inactivar no borra nada: los presupuestos ya hechos conservan el precio con el que se hicieron.</p>
        </section>
      ) : null}
    </div>
  );
}
