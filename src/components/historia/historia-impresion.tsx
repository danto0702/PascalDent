import type { Membrete } from "@/lib/membrete/membrete";
import { PieMembrete } from "@/components/membrete/membrete";
import { EncabezadoImpresion } from "./encabezado-impresion";
import { calcularEstado, etiquetaSuperficie, listaCronologica, TIPO_LABEL } from "@/lib/historia/odontograma";
import { fechaHora, soloFecha } from "@/lib/historia/formato";
import type { DatosHistoria } from "@/lib/historia/tipos";
import { TIPO_DOCUMENTO_LABEL } from "@/lib/pacientes/constantes";
import { documentoLegible, nombreCompleto } from "@/lib/pacientes/formato";
import type { PacienteFila } from "@/lib/pacientes/tipos";
import { calcularEdad } from "@/lib/pacientes/validacion";
import { OdontogramaSvg } from "./odontograma-svg";
import { ResumenAnamnesis } from "./resumen-anamnesis";
import { NotasDe } from "./nota-aclaratoria";
import { formatoCie10 } from "@/lib/historia/evolucion";
import { tituloImagen, type ImagenHistoria } from "@/lib/historia/imagenes";
import { resumenItem } from "@/lib/historia/receta";

function Titulo({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-6 border-b-2 border-marino-900 pb-1 text-xl font-bold text-marino-900 break-after-avoid">{children}</h2>;
}

/** Vista de impresión de la historia (CSS print): clínica, paciente, anamnesis vigente, odontograma y entradas. */
export function HistoriaImpresion({ clinica, paciente, datos, imagenes = [], impresoPor, impresoEn }: { clinica: Membrete; paciente: PacienteFila; datos: DatosHistoria; imagenes?: readonly ImagenHistoria[]; impresoPor: string; impresoEn: string }) {
  const vigente = datos.versiones[0] ?? null;
  const actual = calcularEstado(datos.entradas);
  const inicial = calcularEstado(datos.entradas, { inicial: true });
  const lista = listaCronologica(datos.entradas).reverse();
  const nombres = new Map(datos.condiciones.map((c) => [c.code, c.nombre]));
  const edad = calcularEdad(paciente.fecha_nacimiento);
  const notasDe = (tabla: string, id: string) => datos.notas.filter((n) => n.target_table === tabla && n.target_id === id);
  const temporales = datos.entradas.some((e) => e.diente >= 51);

  return (
    <article className="mx-auto max-w-[210mm] bg-superficie p-6 text-tinta print:p-0">
      <EncabezadoImpresion clinica={clinica} titulo="Historia clínica" derecha={<>Impresa el {impresoEn}<br />por {impresoPor}</>} />

      <section aria-label="Datos del paciente" className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-base">
        <p className="col-span-2 text-xl font-bold">{nombreCompleto(paciente)}</p>
        <p><span className="font-semibold">Documento: </span><span className="datos">{TIPO_DOCUMENTO_LABEL[paciente.tipo_documento]} {documentoLegible(paciente.numero_documento)}</span></p>
        <p><span className="font-semibold">Edad: </span><span className="datos">{edad !== null ? `${edad} años` : "Sin indicar"}</span></p>
        {paciente.fecha_nacimiento ? <p><span className="font-semibold">Nacimiento: </span><span className="datos">{soloFecha(`${paciente.fecha_nacimiento}T12:00:00Z`)}</span></p> : null}
        {paciente.eps ? <p><span className="font-semibold">EPS: </span>{paciente.eps}</p> : null}
        {paciente.alertas_medicas ? <p className="col-span-2 rounded-md border border-peligro-borde bg-peligro-fondo px-3 py-1.5 font-semibold text-peligro">Alertas médicas: {paciente.alertas_medicas}</p> : null}
      </section>

      <Titulo>Anamnesis vigente</Titulo>
      {vigente ? (
        <div className="mt-3 break-inside-avoid">
          <ResumenAnamnesis v={vigente} />
          <NotasDe notas={notasDe("anamnesis_versions", vigente.id)} />
        </div>
      ) : (
        <p className="mt-3 text-base text-tinta-suave">Sin anamnesis registrada.</p>
      )}
      {datos.versiones.length > 1 ? <p className="datos mt-2 text-sm text-tinta-suave">Esta historia tiene {datos.versiones.length} versiones de anamnesis; las anteriores quedan en el sistema, con su autor y fecha.</p> : null}

      {datos.odontograma ? (
        <>
          <Titulo>Odontograma</Titulo>
          <div className="break-inside-avoid text-marino-900">
            <p className="mt-3 text-base font-semibold">Actual</p>
            <OdontogramaSvg dentadura="permanente" estado={actual} condiciones={datos.condiciones} className="h-auto w-full" prefijo="pa" />
            {temporales ? <OdontogramaSvg dentadura="temporal" estado={actual} condiciones={datos.condiciones} className="mx-auto mt-2 h-auto w-3/5" prefijo="pt" /> : null}
            <p className="mt-3 text-base font-semibold">Inicial (diagnóstico inicial)</p>
            <OdontogramaSvg dentadura="permanente" estado={inicial} condiciones={datos.condiciones} className="h-auto w-full" prefijo="pi" />
            <p className="mt-2 flex flex-wrap gap-x-5 text-sm text-tinta"><span><b style={{ color: "#B3261E" }}>■</b> Rojo: patología, hallazgo pendiente o plan</span><span><b style={{ color: "#1B5FA8" }}>■</b> Azul: realizado o restauración existente</span><span><b style={{ color: "#475A6E" }}>■</b> Gris: otros</span></p>
          </div>

          <Titulo>Entradas del odontograma (cronológicas)</Titulo>
          {lista.length ? (
            <div tabIndex={0} className="overflow-x-auto print:overflow-visible"><table className="mt-3 w-full text-left text-sm">
              <thead><tr className="border-b border-linea-fuerte"><th scope="col" className="py-1 pr-2">Fecha</th><th scope="col" className="pr-2">Diente</th><th scope="col" className="pr-2">Registro</th><th scope="col" className="pr-2">CUPS</th><th scope="col">Autor</th></tr></thead>
              <tbody className="divide-y divide-linea">
                {lista.map((e) => (
                  <tr key={e.id} className="break-inside-avoid align-top">
                    <td className="datos whitespace-nowrap py-1.5 pr-3">{fechaHora(e.created_at)}</td>
                    <td className="datos whitespace-nowrap pr-3">{e.diente}{e.superficie ? ` ${etiquetaSuperficie(e.diente, e.superficie)}` : ""}</td>
                    <td className="pr-2">
                      <span className={e.anulada ? "line-through" : undefined}>{e.estado === "anulacion" ? "Anulación de " : ""}{nombres.get(e.condition_code) ?? e.condition_code} · {TIPO_LABEL[e.tipo]}</span>
                      {e.anulada ? <b> (anulada)</b> : null}
                      {e.motivo ? <><br />Motivo: {e.motivo}</> : null}
                      {notasDe("odontogram_entries", e.id).map((n) => <span key={n.id} className="justificado block italic">Nota aclaratoria: {n.texto} ({n.autor}, {fechaHora(n.created_at)})</span>)}
                    </td>
                    <td className="pr-2">{e.cups_codigo ? <><span className="datos font-semibold">{e.cups_codigo}</span>{datos.cupsDescripciones[e.cups_codigo] ? <><br />{datos.cupsDescripciones[e.cups_codigo]}</> : null}</> : "—"}</td>
                    <td>{e.autor ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          ) : (
            <p className="mt-3 text-base text-tinta-suave">Sin entradas.</p>
          )}
        </>
      ) : null}

      {datos.modulos.evoluciones ? (
        <>
          <Titulo>Evoluciones</Titulo>
          {datos.evoluciones.length ? (
            <div className="mt-3 grid gap-4">
              {[...datos.evoluciones].reverse().map((e) => (
                <section key={e.id} className="break-inside-avoid text-base">
                  <p className="font-bold"><span className="datos">{fechaHora(e.created_at)}</span> · {e.profesional_nombre ?? "Usuario"}{e.profesional_registro ? <span className="datos font-normal"> · Reg. {e.profesional_registro}</span> : null}</p>
                  {e.formato === "soap"
                    ? ([["S", e.subjetivo], ["O", e.objetivo], ["A", e.analisis], ["P", e.plan_manejo]] as const).filter(([, v]) => v).map(([k, v]) => <p key={k} className="justificado whitespace-pre-line"><b>{k}:</b> {v}</p>)
                    : <p className="justificado whitespace-pre-line">{e.nota_libre}</p>}
                  {e.diagnosticos.length ? <p className="justificado mt-1"><b>Diagnósticos:</b> {e.diagnosticos.map((d) => `${d.cie10_codigo ? `${formatoCie10(d.cie10_codigo)} ` : ""}${d.descripcion}${d.tipo === "principal" ? " (principal)" : ""}`).join("; ")}</p> : null}
                  {e.procedimientos.length ? (
                    <p className="justificado mt-1"><b>Procedimientos:</b> {e.procedimientos.map((p) => `${p.cups_codigo ? `CUPS ${p.cups_codigo} · ` : ""}${p.descripcion}${p.diente ? ` (diente ${p.diente})` : ""}${p.cantidad > 1 ? ` x${p.cantidad}` : ""}`).join("; ")}</p>
                  ) : null}
                  {notasDe("clinical_evolutions", e.id).map((n) => <span key={n.id} className="justificado block italic">Nota aclaratoria: {n.texto} ({n.autor}, {fechaHora(n.created_at)})</span>)}
                </section>
              ))}
            </div>
          ) : <p className="mt-3 text-base text-tinta-suave">Sin evoluciones.</p>}
        </>
      ) : null}

      {datos.modulos.recetas && datos.recetas.length ? (
        <>
          <Titulo>Formulación</Titulo>
          <ul className="mt-3 grid gap-2 text-base">
            {datos.recetas.map((r) => (
              <li key={r.id} className="break-inside-avoid">
                <p className="font-bold"><span className="datos">Receta N.º {r.consecutivo} · {fechaHora(r.created_at)}</span> · {r.profesional_nombre ?? "Usuario"}{r.anulacion ? <span className="text-peligro"> · ANULADA ({r.anulacion.motivo})</span> : null}</p>
                {r.items.map((i) => <p key={i.id} className={r.anulacion ? "line-through" : undefined}>{resumenItem(i)}{i.cantidad ? ` · cant. ${i.cantidad}` : ""}</p>)}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {imagenes.length ? (
        <>
          <Titulo>Radiografías, fotos y documentos</Titulo>
          <ul className="mt-3 grid grid-cols-2 gap-4 text-base sm:grid-cols-3">
            {imagenes.map((i) => (
              <li key={i.id} className="break-inside-avoid">
                {/* eslint-disable-next-line @next/next/no-img-element -- enlace privado que vence */}
                {i.mini && !i.anulacion ? <img src={i.mini} alt="" className="mb-1 h-32 w-full rounded-md border border-linea object-contain" /> : null}
                <p className={i.anulacion ? "line-through" : "font-bold"}>{tituloImagen(i)}</p>
                <p className="text-sm">Del {soloFecha(`${i.fecha}T12:00:00Z`)}{i.extension === "pdf" ? " · documento PDF" : ""} · la subió {i.autor ?? "Usuario"}</p>
                {i.descripcion ? <p className="text-sm">{i.descripcion}</p> : null}
                {i.anulacion ? <p className="text-sm text-peligro">ANULADA ({i.anulacion.motivo})</p> : null}
                {notasDe("clinical_images", i.id).map((n) => <p key={n.id} className="text-sm italic">Nota aclaratoria: {n.texto} ({n.autor}, {fechaHora(n.created_at)})</p>)}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {datos.modulos.consentimientos && datos.consentimientos.length ? (
        <>
          <Titulo>Consentimientos informados</Titulo>
          <ul className="mt-3 grid gap-2 text-base">
            {datos.consentimientos.map((c) => (
              <li key={c.id} className="break-inside-avoid">
                <p><b>{c.template_titulo}</b> · <span className="datos">{fechaHora(c.firmado_en)}</span> · firmó {c.firmante_nombre} ({c.firmante_documento}){c.anulacion ? <span className="text-peligro"> · ANULADO ({c.anulacion.motivo})</span> : null}</p>
                <p className="datos text-sm text-tinta-suave">Hash: {c.documento_hash}</p>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <PieMembrete m={clinica} className="mt-8">
        Documento generado desde PascalDent. La historia clínica es inalterable y trazable (Resolución 1995 de 1999): las correcciones constan como notas aclaratorias.
      </PieMembrete>
    </article>
  );
}
