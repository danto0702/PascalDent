import { PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";
import { ANTECEDENTES, HABITOS, SIGNOS, ZONAS_EXAMEN, type VersionAnamnesis } from "@/lib/historia/anamnesis";
import { formatoCie10 } from "@/lib/historia/evolucion";
import { etiquetaSuperficie, idsAnuladas, TIPO_LABEL, type EntradaOdonto } from "@/lib/historia/odontograma";
import { tituloImagen } from "@/lib/historia/imagenes";
import { resumenItem } from "@/lib/historia/receta";
import { SEXO_LABEL } from "@/lib/pacientes/constantes";
import { documentoLegible } from "@/lib/pacientes/formato";
import { agrupar, momento, numero, porFecha, texto, type Indice } from "./indice";
import type { Fila, Tablas } from "./leer";

/** Un renglón de la historia: título de sección, subtítulo, «Etiqueta: texto» o texto suelto. */
export type Renglon = { t: "seccion" | "sub" | "texto" | "nota"; texto: string; etiqueta?: string };

/** Reparte las filas clínicas por paciente una sola vez (con miles de pacientes, buscar cada vez sería lentísimo). */
export function repartir(t: Tablas) {
  const de = (tabla: string, clave = "patient_id") => agrupar(t[tabla], clave);
  return {
    anamnesis: de("anamnesis_versions"), odontograma: de("odontogram_entries"), notas: de("clinical_addenda", "target_id"), notasPaciente: de("clinical_addenda"), evoluciones: de("clinical_evolutions"),
    dx: de("evolution_diagnoses", "evolution_id"), proc: de("evolution_procedures", "evolution_id"), recetas: de("prescriptions"), items: de("prescription_items", "prescription_id"), recetasAnuladas: de("prescription_voids", "prescription_id"),
    consentimientos: de("patient_consents"), consAnulados: de("consent_voids", "consent_id"),
    imagenes: de("clinical_images"), imagenesAnuladas: de("clinical_image_voids", "image_id"),
  };
}
export type Reparto = ReturnType<typeof repartir>;

const orden = (a: Fila, b: Fila) => numero(a.orden) - numero(b.orden);
const seq = (a: Fila, b: Fila) => numero(a.seq) - numero(b.seq);

export function tieneHistoria(r: Reparto, id: string): boolean {
  return [r.anamnesis, r.odontograma, r.evoluciones, r.recetas, r.consentimientos, r.imagenes, r.notasPaciente].some((m) => m.has(id));
}

/** Toda la historia de un paciente, incluidas las versiones anteriores, lo anulado y las notas aclaratorias. */
export function renglonesHistoria(p: Fila, r: Reparto, x: Indice): Renglon[] {
  const id = texto(p.id), s: Renglon[] = [];
  const seccion = (v: string) => s.push({ t: "seccion", texto: v }), sub = (v: string) => s.push({ t: "sub", texto: v });
  const dato = (etiqueta: string, v: unknown) => { if (texto(v).trim()) s.push({ t: "texto", etiqueta, texto: texto(v) }); };
  const notas = (de: unknown) => { for (const n of [...(r.notas.get(texto(de)) ?? [])].sort(porFecha)) s.push({ t: "nota", etiqueta: "Nota aclaratoria", texto: `${texto(n.texto)} (${x.usuario(n.created_by)}, ${momento(n.created_at)})` }); };

  seccion("Datos del paciente");
  dato("Documento", `${x.tipoDocumento(p.tipo_documento)} ${documentoLegible(texto(p.numero_documento))}`);
  dato("Nacimiento", p.fecha_nacimiento);
  dato("Sexo", SEXO_LABEL[p.sexo as keyof typeof SEXO_LABEL]);
  dato("Teléfono", [p.telefono_movil, p.telefono_fijo].filter(Boolean).join(" · "));
  dato("Correo", p.email);
  dato("Dirección", [p.direccion, x.municipio(p.municipio_codigo)].filter(Boolean).join(", "));
  dato("EPS", p.eps);
  dato("Ocupación", p.ocupacion);
  dato("Acudiente", [p.acudiente_nombre, p.acudiente_parentesco, p.acudiente_telefono].filter(Boolean).join(" · "));
  dato("Alertas médicas", p.alertas_medicas);
  dato("Observaciones", p.observaciones);
  // Notas de la historia en general (no de una entrada en particular).
  for (const n of [...(r.notasPaciente.get(id) ?? [])].sort(porFecha)) if (n.target_table === "clinical_records") s.push({ t: "nota", etiqueta: "Nota aclaratoria", texto: `${texto(n.texto)} (${x.usuario(n.created_by)}, ${momento(n.created_at)})` });

  const versiones = [...(r.anamnesis.get(id) ?? [])].sort((a, b) => numero(b.version) - numero(a.version));
  if (versiones.length) seccion("Anamnesis");
  versiones.forEach((f, i) => {
    const v = f as unknown as VersionAnamnesis;
    sub(`Versión ${v.version}${i === 0 ? " (vigente)" : ""} · ${momento(v.created_at)} · ${x.usuario(v.created_by)}`);
    dato("Motivo de consulta", v.motivo_consulta);
    dato("Enfermedad actual", v.enfermedad_actual);
    const con = (l: readonly { clave: string; etiqueta: string }[], m: Record<string, { si: boolean | null; detalle?: string }> | null, si: boolean) =>
      l.filter((a) => m?.[a.clave]?.si === si).map((a) => `${a.etiqueta.split(" (")[0]}${m?.[a.clave]?.detalle ? `: ${m[a.clave].detalle}` : ""}`).join("; ");
    dato("Antecedentes médicos que sí tiene", con(ANTECEDENTES, v.antecedentes_medicos, true) || "Ninguno referido");
    dato("Respondió no a", con(ANTECEDENTES, v.antecedentes_medicos, false));
    dato("Antecedentes odontológicos", v.antecedentes_odontologicos);
    dato("Medicamentos actuales", v.medicamentos);
    dato("Hábitos", con(HABITOS, v.habitos, true) || "Ninguno referido");
    dato("Signos vitales", SIGNOS.filter((g) => texto(v.signos_vitales?.[g.clave])).map((g) => `${g.etiqueta}: ${v.signos_vitales[g.clave]} ${g.unidad}`).join(" · "));
    dato("Examen estomatológico", ZONAS_EXAMEN.filter((z) => v.examen_estomatologico?.[z.clave]?.estado).map((z) => { const e = v.examen_estomatologico[z.clave]; return `${z.etiqueta}: ${e.estado === "normal" ? "normal" : `anormal. ${texto(e.hallazgo)}`}`; }).join("; "));
    dato("Alertas médicas", v.alertas_medicas);
    notas(v.id);
  });

  const odonto = [...(r.odontograma.get(id) ?? [])].sort(seq) as unknown as EntradaOdonto[];
  if (odonto.length) {
    seccion("Odontograma, en orden de fecha");
    const anuladas = idsAnuladas(odonto);
    for (const e of odonto) {
      const cups = e.cups_codigo ? ` · CUPS ${e.cups_codigo}${x.cups(e.cups_codigo) ? ` ${x.cups(e.cups_codigo)}` : ""}` : "";
      s.push({ t: "texto", etiqueta: `${momento(e.created_at)} · Diente ${e.diente}${e.superficie ? ` ${etiquetaSuperficie(e.diente, e.superficie)}` : ""}`,
        texto: `${e.estado === "anulacion" ? "Anulación de " : ""}${x.condicion(e.condition_code)} · ${TIPO_LABEL[e.tipo]}${cups}${anuladas.has(e.id) ? " · ANULADA" : ""}${e.motivo ? ` · Motivo: ${e.motivo}` : ""}${e.observacion ? ` · ${e.observacion}` : ""} · ${x.usuario(e.created_by)}` });
      notas(e.id);
    }
  }

  const evoluciones = [...(r.evoluciones.get(id) ?? [])].sort(seq);
  if (evoluciones.length) seccion("Evoluciones");
  for (const e of evoluciones) {
    sub(`${momento(e.created_at)} · ${texto(e.profesional_nombre) || x.usuario(e.created_by)}${e.profesional_registro ? ` · Reg. ${texto(e.profesional_registro)}` : ""}`);
    dato("Subjetivo", e.subjetivo); dato("Objetivo", e.objetivo); dato("Análisis", e.analisis); dato("Plan", e.plan_manejo);
    if (texto(e.nota_libre).trim()) s.push({ t: "texto", texto: texto(e.nota_libre) });
    dato("Diagnósticos", [...(r.dx.get(texto(e.id)) ?? [])].sort(orden).map((d) => `${d.cie10_codigo ? `${formatoCie10(texto(d.cie10_codigo))} ` : ""}${texto(d.descripcion)}${d.tipo === "principal" ? " (principal)" : ""}`).join("; "));
    dato("Procedimientos", [...(r.proc.get(texto(e.id)) ?? [])].sort(orden).map((d) => `${d.cups_codigo ? `CUPS ${texto(d.cups_codigo)} · ` : ""}${texto(d.descripcion)}${d.diente ? ` (diente ${texto(d.diente)})` : ""}${numero(d.cantidad) > 1 ? ` x${texto(d.cantidad)}` : ""}${d.observacion ? ` · ${texto(d.observacion)}` : ""}`).join("; "));
    notas(e.id);
  }

  const recetas = [...(r.recetas.get(id) ?? [])].sort((a, b) => numero(a.consecutivo) - numero(b.consecutivo));
  if (recetas.length) seccion("Fórmulas médicas");
  for (const f of recetas) {
    const anulada = r.recetasAnuladas.get(texto(f.id))?.[0];
    sub(`Receta N.º ${texto(f.consecutivo)} · ${momento(f.created_at)} · ${texto(f.profesional_nombre)}${f.profesional_registro ? ` · Reg. ${texto(f.profesional_registro)}` : ""}${anulada ? ` · ANULADA: ${texto(anulada.motivo)}` : ""}`);
    dato("Diagnóstico", f.diagnostico);
    for (const i of [...(r.items.get(texto(f.id)) ?? [])].sort(orden)) s.push({ t: "texto", texto: `${resumenItem(i as unknown as Parameters<typeof resumenItem>[0])}${i.cantidad ? ` · cantidad ${texto(i.cantidad)}` : ""}${i.indicaciones ? ` · ${texto(i.indicaciones)}` : ""}` });
    dato("Indicaciones", f.indicaciones_generales);
    notas(f.id);
  }

  const imagenes = [...(r.imagenes.get(id) ?? [])].sort((a, b) => texto(a.fecha).localeCompare(texto(b.fecha)));
  if (imagenes.length) seccion("Radiografías, fotos y documentos");
  for (const i of imagenes) {
    const anulada = r.imagenesAnuladas.get(texto(i.id))?.[0];
    sub(`${tituloImagen({ tipo: texto(i.tipo), diente: i.diente ? numero(i.diente) : null })} · del ${texto(i.fecha)}${anulada ? ` · ANULADA: ${texto(anulada.motivo)}` : ""}`);
    dato("La subió", `${x.usuario(i.created_by)}, ${momento(i.created_at)}`);
    dato("Descripción", i.descripcion);
    notas(i.id);
  }

  const consentimientos = [...(r.consentimientos.get(id) ?? [])].sort((a, b) => texto(a.firmado_en).localeCompare(texto(b.firmado_en)));
  if (consentimientos.length) seccion("Consentimientos informados");
  for (const c of consentimientos) {
    const anulado = r.consAnulados.get(texto(c.id))?.[0];
    sub(`${texto(c.template_titulo)} · ${momento(c.firmado_en)}${anulado ? ` · ANULADO: ${texto(anulado.motivo)}` : ""}`);
    dato("Firmó", `${texto(c.firmante_nombre)} (${texto(c.firmante_documento)})${c.firmante_parentesco ? `, ${texto(c.firmante_parentesco)}` : ""}`);
    dato("Motivo por el que firmó el menor", c.firmante_motivo_menor);
    dato("Profesional", [c.profesional_nombre, c.profesional_registro && `Reg. ${texto(c.profesional_registro)}`].filter(Boolean).join(" · "));
    dato("Huella del documento", c.documento_hash);
    // Los firmados con PDF van aparte, en la misma carpeta. Los demás solo existen como texto.
    if (!c.pdf_path) dato("Texto que se firmó", c.texto_snapshot);
    notas(c.id);
  }
  return s;
}

const CAMBIOS: Record<string, string> = { "—": "-", "–": "-", "“": '"', "”": '"', "‘": "'", "’": "'", "…": "...", "•": "-", "≥": ">=", "≤": "<=", "≠": "distinto de ", "→": "->", "←": "<-", "\t": " ", "\r": "" };
/** Las letras del PDF son las del español. Lo que no se puede dibujar sale como «?», nunca se borra en silencio (el texto exacto está en los CSV). */
export function dibujable(t: string): string {
  return t.normalize("NFC").replace(/[^\n]/gu, (ch) => {
    if (CAMBIOS[ch] !== undefined) return CAMBIOS[ch];
    const c = ch.codePointAt(0)!;
    return (c >= 32 && c <= 126) || (c >= 160 && c <= 255) ? ch : /\p{M}|\p{Cf}|\p{Cc}/u.test(ch) ? "" : "?";
  });
}

/** Ancho de cada letra a tamaño 1, guardado una vez: medir palabra por palabra con pdf-lib es lo que más demora. */
const anchos = new Map<string, Map<string, number>>();
function medidor(f: PDFFont) {
  const m = anchos.get(f.name) ?? new Map<string, number>();
  anchos.set(f.name, m);
  return (t: string, size: number) => {
    let a = 0;
    for (const c of t) { let w = m.get(c); if (w === undefined) { w = f.widthOfTextAtSize(c, 1000) / 1000; m.set(c, w); } a += w; }
    return a * size;
  };
}

const W = 612, H = 792, M = 54, ANCHO = W - M * 2;
const MARINO = rgb(0.008, 0.22, 0.404), TINTA = rgb(0.1, 0.1, 0.1), SUAVE = rgb(0.36, 0.36, 0.36);

export async function historiaPdf(d: { clinica: string; paciente: string; generado: string; renglones: readonly Renglon[] }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const [helv, negra] = await Promise.all([pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold)]);
  const mide = new Map([[helv, medidor(helv)], [negra, medidor(negra)]]);
  pdf.setTitle(`Historia clínica de ${d.paciente}`); pdf.setLanguage("es-CO"); pdf.setProducer("PascalDent");
  let pagina = pdf.addPage([W, H]), y = M;
  const saltar = (alto: number) => { if (y + alto > H - M) { pagina = pdf.addPage([W, H]); y = M; } };
  /** Escribe palabras de una o dos letras (negrita + normal) partiendo renglones. */
  const parrafo = (trozos: ReadonlyArray<readonly [string, PDFFont]>, size: number, color = TINTA, sangria = 0) => {
    const alto = size * 1.36;
    let x = M + sangria;
    const nueva = () => { y += alto; x = M + sangria; saltar(alto); };
    const pinta = (t: string, f: PDFFont) => { pagina.drawText(t, { x, y: H - y - size, size, font: f, color }); };
    saltar(alto);
    for (const [t, f] of trozos) {
      const ancho = mide.get(f)!;
      dibujable(t).split("\n").forEach((linea, i) => {
        if (i) nueva();
        let acumulado = "";
        const soltar = () => { if (acumulado) { pinta(acumulado, f); x += ancho(acumulado, size); acumulado = ""; } };
        for (let palabra of linea.split(/(?<= )/)) {
          if (x + ancho((acumulado + palabra).trimEnd(), size) > W - M) {
            soltar();
            if (x > M + sangria) nueva();
            // Una palabra más larga que el renglón (una huella, un enlace) se parte.
            while (ancho(palabra.trimEnd(), size) > ANCHO - sangria) {
              let n = palabra.length;
              while (ancho(palabra.slice(0, n), size) > ANCHO - sangria) n--;
              pinta(palabra.slice(0, n), f); palabra = palabra.slice(n); nueva();
            }
          }
          acumulado += palabra;
        }
        soltar();
      });
    }
    y += alto;
  };
  parrafo([[d.clinica, negra]], 11, SUAVE);
  parrafo([["Historia clínica", negra]], 18, MARINO);
  parrafo([[d.paciente, negra]], 13);
  for (const r of d.renglones) {
    if (r.t === "seccion") { y += 12; saltar(60); parrafo([[r.texto, negra]], 13, MARINO); pagina.drawLine({ start: { x: M, y: H - y }, end: { x: W - M, y: H - y }, thickness: 1, color: MARINO }); y += 6; }
    else if (r.t === "sub") { y += 6; saltar(40); parrafo([[r.texto, negra]], 10.5); }
    else { parrafo(r.etiqueta ? [[`${r.etiqueta}: `, negra], [r.texto, helv]] : [[r.texto, helv]], 10, r.t === "nota" ? SUAVE : TINTA, r.t === "nota" ? 14 : 0); y += 1.5; }
  }
  const hojas = pdf.getPages();
  const pie = dibujable(`${d.paciente} · Copia generada por PascalDent el ${d.generado}`);
  hojas.forEach((h, i) => h.drawText(`${pie} · Página ${i + 1} de ${hojas.length}`, { x: M, y: 28, size: 8, font: helv, color: SUAVE }));
  return pdf.save();
}
