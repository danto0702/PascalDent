import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { ETIQUETA_FALTANTE_CLINICA, faltaTabla, type Preparacion } from "@/lib/rips/datos";

const enlace = "inline-flex min-h-11 items-center font-semibold text-marino-800 underline underline-offset-2";

function Punto({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <li className="py-3">
      <h3 className="text-lg font-bold text-tinta">{titulo}</h3>
      {children}
    </li>
  );
}

const DATOS_PACIENTE = [
  ["fecha_nacimiento", "fecha de nacimiento"], ["sexo", "sexo"], ["municipio", "municipio"], ["zona", "zona"],
  ["tipo_usuario", "tipo de usuario"], ["pais_residencia", "país de residencia"], ["pais_origen", "país de origen"],
] as const;

export function LoQueFalta({ falta, plataforma }: { falta: Preparacion; plataforma: boolean }) {
  const p = falta.pacientes_incompletos;
  const completo = !falta.tablas_faltantes.length && !falta.clinica_faltantes.length && !falta.sedes_sin_codigo.length
    && !falta.profesionales_sin_documento.length && !p.total && !falta.convenios_sin_pagador.length;
  return (
    <section aria-labelledby="falta-rips" className="rounded-lg border border-linea bg-superficie p-5">
      <h2 id="falta-rips" className="text-xl font-bold text-marino-900">Lo que falta para generar RIPS</h2>
      {completo ? <Alert tone="exito" className="mt-3">Los datos base están completos.</Alert> : (
        <ul className="mt-2 divide-y divide-linea text-base">
          {falta.tablas_faltantes.length ? (
            <Punto titulo="Tablas del Ministerio">
              <ul className="grid gap-1">{falta.tablas_faltantes.map((t) => <li key={t.code}>{faltaTabla(t.nombre)}</li>)}</ul>
              {plataforma ? <Link href="/admin/rips" className={enlace}>Ir a cargar las tablas</Link> : <p className="mt-1 text-tinta-suave">Las carga el administrador de la plataforma: avísale.</p>}
            </Punto>
          ) : null}
          {falta.clinica_faltantes.length ? (
            <Punto titulo="Datos de la clínica">
              <p>{falta.clinica_faltantes.map((c) => ETIQUETA_FALTANTE_CLINICA[c] ?? c).join(", ")}.</p>
              <a href="#datos-clinica" className={enlace}>Completar los datos de la clínica</a>
            </Punto>
          ) : null}
          {falta.sedes_sin_codigo.length ? (
            <Punto titulo="Sedes sin código de habilitación">
              <p>{falta.sedes_sin_codigo.map((s) => s.nombre).join(", ")}.</p>
              <a href="#sedes" className={enlace}>Escribir el código</a>
            </Punto>
          ) : null}
          {falta.profesionales_sin_documento.length ? (
            <Punto titulo="Profesionales sin documento">
              <p>{falta.profesionales_sin_documento.map((s) => s.nombre).join(", ")}.</p>
              <a href="#profesionales" className={enlace}>Escribir los documentos</a>
            </Punto>
          ) : null}
          {p.total ? (
            <Punto titulo="Pacientes con datos incompletos">
              <p><span className="datos font-bold">{p.total.toLocaleString("es-CO")}</span> de <span className="datos">{p.activos.toLocaleString("es-CO")}</span> pacientes activos. Falta:{" "}
                {DATOS_PACIENTE.filter(([k]) => p[k] > 0).map(([k, t]) => `${t} (${p[k].toLocaleString("es-CO")})`).join(", ")}.</p>
              <Link href="/pacientes" className={enlace}>Ir a Pacientes</Link>
            </Punto>
          ) : null}
          {falta.convenios_sin_pagador.length ? (
            <Punto titulo="Convenios sin tipo de pagador">
              <p>{falta.convenios_sin_pagador.map((s) => s.nombre).join(", ")}.</p>
              <Link href="/configuracion/convenios" className={enlace}>Ir a Convenios</Link>
            </Punto>
          ) : null}
        </ul>
      )}
    </section>
  );
}
