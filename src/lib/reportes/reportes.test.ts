import { describe, expect, it } from "vitest";
import { gestionACsv } from "./csv";
import { errorPeriodo, periodoDe } from "./periodo";

describe("atajos de fechas", () => {
  it("hoy, este mes y mes pasado (cruzando el año y febrero)", () => {
    expect(periodoDe("hoy", "2027-01-15")).toEqual({ desde: "2027-01-15", hasta: "2027-01-15" });
    expect(periodoDe("este_mes", "2027-01-15")).toEqual({ desde: "2027-01-01", hasta: "2027-01-15" });
    expect(periodoDe("mes_pasado", "2027-01-15")).toEqual({ desde: "2026-12-01", hasta: "2026-12-31" });
    expect(periodoDe("mes_pasado", "2027-03-31")).toEqual({ desde: "2027-02-01", hasta: "2027-02-28" });
  });
  it("valida el rango como la base", () => {
    expect(errorPeriodo({ desde: "2026-01-01", hasta: "2027-01-02" })).toBeNull();
    expect(errorPeriodo({ desde: "2026-01-01", hasta: "2027-01-03" })).toMatch(/un año/);
    expect(errorPeriodo({ desde: "2026-02-01", hasta: "2026-01-01" })).toMatch(/anterior/);
    expect(errorPeriodo({ desde: "", hasta: "2026-01-01" })).toMatch(/fechas/);
  });
});

describe("gestionACsv", () => {
  it("neutraliza fórmulas en nombres y usa coma decimal", () => {
    const csv = gestionACsv({ tipo: "servicios", filas: [{ service_id: "s", servicio: "=1+1;x", cups: null, cantidad: 2, valor: 5000 }] });
    expect(csv).toBe("\ufeffServicio;CUPS;Cantidad;Valor\r\n\"'=1+1;x\";;2;5000");
    const citas = gestionACsv({ tipo: "citas", filas: [{ professional_id: "p", profesional: "Ana", total: 3, atendidas: 1, canceladas: 0, no_asistio: 1, base_inasistencia: 2, pct_inasistencia: 33.3 }] });
    expect(citas.split("\r\n")[1]).toBe("Ana;3;1;0;1;2;33,3");
  });
});
