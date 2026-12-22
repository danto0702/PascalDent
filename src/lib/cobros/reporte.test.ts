import { describe, expect, it } from "vitest";
import { celdaCsv, diaCo, filasACsv, totalesPorDia, totalesPorMedio, totalesPorUsuario, totalGeneral } from "./reporte";
import type { FilaRecaudo } from "./tipos";

const medios = [{ code: "efectivo", nombre: "Efectivo" }, { code: "nequi", nombre: "Nequi" }];
const f = (p: Partial<FilaRecaudo>): FilaRecaudo => ({ fecha: "2026-12-22T15:00:00Z", tipo: "ingreso", origen: "pago", medio: "efectivo", monto: 1000, referencia: null, recibo: 1, paciente: "Ana Pérez", usuario_id: "u1", usuario: "Caja 1", motivo: null, ...p });

describe("reporte de recaudo", () => {
  const filas = [
    f({ monto: 40000 }), f({ medio: "nequi", monto: 20000, usuario_id: "u2", usuario: "Caja 2" }),
    f({ tipo: "egreso", origen: "anulacion", monto: 20000, medio: "nequi", usuario_id: "u2", usuario: "Caja 2" }),
    f({ fecha: "2026-12-23T15:00:00Z", monto: 5000 }),
  ];
  it("totales por medio: ingresos, egresos y neto", () => {
    const t = totalesPorMedio(filas, medios);
    expect(t.find((x) => x.clave === "efectivo")).toMatchObject({ ingresos: 45000, egresos: 0, neto: 45000, etiqueta: "Efectivo" });
    expect(t.find((x) => x.clave === "nequi")).toMatchObject({ ingresos: 20000, egresos: 20000, neto: 0 });
  });
  it("totales por usuario y por día", () => {
    expect(totalesPorUsuario(filas).find((x) => x.clave === "u1")?.neto).toBe(45000);
    expect(totalesPorDia(filas).map((x) => x.clave)).toEqual(["2026-12-22", "2026-12-23"]);
  });
  it("el total general = suma de los totales por medio", () => {
    const g = totalGeneral(filas);
    expect(g).toEqual({ ingresos: 65000, egresos: 20000, neto: 45000 });
    expect(totalesPorMedio(filas, medios).reduce((s, x) => s + x.neto, 0)).toBe(g.neto);
  });
  it("el día es el de Colombia (UTC-5)", () => expect(diaCo("2026-12-23T03:30:00Z")).toBe("2026-12-22"));
  it("el CSV lleva BOM, separador «;», egresos en negativo y no cae en inyección de fórmulas", () => {
    const csv = filasACsv([f({ paciente: '=HYPERLINK("x")', motivo: "con; punto y coma" }), f({ tipo: "egreso", origen: "devolucion", monto: 4000 })], medios);
    expect(csv.startsWith("\ufeffFecha;Hora;Tipo")).toBe(true);
    const lineas = csv.split("\r\n");
    expect(lineas[1]).toContain(";1000;");
    expect(lineas[1]).toContain(`"'=HYPERLINK(""x"")"`);
    expect(lineas[1]).toContain('"con; punto y coma"');
    expect(lineas[2]).toContain(";-4000;");
    expect(lineas[2]).toContain("Devolución de saldo");
  });
  it("celdas vacías y números", () => {
    expect(celdaCsv(null)).toBe("");
    expect(celdaCsv(-5)).toBe("-5");
    expect(celdaCsv("+57")).toBe("'+57");
  });
});
