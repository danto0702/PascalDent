import { describe, expect, it } from "vitest";
import { validarDocumentoProfesional, validarFacturador, validarHabilitacion, validarRipsConvenio, validarRipsPaciente } from "./datos";
import { tipoDocumentoRips, zonaRips } from "./mapeos";

describe("mapeos al RIPS", () => {
  it("PPT y PEP cambian de nombre; el resto no", () => {
    expect([tipoDocumentoRips("PPT"), tipoDocumentoRips("PEP"), tipoDocumentoRips("CC"), tipoDocumentoRips("AS")]).toEqual(["PT", "PE", "CC", "AS"]);
  });
  it("la zona sale de lo que eligió el administrador", () => {
    const elegidas = { zona_urbana: "91", zona_rural: null };
    expect([zonaRips("U", elegidas), zonaRips("R", elegidas), zonaRips(null, elegidas)]).toEqual(["91", null, null]);
  });
});

describe("validaciones de datos maestros", () => {
  it("NIT sin dígito de verificación y códigos como texto", () => {
    expect(validarFacturador({ nit: "900000000-1" }).ok).toBe(false);
    const r = validarFacturador({ nit: "900.000.000", cod_servicio: "007" });
    expect(r.ok && [r.datos.nit, r.datos.cod_servicio, r.datos.via_ingreso, r.datos.factura_electronica]).toEqual(["900000000", "007", null, true]);
  });
  it("habilitación de 12 dígitos y documento completo", () => {
    expect(validarHabilitacion("123").ok).toBe(false);
    expect(validarHabilitacion("000000000001")).toEqual({ ok: true, datos: "000000000001" });
    expect(validarDocumentoProfesional("CC", "").ok).toBe(false);
    expect(validarDocumentoProfesional("TI", "12345").ok).toBe(false);
    expect(validarDocumentoProfesional("", "")).toEqual({ ok: true, datos: { tipo_documento: null, numero_documento: null } });
  });
  it("paciente y convenio: solo se toca lo que llega", () => {
    expect(validarRipsPaciente({ pais_origen: "001" })).toEqual({ ok: true, datos: { pais_origen: "001" } });
    expect(validarRipsPaciente({ pais_origen: "57" }).ok).toBe(false);
    expect(validarRipsConvenio({ tipo_pagador: "inventado" }).ok).toBe(false);
    expect(validarRipsConvenio({ tipo_pagador: "" })).toEqual({ ok: true, datos: { tipo_pagador: null } });
  });
});
