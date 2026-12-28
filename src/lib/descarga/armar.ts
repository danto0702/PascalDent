import { crearXlsx } from "@/lib/pacientes/importar/archivo";
import { tituloImagen } from "@/lib/historia/imagenes";
import { historiaPdf, renglonesHistoria, repartir, tieneHistoria } from "./historia-pdf";
import { armarHojas, tablaACsv } from "./hojas";
import { agrupar, indexar, momento, texto } from "./indice";
import { Cancelada, conReintentos, enParalelo, leerTablas, type Apertura, type Pagina } from "./leer";
import { nombreArchivo, ZipPorPartes } from "./zip";

/** Un ZIP sin ampliar llega hasta 4 GB: antes de eso se dejan de sumar archivos y se dice cuáles faltaron. */
const MAX_BYTES = 3.6 * 1024 ** 3;

export interface Fuente {
  abrir(): Promise<Apertura>;
  pagina(tabla: string, desde: string): Promise<Pagina>;
  archivo(bucket: string, ruta: string): Promise<Uint8Array>;
}
export interface Avance { paso: "datos" | "historias" | "archivos"; hechos: number; total: number }
export interface Resultado { zip: Blob; nombre: string; pacientes: number; historias: number; pagos: number; archivos: number; faltaron: string[] }

interface Adjunto { bucket: string; ruta: string; paciente: string; nombre: string }

export async function armarDescarga(f: Fuente, senal: AbortSignal, avisar: (a: Avance) => void, ahora = new Date()): Promise<Resultado> {
  const a = await conReintentos(() => f.abrir(), senal);
  const t = await leerTablas(a, (tabla, desde) => f.pagina(tabla, desde), senal, (hechos, total) => avisar({ paso: "datos", hechos, total }));
  const x = indexar(a, t), r = repartir(t), zip = new ZipPorPartes();
  const generado = momento(ahora.toISOString());
  const raiz = nombreArchivo(`PascalDent - ${a.clinica} - ${generado.slice(0, 10)}`, 90);
  const carpetas = new Map<string, string>();
  const usadas = new Set<string>();
  const carpeta = (id: string) => {
    let c = carpetas.get(id);
    if (!c) {
      const p = x.pacientes.get(id);
      const base = p ? `${nombreArchivo(`${texto(p.apellidos)}, ${texto(p.nombres)}`)} - ${nombreArchivo(x.documento(id), 24)}` : "Sin paciente";
      c = base;
      for (let i = 2; usadas.has(c.toLowerCase()); i++) c = `${base} (${i})`;
      usadas.add(c.toLowerCase());
      carpetas.set(id, c);
    }
    return `${raiz}/Pacientes/${c}`;
  };
  // Un respiro entre bloques: la pantalla sigue respondiendo y se puede cancelar.
  const respiro = async () => { await new Promise((k) => setTimeout(k, 0)); if (senal.aborted) throw new Cancelada(); };

  await respiro();
  zip.agregar(`${raiz}/Datos de la clínica.xlsx`, crearXlsx(armarHojas(t, x)), true);
  for (const tabla of Object.keys(a.filas).sort()) {
    await respiro();
    if (t[tabla].length) zip.agregar(`${raiz}/Para otro programa/${tabla}.csv`, tablaACsv(t[tabla], ["json_texto"]));
  }
  for (const d of t.rips_documents ?? []) if (d.json_texto) zip.agregar(`${raiz}/RIPS/${nombreArchivo(`RIPS factura ${texto(d.num_factura)} - ${texto(d.estado)}`)}.json`, texto(d.json_texto));

  const conHistoria = (t.patients ?? []).filter((p) => tieneHistoria(r, texto(p.id)));
  let ultimo = performance.now();
  for (const [i, p] of conHistoria.entries()) {
    const id = texto(p.id);
    zip.agregar(`${carpeta(id)}/Historia clínica.pdf`, await historiaPdf({ clinica: a.clinica, paciente: `${texto(p.nombres)} ${texto(p.apellidos)}`, generado, renglones: renglonesHistoria(p, r, x) }), true);
    if (performance.now() - ultimo > 60 || i === conHistoria.length - 1) { avisar({ paso: "historias", hechos: i + 1, total: conHistoria.length }); await respiro(); ultimo = performance.now(); }
  }

  const adjuntos: Adjunto[] = [];
  const sumar = (bucket: string, ruta: unknown, paciente: unknown, nombre: string) => {
    if (ruta) adjuntos.push({ bucket, ruta: texto(ruta), paciente: texto(paciente), nombre: `${nombreArchivo(nombre, 80)}.${/\.([a-z0-9]{2,5})$/i.exec(texto(ruta))?.[1] ?? "bin"}` });
  };
  for (const c of t.patient_consents ?? []) {
    const n = `${nombreArchivo(texto(c.template_titulo).replace(/^consentimiento informado (para |de )?(?=.)/i, "").split(" (")[0], 50)} - ${momento(c.firmado_en).slice(0, 10)}`;
    if (c.pdf_path) sumar("pascaldent-firmas", c.pdf_path, c.patient_id, `Consentimiento - ${n}`);
    else { sumar("pascaldent-firmas", c.firma_paciente_path, c.patient_id, `Firma del paciente - ${n}`); sumar("pascaldent-firmas", c.firma_profesional_path, c.patient_id, `Firma del profesional - ${n}`); }
  }
  const anuladas = new Set((t.clinical_image_voids ?? []).map((v) => texto(v.image_id)));
  // Varias pueden ser del mismo tipo y día: el número las distingue y evita que una tape a la otra.
  for (const [n, i] of (t.clinical_images ?? []).entries()) sumar("pascaldent-imagenes", i.path, i.patient_id, `${texto(i.fecha)} ${tituloImagen({ tipo: texto(i.tipo), diente: i.diente ? Number(i.diente) : null }).replace(" · ", " ")}${anuladas.has(texto(i.id)) ? " (anulada)" : ""} - ${n + 1}`);
  for (const c of t.treatment_plan_acceptances ?? []) sumar("pascaldent-presupuestos", c.pdf_path, c.patient_id, `Presupuesto ${texto(x.planes.get(texto(c.plan_id))?.numero)} aceptado - ${momento(c.aceptado_en).slice(0, 10)}`);
  const pagos = agrupar(t.payments, "id");
  for (const l of t.payment_lines ?? []) { const p = pagos.get(texto(l.payment_id))?.[0]; sumar("pascaldent-cobros", l.comprobante_path, p?.patient_id, `Comprobante de pago - ${momento(p?.created_at).slice(0, 10)}`); }
  for (const c of t.payment_accounts ?? []) sumar("pascaldent-cobros", c.qr_path, "", `QR - ${texto(c.nombre)}`);
  for (const c of t.clinic_letterhead ?? []) sumar("pascaldent-marca", c.logo_path, "", "Logotipo");

  const faltaron: string[] = [];
  let hechos = 0, archivos = 0;
  await enParalelo(adjuntos, 6, async (d) => {
    const destino = d.paciente ? `${carpeta(d.paciente)}/${d.nombre}` : `${raiz}/Archivos de la clínica/${d.nombre}`;
    try {
      if (zip.bytes > MAX_BYTES) throw new Error("El archivo ya llegó al tamaño máximo");
      zip.agregar(destino, await conReintentos(() => f.archivo(d.bucket, d.ruta), senal, 3), true);
      archivos++;
    } catch (e) {
      if (e instanceof Cancelada || senal.aborted) throw new Cancelada();
      faltaron.push(destino.slice(raiz.length + 1));
    }
    avisar({ paso: "archivos", hechos: ++hechos, total: adjuntos.length });
  });

  zip.agregar(`${raiz}/LÉEME.txt`, `\ufeff${leeme(a.clinica, generado, { pacientes: t.patients?.length ?? 0, historias: conHistoria.length, archivos }, faltaron)}`);
  return { zip: zip.terminar(), nombre: `${raiz}.zip`, pacientes: t.patients?.length ?? 0, historias: conHistoria.length, pagos: t.payments?.length ?? 0, archivos, faltaron };
}

function leeme(clinica: string, generado: string, n: { pacientes: number; historias: number; archivos: number }, faltaron: readonly string[]): string {
  return [
    `INFORMACIÓN DE ${clinica.toUpperCase()}`, `Descargada de PascalDent el ${generado} (hora de Colombia)`, "",
    `${n.pacientes} pacientes, ${n.historias} con historia clínica y ${n.archivos} documentos firmados, comprobantes e imágenes.`, "",
    "QUÉ HAY EN CADA PARTE", "",
    "Datos de la clínica.xlsx", "  Se abre en Excel. Trae pacientes, citas, presupuestos, tratamientos, pagos, devoluciones, cuotas, caja, servicios y equipo.", "",
    "Pacientes", "  Una carpeta por paciente, con su historia clínica en PDF, sus radiografías y fotos, sus consentimientos y presupuestos firmados y sus comprobantes de pago.", "  Solo tienen carpeta los pacientes con algo registrado. Todos están en el Excel.", "",
    "RIPS", "  Los archivos RIPS que ya generaste, si tienes.", "",
    "Para otro programa", "  Las tablas completas, sin arreglar, por si un ingeniero las pasa a otro sistema. No necesitas abrirlas.", "",
    "CUÍDALO", "  Este archivo tiene historias clínicas: son datos sensibles y la ley te pide protegerlos.", "  Guárdalo en un disco o carpeta con contraseña. No lo mandes por WhatsApp ni por correo, y bórralo de los equipos compartidos.",
    ...(faltaron.length ? ["", `NO SE PUDIERON INCLUIR ${faltaron.length} ARCHIVOS`, "  Vuelve a descargar más tarde. Si se repite, escríbenos.", ...faltaron.map((x) => `  - ${x}`)] : []), "",
  ].join("\r\n");
}
