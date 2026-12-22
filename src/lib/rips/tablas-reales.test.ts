/**
 * Comprueba el armado y la revisión con las tablas oficiales del SISPRO, si están en esta máquina (RIPS_REF_DIR).
 * No se copian al repositorio; sin la carpeta, se omite. Paciente, factura y diagnóstico son ficticios.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { leerXlsx } from "@/lib/pacientes/importar/archivo";
import { documento, linea, paciente, procedimiento } from "./fixtures";
import { generarRips } from "./generar";
import { interpretarTabla } from "./importar";
import { referenciasVacias, sirvePara, type Referencias } from "./referencias";
import { validarRips } from "./validar";

const DIR = process.env.RIPS_REF_DIR ?? "";

function cargar(): Referencias {
  const refs = referenciasVacias();
  for (const archivo of readdirSync(DIR).filter((f) => f.endsWith(".xlsx"))) {
    const numericas = new Set<string>();
    const filas = leerXlsx(new Uint8Array(readFileSync(join(DIR, archivo))), numericas);
    // El nombre de la tabla sale de la columna «Tabla» del archivo.
    const r = interpretarTabla(archivo, { filas, numericas });
    if (!r.ok) throw new Error(`${archivo}: ${r.error}`);
    refs[r.tabla].cargada = true;
    for (const f of r.filas) refs[r.tabla].valores.set(f.codigo, { nombre: f.nombre, activo: f.activo, extra: f.extra });
  }
  return refs;
}

describe.skipIf(!DIR || !existsSync(DIR))("con las tablas oficiales", () => {
  const armar = () => {
    const refs = cargar();
    const de = (t: keyof Referencias, nombre: string) => [...refs[t].valores].find(([, v]) => v.nombre.toLowerCase() === nombre.toLowerCase())![0];
    const comun = { dx_principal: "K021", modalidad: "01", grupo: "01", servicio: "334" };
    const finalidad = [...refs.RIPSFinalidadConsultaVersion2.valores].find(([, v]) => v.nombre.startsWith("DIAGNOSTICO") && sirvePara(v.extra, "consulta"))![0];
    return documento({
      refs,
      pacientes: [paciente({ tipo_usuario: de("RIPSTipoUsuarioVersion2", "Particular") })],
      lineas: [
        linea({ ...comun, cups: "890203", finalidad, causa: "38", tipo_dx: "01", concepto_recaudo: de("conceptoRecaudo", "NO APLICA") }),
        procedimiento({ ...comun, cups: "232101", finalidad: "16", via: "01", concepto_recaudo: de("conceptoRecaudo", "NO APLICA") }),
      ],
    });
  };

  it("un particular completo pasa sin rechazos y arma el archivo", () => {
    const d = armar();
    const d2 = { ...d, encabezado: { ...d.encabezado, cobertura_plan: "15" } };
    const h = validarRips(d2);
    if (process.env.RIPS_MOSTRAR) console.log(JSON.stringify(h), JSON.stringify(generarRips(d2), null, 2));
    expect(h.filter((x) => x.nivel === "rechazo")).toEqual([]);
    expect(generarRips(d2).usuarios[0]).toMatchObject({ codSexo: "F", codZonaTerritorialResidencia: "02", incapacidad: "02" });
  });
  it("cruces reales: particular con copago se rechaza; 997300 (no habilitado) es RVC096", () => {
    const d = armar();
    d.lineas[0].concepto_recaudo = "01";
    d.lineas[1].cups = "997300";
    expect(validarRips(d).map((x) => x.regla)).toEqual(expect.arrayContaining(["CIN006", "RVC096"]));
  });
});
