"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { guardarCodigoSede, guardarDocumentoProfesional, guardarFacturador, type ResultadoRips } from "@/app/(app)/configuracion/rips/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { conRespuesta } from "@/lib/respuesta";
import { CAMPOS_POR_DEFECTO, TIPOS_DOCUMENTO_PROFESIONAL, type CampoPorDefecto, type DatosFacturador, type ListaRef } from "@/lib/rips/datos";
import { CampoRef } from "./campo-ref";

const CAJA = "grid scroll-mt-24 gap-4 rounded-lg border border-linea bg-superficie p-5";

function useGuardar() {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tono: "exito" | "peligro"; texto: string } | null>(null);
  async function guardar(accion: () => Promise<ResultadoRips>) {
    setOcupado(true);
    setAviso(null);
    const r = await conRespuesta(accion());
    setOcupado(false);
    setAviso(r.ok ? { tono: "exito", texto: "Guardado." } : { tono: "peligro", texto: r.error });
    if (r.ok) router.refresh();
  }
  return { ocupado, aviso, guardar };
}

export function FacturadorForm({ inicial, listas }: { inicial: DatosFacturador | null; listas: Record<string, ListaRef> }) {
  const [nit, setNit] = useState(inicial?.nit ?? "");
  const [razon, setRazon] = useState(inicial?.razon_social ?? "");
  const [factura, setFactura] = useState(inicial?.factura_electronica ?? true);
  const [codigos, setCodigos] = useState(() => Object.fromEntries(CAMPOS_POR_DEFECTO.map((c) => [c.campo, inicial?.[c.campo] ?? ""])) as Record<CampoPorDefecto, string>);
  const { ocupado, aviso, guardar } = useGuardar();
  return (
    <section id="datos-clinica" aria-labelledby="t-datos-clinica" className={CAJA}>
      <h2 id="t-datos-clinica" className="text-xl font-bold text-marino-900">Datos de la clínica y valores habituales</h2>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void guardar(() => guardarFacturador({ ...codigos, nit, razon_social: razon, factura_electronica: factura })); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="rips-nit">NIT sin dígito de verificación</Label>
            <Input id="rips-nit" className="datos" inputMode="numeric" value={nit} onChange={(e) => setNit(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rips-razon">Razón social</Label>
            <Input id="rips-razon" value={razon} maxLength={200} onChange={(e) => setRazon(e.target.value)} />
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input type="checkbox" className="size-6 accent-marino-900" checked={factura} onChange={(e) => setFactura(e.target.checked)} />
          La clínica emite factura electrónica
        </label>
        <p className="text-base text-tinta-suave">Estos valores se usan en los RIPS cuando no se indique otra cosa.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {CAMPOS_POR_DEFECTO.map((c) => (
            <CampoRef key={c.campo} id={`rips-${c.campo}`} etiqueta={c.etiqueta} lista={"uso" in c ? { ...listas[c.tabla], opciones: listas[c.tabla].opciones.filter((o) => !o.usos || o.usos.includes(c.uso)) } : listas[c.tabla]} valor={codigos[c.campo]} onCambio={(v) => setCodigos((x) => ({ ...x, [c.campo]: v }))} />
          ))}
        </div>
        {aviso ? <Alert tone={aviso.tono}>{aviso.texto}</Alert> : null}
        <div><Button type="submit" loading={ocupado} loadingText="Guardando…">Guardar datos de la clínica</Button></div>
      </form>
    </section>
  );
}

function Sede({ sede }: { sede: { id: string; name: string; codigo_habilitacion: string | null } }) {
  const [codigo, setCodigo] = useState(sede.codigo_habilitacion ?? "");
  const { ocupado, aviso, guardar } = useGuardar();
  return (
    <li className="grid gap-2 py-3">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void guardar(() => guardarCodigoSede(sede.id, codigo)); }}>
        <div className="min-w-56 flex-1">
          <Label htmlFor={`sede-${sede.id}`}>{sede.name}</Label>
          <Input id={`sede-${sede.id}`} className="datos" inputMode="numeric" maxLength={12} value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="12 números" />
        </div>
        <Button type="submit" loading={ocupado} loadingText="Guardando…" aria-label={`Guardar el código de ${sede.name}`}>Guardar</Button>
      </form>
      {aviso ? <Alert tone={aviso.tono}>{aviso.texto}</Alert> : null}
    </li>
  );
}

export function SedesForm({ sedes }: { sedes: Array<{ id: string; name: string; codigo_habilitacion: string | null }> }) {
  return (
    <section id="sedes" aria-labelledby="t-sedes" className={CAJA}>
      <h2 id="t-sedes" className="text-xl font-bold text-marino-900">Código de habilitación por sede</h2>
      {sedes.length ? <ul className="divide-y divide-linea">{sedes.map((s) => <Sede key={s.id} sede={s} />)}</ul> : <p className="text-base text-tinta-suave">No hay sedes registradas.</p>}
    </section>
  );
}

type Profesional = { id: string; nombre: string; tipo_documento: string | null; numero_documento: string | null };

function Documento({ p }: { p: Profesional }) {
  const [tipo, setTipo] = useState(p.tipo_documento ?? "");
  const [numero, setNumero] = useState(p.numero_documento ?? "");
  const { ocupado, aviso, guardar } = useGuardar();
  return (
    <li className="grid gap-2 py-3">
      <p className="text-lg font-bold text-tinta">{p.nombre}</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void guardar(() => guardarDocumentoProfesional(p.id, tipo, numero)); }}>
        <div className="min-w-56">
          <Label htmlFor={`tipo-${p.id}`}>Tipo de documento</Label>
          <Select id={`tipo-${p.id}`} value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Sin indicar</option>
            {TIPOS_DOCUMENTO_PROFESIONAL.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}
          </Select>
        </div>
        <div className="min-w-48 flex-1">
          <Label htmlFor={`num-${p.id}`}>Número</Label>
          <Input id={`num-${p.id}`} className="datos" value={numero} maxLength={24} onChange={(e) => setNumero(e.target.value)} />
        </div>
        <Button type="submit" loading={ocupado} loadingText="Guardando…" aria-label={`Guardar el documento de ${p.nombre}`}>Guardar</Button>
      </form>
      {aviso ? <Alert tone={aviso.tono}>{aviso.texto}</Alert> : null}
    </li>
  );
}

export function DocumentosProfesionales({ profesionales, agenda }: { profesionales: Profesional[]; agenda: boolean }) {
  return (
    <section id="profesionales" aria-labelledby="t-profesionales" className={CAJA}>
      <h2 id="t-profesionales" className="text-xl font-bold text-marino-900">Documento de cada profesional</h2>
      {profesionales.length ? <ul className="divide-y divide-linea">{profesionales.map((p) => <Documento key={p.id} p={p} />)}</ul> : (
        <p className="text-base text-tinta-suave">{agenda ? "Aún no hay profesionales activos. Agrégalos en Configuración, Agenda." : "Para ver y editar los profesionales, activa el módulo Agenda."}</p>
      )}
    </section>
  );
}
