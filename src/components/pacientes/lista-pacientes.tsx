"use client";

import { ChevronRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { cargarMasPacientes } from "@/app/(app)/pacientes/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { documentoLegible, nombreLista } from "@/lib/pacientes/formato";
import type { CursorPacientes, FiltroEstado, PacienteFila } from "@/lib/pacientes/tipos";
import { calcularEdad, formatearTelefono } from "@/lib/pacientes/validacion";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";

interface Props {
  q: string;
  estado: FiltroEstado;
  inicial: PacienteFila[];
  siguienteInicial: CursorPacientes | null;
}

function EstadoBadge({ p }: { p: PacienteFila }) {
  return p.estado === "activo" ? <Badge tone="exito">Activo</Badge> : <Badge tone="neutro">Inactivo</Badge>;
}

function AlertaBadge() {
  return (
    <Badge tone="peligro" className="gap-1">
      <TriangleAlert aria-hidden="true" className="size-4" />
      Alerta médica
    </Badge>
  );
}

/** Tarjetas en móvil y tabla con cifras tabulares en escritorio. «Mostrar más» pide la siguiente página por cursor. */
export function ListaPacientes({ q, estado, inicial, siguienteInicial }: Props) {
  const [items, setItems] = useState(inicial);
  const [siguiente, setSiguiente] = useState(siguienteInicial);
  const [error, setError] = useState<string | null>(null);
  const [cargando, empezar] = useTransition();

  function mostrarMas() {
    if (!siguiente) return;
    setError(null);
    empezar(async () => {
      const r = await conRespuesta(cargarMasPacientes({ q, estado, cursor: siguiente }), 25_000, SIN_CARGA);
      if (!r.ok) return setError(r.error);
      setItems((prev) => [...prev, ...r.items.filter((n) => !prev.some((p) => p.id === n.id))]);
      setSiguiente(r.siguiente);
    });
  }

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-8 text-center">
        <p className="text-xl font-bold text-marino-900">{q ? "No encontramos pacientes con esa búsqueda" : estado === "inactivo" ? "No hay pacientes inactivos" : "Aún no hay pacientes"}</p>
        <p className="mt-1 text-tinta-suave">
          {q ? "Revisa el nombre o el documento, o prueba con menos palabras." : "Crea el primero o importa tu lista desde Excel."}
        </p>
      </div>
    );
  }

  return (
    <div>
      <p className="mb-3 text-sm text-tinta-suave" aria-live="polite">
        Mostrando {items.length} {items.length === 1 ? "paciente" : "pacientes"}{siguiente ? " (hay más)" : ""}
      </p>

      {/* Móvil: tarjetas compactas */}
      <ul className="grid gap-2 md:hidden">
        {items.map((p) => (
          <li key={p.id}>
            <Link href={`/pacientes/${p.id}`} className="flex min-h-16 items-center gap-3 rounded-lg border border-linea bg-superficie px-4 py-3 shadow-sm active:bg-marino-50">
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold text-marino-900">{nombreLista(p)}</p>
                <p className="datos text-sm text-tinta-suave">
                  {p.tipo_documento} {documentoLegible(p.numero_documento)}
                  {p.telefono_movil ? ` · ${formatearTelefono(p.telefono_movil)}` : ""}
                </p>
                {p.alertas_medicas || p.estado === "inactivo" ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {p.alertas_medicas ? <AlertaBadge /> : null}
                    {p.estado === "inactivo" ? <EstadoBadge p={p} /> : null}
                  </div>
                ) : null}
              </div>
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-marino-700" />
            </Link>
          </li>
        ))}
      </ul>

      {/* Escritorio: tabla */}
      <div className="hidden overflow-hidden rounded-lg border border-linea bg-superficie shadow-sm md:block">
        <table className="w-full text-left">
          <caption className="sr-only">Lista de pacientes</caption>
          <thead className="border-b border-linea-fuerte bg-superficie-2 text-sm text-marino-900">
            <tr>
              <th scope="col" className="px-4 py-3 font-bold">Paciente</th>
              <th scope="col" className="px-4 py-3 font-bold">Documento</th>
              <th scope="col" className="px-4 py-3 font-bold">Celular</th>
              <th scope="col" className="px-4 py-3 text-right font-bold">Edad</th>
              <th scope="col" className="px-4 py-3 font-bold">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-linea">
            {items.map((p) => {
              const edad = calcularEdad(p.fecha_nacimiento);
              return (
                <tr key={p.id} className="hover:bg-marino-50/60">
                  <td className="px-4 py-2.5">
                    <Link href={`/pacientes/${p.id}`} className="inline-flex min-h-11 items-center gap-2 font-bold text-marino-900 underline-offset-4 hover:underline">
                      {nombreLista(p)}
                    </Link>
                    {p.alertas_medicas ? <span className="ml-2"><AlertaBadge /></span> : null}
                  </td>
                  <td className="datos px-4 py-2.5 text-tinta">
                    <span className="text-tinta-suave">{p.tipo_documento}</span> {documentoLegible(p.numero_documento)}
                  </td>
                  <td className="datos px-4 py-2.5">{formatearTelefono(p.telefono_movil) || <span className="text-tinta-suave">—</span>}</td>
                  <td className="datos px-4 py-2.5 text-right">{edad === null ? <span className="text-tinta-suave">—</span> : `${edad} años`}</td>
                  <td className="px-4 py-2.5"><EstadoBadge p={p} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {error ? <Alert tone="peligro" className="mt-4">{error}</Alert> : null}
      {siguiente ? (
        <div className="mt-5 flex justify-center">
          <Button variant="secundario" onClick={mostrarMas} loading={cargando} loadingText="Cargando…" className="min-h-12 px-8">
            Mostrar más pacientes
          </Button>
        </div>
      ) : null}
    </div>
  );
}
