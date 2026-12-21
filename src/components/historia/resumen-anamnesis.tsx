import { ANTECEDENTES, HABITOS, SIGNOS, ZONAS_EXAMEN, type VersionAnamnesis } from "@/lib/historia/anamnesis";
import { fechaHora } from "@/lib/historia/formato";

function Fila({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="py-1.5">
      <dt className="text-sm font-semibold text-tinta-suave">{etiqueta}</dt>
      <dd className="text-base text-tinta">{children || <span className="text-tinta-suave">Sin indicar</span>}</dd>
    </div>
  );
}

/** Una versión de la anamnesis en solo lectura (pantalla e impresión). */
export function ResumenAnamnesis({ v }: { v: VersionAnamnesis }) {
  const positivos = ANTECEDENTES.filter((a) => v.antecedentes_medicos?.[a.clave]?.si === true);
  const negativos = ANTECEDENTES.filter((a) => v.antecedentes_medicos?.[a.clave]?.si === false);
  const habitos = HABITOS.filter((h) => v.habitos?.[h.clave]?.si === true);
  const signos = SIGNOS.filter((s) => v.signos_vitales?.[s.clave] !== undefined && v.signos_vitales[s.clave] !== "");
  const examen = ZONAS_EXAMEN.filter((z) => v.examen_estomatologico?.[z.clave]?.estado);
  return (
    <dl className="grid gap-x-8 sm:grid-cols-2">
      <div className="sm:col-span-2"><Fila etiqueta="Motivo de consulta">{v.motivo_consulta}</Fila></div>
      <div className="sm:col-span-2"><Fila etiqueta="Enfermedad actual">{v.enfermedad_actual}</Fila></div>
      <div className="sm:col-span-2">
        <Fila etiqueta="Antecedentes médicos que SÍ tiene">
          {positivos.length ? (
            <ul className="flex flex-wrap gap-2 pt-1">
              {positivos.map((a) => {
                const d = v.antecedentes_medicos[a.clave]?.detalle;
                return <li key={a.clave} className="rounded-md border border-peligro-borde bg-peligro-fondo px-2.5 py-1 text-base font-semibold text-peligro">{a.etiqueta.split(" (")[0]}{d ? `: ${d}` : ""}</li>;
              })}
            </ul>
          ) : (
            "Ninguno referido"
          )}
        </Fila>
      </div>
      {negativos.length ? <div className="sm:col-span-2"><Fila etiqueta="Respondió No a">{negativos.map((a) => a.etiqueta.split(" (")[0]).join(", ")}</Fila></div> : null}
      <Fila etiqueta="Antecedentes odontológicos">{v.antecedentes_odontologicos}</Fila>
      <Fila etiqueta="Medicamentos actuales">{v.medicamentos}</Fila>
      <Fila etiqueta="Hábitos">{habitos.length ? habitos.map((h) => `${h.etiqueta.split(" (")[0]}${v.habitos[h.clave]?.detalle ? ` (${v.habitos[h.clave].detalle})` : ""}`).join(", ") : "Ninguno referido"}</Fila>
      <Fila etiqueta="Signos vitales">{signos.length ? <span className="datos">{signos.map((s) => `${s.etiqueta}: ${v.signos_vitales[s.clave]} ${s.unidad}`).join(" · ")}</span> : ""}</Fila>
      <div className="sm:col-span-2">
        <Fila etiqueta="Examen estomatológico">
          {examen.length ? (
            <ul className="grid gap-0.5">
              {examen.map((z) => {
                const x = v.examen_estomatologico[z.clave];
                return <li key={z.clave}><span className="font-semibold">{z.etiqueta}:</span> {x.estado === "normal" ? "Normal" : <span className="font-semibold text-aviso">Anormal. {x.hallazgo}</span>}</li>;
              })}
            </ul>
          ) : ""}
        </Fila>
      </div>
      <p className="datos text-sm text-tinta-suave sm:col-span-2">Versión {v.version} · {v.autor ?? "Usuario"} · {fechaHora(v.created_at)}</p>
    </dl>
  );
}
