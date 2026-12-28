import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { leerXlsx } from "@/lib/pacientes/importar/archivo";
import { armarDescarga, type Fuente } from "./armar";
import { dibujable } from "./historia-pdf";
import { tablaACsv } from "./hojas";
import { momento } from "./indice";
import { Cancelada, conReintentos, leerTablas, type Apertura, type Fila } from "./leer";
import { nombreArchivo } from "./zip";

const T: Record<string, Fila[]> = {
  patients: [
    { id: "p1", tipo_documento: "CC", numero_documento: "1020304050", nombres: "José Ángel", apellidos: "Pérez/Gómez", estado: "activo", municipio_codigo: "05001", created_at: "2026-01-02T03:00:00Z" },
    { id: "p2", tipo_documento: "CC", numero_documento: "77", nombres: "Sin", apellidos: "Historia", estado: "activo", created_at: "2026-01-02T03:00:00Z" },
  ],
  profiles: [{ user_id: "u1", full_name: "Dra. Ruiz" }],
  anamnesis_versions: [{ id: "a1", patient_id: "p1", version: 1, motivo_consulta: "Dolor ≥ 3 días", antecedentes_medicos: { alergias: { si: true, detalle: "Penicilina" } }, habitos: {}, signos_vitales: {}, examen_estomatologico: {}, created_by: "u1", created_at: "2026-01-02T03:00:00Z" }],
  treatment_plans: [{ id: "t1", patient_id: "p1", numero: 7, version: 1, estado: "aceptado", total: 100000 }, { id: "t2", patient_id: "p1", numero: 8, version: 1, estado: "borrador", total: 9 }],
  treatment_plan_items: [{ id: "i1", plan_id: "t1", patient_id: "p1", descripcion: "Resina", total: 100000, estado: "pendiente", orden: 1 }, { id: "i2", plan_id: "t1", patient_id: "p1", total: 5000, estado: "anulado" }, { id: "i3", plan_id: "t2", patient_id: "p1", total: 9, estado: "pendiente" }],
  payment_allocations: [{ id: "x1", item_id: "i1", monto: 30000, estado: "activa" }, { id: "x2", item_id: "i1", monto: 1000, estado: "revertida" }],
  payments: [{ id: "g1", patient_id: "p1", estado: "vigente", created_at: "2026-01-02T03:00:00Z" }],
  payment_lines: [{ id: "l1", payment_id: "g1", medio: "efectivo", monto: 30000 }, { id: "l2", payment_id: "g1", medio: "qr", monto: 5, comprobante_path: "c/x.jpg" }],
  patient_consents: [{ id: "k1", patient_id: "p1", template_titulo: "Exodoncia", firmado_en: "2026-01-02T03:00:00Z", pdf_path: "c/k1.pdf" }, { id: "k2", patient_id: "p1", template_titulo: "Exodoncia", firmado_en: "2026-01-02T04:00:00Z", pdf_path: "c/k2.pdf" }],
  clinical_images: [{ id: "m1", patient_id: "p1", tipo: "periapical", fecha: "2026-01-01", diente: 36, extension: "jpg", path: "c/p1/m1.jpg", created_by: "u1", created_at: "2026-01-02T03:00:00Z" }, { id: "m2", patient_id: "p1", tipo: "documento", fecha: "2026-01-01", diente: null, extension: "pdf", path: "c/p1/m2.pdf", created_by: "u1", created_at: "2026-01-02T03:00:00Z" }],
  clinical_image_voids: [{ id: "v1", image_id: "m2", patient_id: "p1", motivo: "Era de otro", created_by: "u1", created_at: "2026-01-02T03:00:00Z" }],
  rips_documents: [{ id: "r1", num_factura: "FE-1", estado: "generado", json_texto: '{"a":1}' }],
};
const apertura = (t = T): Apertura => ({ clinica: "Clínica Sonríe", filas: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.length])), condiciones: {}, medios: { efectivo: "Efectivo" }, cups: {}, municipios: { "05001": "Medellín" } });
const fuente = (o: Partial<Fuente> = {}): Fuente => ({ abrir: async () => apertura(), pagina: async (t) => ({ filas: T[t], ultimo: null, mas: false }), archivo: async (_, r) => new TextEncoder().encode(r), ...o });
const senal = () => new AbortController().signal;

describe("descargar los datos", () => {
  it("arma el ZIP con el Excel, una carpeta por paciente, sus archivos, los RIPS y las tablas", async () => {
    const r = await armarDescarga(fuente(), senal(), () => undefined, new Date("2026-01-05T15:00:00Z"));
    const z = unzipSync(new Uint8Array(await r.zip.arrayBuffer()));
    const raiz = "PascalDent - Clínica Sonríe - 2026-01-05", ana = `${raiz}/Pacientes/Pérez Gómez, José Ángel - CC 1020304050`;
    expect(r).toMatchObject({ nombre: `${raiz}.zip`, pacientes: 2, historias: 1, pagos: 1, archivos: 5, faltaron: [] });
    const rutas = Object.keys(z);
    for (const x of [`${ana}/Historia clínica.pdf`, `${ana}/Consentimiento - Exodoncia - 2026-01-01.pdf`, `${ana}/Consentimiento - Exodoncia - 2026-01-01 (2).pdf`, `${ana}/Comprobante de pago - 2026-01-01.jpg`, `${ana}/2026-01-01 Radiografía periapical diente 36 - 1.jpg`, `${ana}/2026-01-01 Examen o documento (anulada) - 2.pdf`, `${raiz}/RIPS/RIPS factura FE-1 - generado.json`, `${raiz}/Para otro programa/patients.csv`, `${raiz}/LÉEME.txt`]) expect(rutas).toContain(x);
    expect(strFromU8(z[`${raiz}/Para otro programa/rips_documents.csv`])).not.toContain("json_texto");
    const hojas = Object.keys(unzipSync(z[`${raiz}/Datos de la clínica.xlsx`])).filter((x) => x.includes("worksheets/"));
    expect(hojas).toHaveLength(10);
    const [cab, , jose] = leerXlsx(z[`${raiz}/Datos de la clínica.xlsx`]);
    expect(jose[cab.indexOf("Municipio")]).toBe("Medellín");
    expect(jose[cab.indexOf("Debe")]).toBe("70000"); // Sin lo anulado, lo revertido ni el borrador.
  });
  it("si un documento no baja, entrega lo demás y dice cuál faltó", async () => {
    vi.useFakeTimers();
    const p = armarDescarga(fuente({ archivo: async (_, r) => { if (r.includes("k1")) throw new Error("red"); return new Uint8Array(3); } }), senal(), () => undefined);
    await vi.runAllTimersAsync(); vi.useRealTimers();
    const r = await p;
    expect(r.archivos).toBe(4);
    expect(r.faltaron).toHaveLength(1);
    const z = unzipSync(new Uint8Array(await r.zip.arrayBuffer()));
    expect(strFromU8(z[Object.keys(z).find((x) => x.endsWith("LÉEME.txt"))!])).toContain("NO SE PUDIERON INCLUIR 1 ARCHIVOS");
  });
  it("si faltan filas no entrega nada", async () => {
    await expect(armarDescarga(fuente({ pagina: async (t) => ({ filas: t === "patients" ? T[t].slice(1) : T[t], ultimo: null, mas: false }) }), senal(), () => undefined)).rejects.toThrow("Faltaron filas de patients");
  });
  it("una clínica vacía también descarga", async () => {
    const vacia = { patients: [], payments: [] };
    const r = await armarDescarga(fuente({ abrir: async () => apertura(vacia) }), senal(), () => undefined);
    expect(r).toMatchObject({ pacientes: 0, historias: 0, archivos: 0 });
  });
  it("cancelar la detiene", async () => {
    const c = new AbortController(); c.abort();
    await expect(armarDescarga(fuente(), c.signal, () => undefined)).rejects.toBeInstanceOf(Cancelada);
  });
  it("recorre las páginas hasta la última", async () => {
    const filas = Array.from({ length: 25 }, (_, i) => ({ id: String(i).padStart(2, "0") }));
    const pedir = async (_: string, desde: string) => { const f = filas.filter((x) => x.id > desde || !desde).slice(0, 10); return { filas: f, ultimo: f.at(-1)?.id ?? null, mas: f.length === 10 }; };
    expect((await leerTablas({ ...apertura({}), filas: { a: 25 } }, pedir, senal(), () => undefined)).a).toHaveLength(25);
  });
  it("repite si se cae la red, pero no si niegan el permiso", async () => {
    let n = 0;
    expect(await conReintentos(async () => { if (++n < 3) throw new Error("red"); return n; }, senal(), 4, 1)).toBe(3);
    n = 0;
    await expect(conReintentos(async () => { n++; throw Object.assign(new Error("no"), { code: "42501" }); }, senal(), 4, 1)).rejects.toThrow("no");
    expect(n).toBe(1);
  });
  it("cuida los nombres de archivo, los signos y las fórmulas", () => {
    expect(nombreArchivo('a/b:c*?"<>|. ')).toBe("a b c");
    expect(nombreArchivo("CON")).toBe("_CON");
    expect(nombreArchivo("../../x")).not.toContain("/");
    expect(dibujable("Profundidad ≥ 4 mm · niño 😀 “sí”")).toBe('Profundidad >= 4 mm · niño ? "sí"');
    expect(dibujable("n\u0303")).toBe("ñ");
    expect(tablaACsv([{ a: "=1+1", b: null, c: { x: 1 } }])).toBe('\ufeffa;b;c\r\n\'=1+1;;"{""x"":1}"');
    expect(momento("2026-01-02T03:00:00Z")).toBe("2026-01-01 22:00");
  });
});
