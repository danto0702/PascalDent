import { describe, expect, it } from "vitest";
import type { DocumentoRips, LineaRips, PacienteRips } from "./documento";
import { documento, linea, paciente, poner, procedimiento, refsFicticias } from "./fixtures";
import { documentoAcordeConEdad, edad, hayRechazos, validarRips } from "./validar";

const reglas = (d: DocumentoRips, nivel?: "rechazo" | "notificacion") => validarRips(d).filter((h) => !nivel || h.nivel === nivel).map((h) => h.regla);
/** Un paciente con una sola consulta. */
const uno = (l: Partial<LineaRips> = {}, p: Partial<PacienteRips> = {}, e: Partial<DocumentoRips["encabezado"]> = {}) => {
  const base = documento();
  return documento({ pacientes: [paciente(p)], lineas: [linea(l)], encabezado: { ...base.encabezado, total_factura: l.vr_servicio ?? 50000, ...e } });
};

it("el caso completo no tiene hallazgos", () => {
  expect(validarRips(documento())).toEqual([]);
});

describe("generales", () => {
  it("RVG03: sin atenciones", () => {
    expect(reglas(documento({ lineas: [], pacientes: [] }), "rechazo")).toContain("RVG03");
  });
  it("RVG07: usuario sin servicios", () => {
    expect(reglas(documento({ pacientes: [paciente(), paciente({ id: "p2", numero_documento: "999999" })] }))).toContain("RVG07");
  });
  it("RVG04/05/06: tipo, tamaño y contenido", () => {
    expect(reglas(uno({ vr_servicio: 1.5 }))).toContain("RVG04");
    expect(reglas(uno({ dx_principal: "K02" }))).toContain("RVG05");
    expect(reglas(uno({ servicio: "33" }))).toContain("RVG05");
    expect(reglas(uno({ finalidad: "99" }))).toContain("RVG06");
    for (const campo of ["modalidad", "grupo", "servicio", "finalidad", "causa", "tipo_dx", "concepto_recaudo", "dx_principal", "prof_num_doc"] as const) {
      expect(reglas(uno({ [campo]: null }), "rechazo"), campo).toContain("RVG06");
    }
    expect(reglas(uno({ finalidad: "44" }))).toContain("RVG06");
  });
  it("tabla sin cargar: rechazo", () => {
    const d = documento();
    d.refs.CUPSRips.cargada = false;
    expect(hayRechazos(validarRips(d))).toBe(true);
  });
  it("RVG08: la suma debe ser el total solo en pago por evento", () => {
    expect(reglas(uno({}, {}, { total_factura: 1 }))).toContain("RVG08");
    expect(reglas(uno({ vr_servicio: 0 }, {}, { total_factura: 800000, modalidad_pago: "03", cobertura_plan: "03" }))).toEqual([]);
  });
  it("RVG09/RVC036: moderadores iguales a los de la factura", () => {
    expect(reglas(uno({}, {}, { total_moderador: 3000 }))).toContain("RVC036");
  });
  it("RVG12: dos usuarios con el mismo documento (PPT y PT cuentan igual)", () => {
    const d = documento({ pacientes: [paciente(), paciente({ id: "p2" })], lineas: [linea(), procedimiento({ patient_id: "p2" })] });
    expect(reglas(d)).toContain("RVG12");
  });
});

describe("clínica y factura", () => {
  it("RVC001 NIT, RVC004 factura, RVC012 formato del prestador", () => {
    const b = documento();
    expect(reglas(documento({ clinica: { ...b.clinica, nit: "1" } }))).toContain("RVC001");
    expect(reglas(uno({}, {}, { num_factura: "F 1" }))).toContain("RVC004");
    expect(reglas(uno({}, {}, { codigo_habilitacion: "123" }))).toContain("RVC012");
  });
  it("RVC013, RVC014 y RVC079: fechas", () => {
    expect(reglas(uno({ fecha: "2027-01-01T12:00:00Z" }))).toEqual(expect.arrayContaining(["RVC013", "RVC014"]));
    // 31 de diciembre UTC a las 03:00 todavía es 30 en Colombia; 1 de diciembre a las 03:00 UTC es 30 de noviembre.
    expect(reglas(uno({ fecha: "2026-12-01T03:00:00Z" }))).toContain("RVC014");
    expect(reglas(uno({}, { fecha_nacimiento: "2026-12-11" }))).toContain("RVC079");
  });
});

describe("usuarios", () => {
  it("RVC005: tipo de usuario según la cobertura, tomado de la tabla", () => {
    expect(reglas(uno({}, { tipo_usuario: "01" }), "rechazo")).toContain("RVC005");
  });
  it("RVC006: nacimiento futuro", () => {
    expect(reglas(uno({}, { fecha_nacimiento: "2027-01-01" }))).toContain("RVC006");
  });
  it("RVC007: documento según la edad, con tolerancia", () => {
    expect(documentoAcordeConEdad("RC", 7, 0)).toBe(true);
    expect(documentoAcordeConEdad("RC", 8, 0)).toBe(false);
    expect(documentoAcordeConEdad("TI", 18, 0)).toBe(true);
    expect(documentoAcordeConEdad("TI", 19, 0)).toBe(false);
    expect(documentoAcordeConEdad("CC", 17, 0)).toBe(false);
    expect(edad("2000-12-11", "2026-12-10").anos).toBe(25);
    expect(reglas(uno({}, { fecha_nacimiento: "2015-01-01" }), "notificacion")).toContain("RVC007");
  });
  it("faltantes de la ficha son rechazo y apuntan a la ficha", () => {
    for (const campo of ["fecha_nacimiento", "sexo", "pais_residencia", "pais_origen", "municipio_codigo", "zona"] as const) {
      const h = validarRips(uno({}, { [campo]: null })).find((x) => x.nivel === "rechazo");
      expect(h, campo).toMatchObject({ destino: "ficha", pacienteId: "p1" });
    }
  });
  it("fuera de Colombia no se piden municipio ni zona", () => {
    expect(validarRips(uno({}, { pais_residencia: "862", municipio_codigo: null, zona: null }))).toEqual([]);
  });
  it("RVC095: SIRAS para víctima de accidente", () => {
    expect(reglas(uno({}, { tipo_usuario: "10" }, { cobertura_plan: "03" }), "notificacion")).toContain("RVC095");
  });
});

describe("códigos CUPS y diagnósticos", () => {
  it("RVC096: inexistente, inhabilitado o sin código", () => {
    expect(reglas(uno({ cups: "999999" }), "rechazo")).toContain("RVC096");
    expect(reglas(uno({ cups: null }), "rechazo")).toContain("RVC096");
    const d = uno();
    poner(d.refs, "CUPSRips", "111111", "x", {}, false);
    expect(reglas(d, "rechazo")).toContain("RVC096");
  });
  it("RVC015 y RVC020: tipo del código", () => {
    expect(reglas(uno({ cups: "222222" }), "notificacion")).toContain("RVC015");
    expect(reglas(documento({ lineas: [linea(), procedimiento({ cups: "111111" })] }), "notificacion")).toContain("RVC020");
  });
  it("RVC016: sexo del CUPS contra codSexo (no la letra de la ficha)", () => {
    const d = uno();
    poner(d.refs, "CUPSRips", "111111", "x", { "Extra_I:UsoCodigoCUP": "AC", "Extra_VI:Sexo": "M" });
    expect(reglas(d)).toContain("RVC016");
    d.pacientes = [paciente({ sexo: "H" })];
    expect(reglas(d)).not.toContain("RVC016");
  });
  it("RVC018: veces por paciente y día", () => {
    const d = documento({ lineas: [linea(), linea({ id: "l9" })] });
    d.encabezado = { ...d.encabezado, total_factura: 100000 };
    expect(reglas(d, "notificacion")).toEqual(["RVC018"]);
  });
  it("RVC028: sexo y edad del diagnóstico", () => {
    const d = uno();
    d.cie10 = new Map([["K021", { aplica_sexo: 1, edad_min: 0, edad_max: 10, activo: true }]]);
    expect(reglas(d).filter((r) => r === "RVC028")).toHaveLength(2);
  });
  it("RVG06: con el catálogo cargado, un código que no está se rechaza", () => {
    const d = uno();
    d.cie10Cargado = true;
    expect(reglas(d, "rechazo")).toContain("RVG06");
  });
  it("RVC031, 032 y 033", () => {
    expect(reglas(uno({ dx_principal: "Z012" }), "notificacion")).toContain("RVC031");
    expect(reglas(uno({ dx_principal: "Z012" }))).not.toContain("RVC033");
    const con = (dx: string) => reglas(documento({ lineas: [linea(), procedimiento({ dx_principal: dx })] }), "notificacion");
    expect(con("R101")).toContain("RVC032");
    expect(con("Z012")).toContain("RVC033");
    expect(con("S025")).toEqual([]);
    expect(con("T140")).toEqual([]);
  });
  it("RVC086 y RVC087: relacionados repetidos", () => {
    expect(reglas(uno({ dx_rel1: "K021" }), "rechazo")).toContain("RVC086");
    expect(reglas(uno({ dx_rel1: "K041", dx_rel2: "K041" }), "rechazo")).toContain("RVC087");
  });
});

describe("valores y recaudo", () => {
  it("RVC034: evento exige valor; las demás exigen cero", () => {
    expect(reglas(uno({ vr_servicio: 0 }), "rechazo")).toContain("RVC034");
    expect(reglas(uno({}, {}, { modalidad_pago: "03", cobertura_plan: "03" }), "rechazo")).toContain("RVC034");
  });
  it("RVC092: el anticipo nunca va", () => {
    expect(reglas(uno({ concepto_recaudo: "04" }), "rechazo")).toContain("RVC092");
  });
  const eps = { cobertura_plan: "01" };
  it("RVC035, RVC037, RVC060 y RVC061", () => {
    expect(reglas(uno({ concepto_recaudo: "02", valor_moderador: 4000 }, { tipo_usuario: "04" }, { ...eps, total_moderador: 4000 }), "notificacion")).toContain("RVC035");
    expect(reglas(uno({ concepto_recaudo: "03", valor_moderador: 4000 }, { tipo_usuario: "04" }, { ...eps, total_moderador: 4000 }), "notificacion")).toContain("RVC037");
    expect(reglas(uno({ concepto_recaudo: "02" }, { tipo_usuario: "01" }, eps), "rechazo")).toContain("RVC060");
    expect(reglas(uno({ valor_moderador: 10 }, {}, { total_moderador: 10 }), "rechazo")).toContain("RVC061");
  });
  it("RVC084 y RVC085: finalidades de promoción", () => {
    expect(reglas(uno({ finalidad: "14", concepto_recaudo: "01" }, { tipo_usuario: "01" }, eps), "rechazo")).toContain("RVC084");
    expect(reglas(uno({ finalidad: "11" }), "notificacion")).toContain("RVC085");
  });
  it("copago en los grupos 8902 y 8903: aviso", () => {
    const h = validarRips(uno({ cups: "890201", concepto_recaudo: "01", valor_moderador: 1000 }, { tipo_usuario: "01" }, { ...eps, total_moderador: 1000 }));
    expect(h).toEqual([expect.objectContaining({ regla: "1.8", nivel: "notificacion" })]);
  });
});

describe("cruces de coberturaPlan (desde los datos)", () => {
  it("modalidad y concepto no permitidos son rechazo", () => {
    expect(reglas(uno({ vr_servicio: 0 }, {}, { modalidad_pago: "03" }), "rechazo")).toContain("1.8");
    expect(reglas(uno({ concepto_recaudo: "01" }), "rechazo")).toContain("CIN006");
  });
  it("celda vacía = nada permitido, salvo que no tenga ninguna de las tres", () => {
    const refs = refsFicticias();
    poner(refs, "coberturaPlan", "77", "Parcial", { "Extra_I:TipoUsuario": "12" });
    const d = uno({}, {}, { cobertura_plan: "77" });
    d.refs = refs;
    expect(reglas(d, "rechazo")).toEqual(expect.arrayContaining(["1.8", "CIN006"]));
    expect(validarRips(uno({ concepto_recaudo: "01" }, {}, { cobertura_plan: "03" }))).toEqual([]);
  });
  it("vigencia de la cobertura", () => {
    expect(reglas(uno({}, {}, { fecha_factura: "2025-10-01" }), "rechazo")).toContain("RVC005");
  });
});
