import { describe, expect, it } from "vitest";
import { ANTECEDENTES, anamnesisVacia, calcularAlertas, completarExamen, completarNo, desdeVersion, sinResponder, validarAnamnesis, ZONAS_EXAMEN, type EntradaAnamnesis, type VersionAnamnesis } from "./anamnesis";

function completa(): EntradaAnamnesis {
  const a = anamnesisVacia();
  a.motivo_consulta = "Dolor en una muela";
  for (const k of Object.keys(a.antecedentes_medicos) as Array<keyof typeof a.antecedentes_medicos>) a.antecedentes_medicos[k] = { si: false };
  for (const k of Object.keys(a.habitos) as Array<keyof typeof a.habitos>) a.habitos[k] = { si: false };
  return a;
}

describe("validación de la anamnesis", () => {
  it("una anamnesis vacía pide el motivo y que se responda cada antecedente y hábito", () => {
    const r = validarAnamnesis(anamnesisVacia());
    expect(r.ok).toBe(false);
    expect(r.errores.motivo_consulta).toBeTruthy();
    for (const a of ANTECEDENTES) expect(r.errores[`antecedentes_medicos.${a.clave}`]).toBe("Responde Sí o No.");
    expect(r.errores["habitos.fuma"]).toBeTruthy();
  });
  it("una anamnesis completa con todo en No es válida y no genera alertas", () => {
    const r = validarAnamnesis(completa());
    expect(r.ok).toBe(true);
    expect(r.datos?.alertas_medicas).toBeNull();
    expect(r.datos?.enfermedad_actual).toBeNull();
  });
  it("la alergia y «otros» en Sí exigen detalle; los demás lo dejan opcional", () => {
    const a = completa();
    a.antecedentes_medicos.alergias = { si: true, detalle: "  " };
    a.antecedentes_medicos.otros = { si: true, detalle: "" };
    a.antecedentes_medicos.diabetes = { si: true, detalle: "" };
    const r = validarAnamnesis(a);
    expect(r.ok).toBe(false);
    expect(r.errores["antecedentes_medicos.alergias"]).toBe("Indica a qué es alérgico.");
    expect(r.errores["antecedentes_medicos.otros"]).toBeTruthy();
    expect(r.errores["antecedentes_medicos.diabetes"]).toBeUndefined();
  });
  it("las alertas salen de los antecedentes marcados", () => {
    const a = completa();
    a.antecedentes_medicos.hipertension = { si: true };
    a.antecedentes_medicos.alergias = { si: true, detalle: "Penicilina" };
    a.antecedentes_medicos.coagulopatias = { si: true, detalle: "Warfarina" };
    a.habitos.bruxismo = { si: true };
    const r = validarAnamnesis(a);
    expect(r.ok).toBe(true);
    expect(r.datos?.alertas_medicas).toBe("Hipertensión; Coagulopatía / anticoagulantes (Warfarina); Alergia: Penicilina");
    expect(calcularAlertas({ otros: { si: true, detalle: "Marcapasos" } })).toBe("Marcapasos");
    expect(calcularAlertas({ hipertension: { si: false } })).toBe("");
  });
  it("el detalle se descarta si la respuesta es No", () => {
    const a = completa();
    a.antecedentes_medicos.diabetes = { si: false, detalle: "tipo 2" };
    expect(validarAnamnesis(a).datos?.antecedentes_medicos.diabetes).toEqual({ si: false });
  });
  it("signos vitales: opcionales, con formato y rango", () => {
    const a = completa();
    a.signos_vitales = { ta: "120 / 80", fc: "72", temperatura: "36,8", peso: "70", talla: "170" };
    const ok = validarAnamnesis(a);
    expect(ok.ok).toBe(true);
    expect(ok.datos?.signos_vitales).toEqual({ ta: "120/80", fc: 72, temperatura: 36.8, peso: 70, talla: 170 });
    a.signos_vitales = { ta: "80/120", fc: "500", temperatura: "abc", talla: "10" };
    const mal = validarAnamnesis(a);
    expect(mal.ok).toBe(false);
    expect(Object.keys(mal.errores).sort()).toEqual(["signos_vitales.fc", "signos_vitales.ta", "signos_vitales.talla", "signos_vitales.temperatura"]);
  });
  it("examen estomatológico: una zona anormal necesita hallazgo; las no examinadas se omiten", () => {
    const a = completa();
    a.examen_estomatologico.lengua = { estado: "anormal", hallazgo: "" };
    a.examen_estomatologico.labios = { estado: "normal", hallazgo: "" };
    expect(validarAnamnesis(a).errores["examen_estomatologico.lengua"]).toBe("Describe el hallazgo.");
    a.examen_estomatologico.lengua = { estado: "anormal", hallazgo: "Úlcera de 5 mm" };
    const r = validarAnamnesis(a);
    expect(r.ok).toBe(true);
    expect(r.datos?.examen_estomatologico).toEqual({ labios: { estado: "normal" }, lengua: { estado: "anormal", hallazgo: "Úlcera de 5 mm" } });
  });
  it("rechaza textos demasiado largos", () => {
    const a = completa();
    a.motivo_consulta = "x".repeat(2001);
    a.enfermedad_actual = "y".repeat(4001);
    expect(Object.keys(validarAnamnesis(a).errores).sort()).toEqual(["enfermedad_actual", "motivo_consulta"]);
  });
});

describe("nueva versión a partir de la vigente", () => {
  it("copia lo que había para editarlo (editar = crear otra versión)", () => {
    const v: VersionAnamnesis = {
      id: "v1", version: 1, motivo_consulta: "Control", enfermedad_actual: null,
      antecedentes_medicos: { alergias: { si: true, detalle: "Penicilina" }, hipertension: { si: false } },
      antecedentes_odontologicos: "Ortodoncia", habitos: { fuma: { si: true, detalle: "5 al día" } }, medicamentos: "Losartán",
      signos_vitales: { ta: "120/80", fc: 70 }, examen_estomatologico: { lengua: { estado: "normal" } },
      alertas_medicas: "Alergia: Penicilina", created_by: null, created_at: "2026-01-01T00:00:00Z",
    };
    const e = desdeVersion(v);
    expect(e.motivo_consulta).toBe("Control");
    expect(e.antecedentes_medicos.alergias).toEqual({ si: true, detalle: "Penicilina" });
    expect(e.antecedentes_medicos.diabetes.si).toBeNull();
    expect(e.habitos.fuma.detalle).toBe("5 al día");
    expect(e.signos_vitales).toEqual({ ta: "120/80", fc: "70" });
    expect(e.examen_estomatologico.lengua.estado).toBe("normal");
    expect(desdeVersion(null).motivo_consulta).toBe("");
  });
});

describe("responder lo que falta", () => {
  it("un paciente sano queda completo con «No a todo»", () => {
    const e = completarNo(completarNo({ ...anamnesisVacia(), motivo_consulta: "Control" }, "antecedentes_medicos"), "habitos");
    expect(sinResponder(e)).toMatchObject({ antecedentes: 0, habitos: 0, examen: ZONAS_EXAMEN.length });
    const r = validarAnamnesis(e);
    expect(r.ok).toBe(true);
    expect(r.datos?.alertas_medicas).toBeNull();
    expect(sinResponder(completarExamen(e)).examen).toBe(0);
  });
  it("no cambia lo ya respondido", () => {
    const e = anamnesisVacia();
    e.antecedentes_medicos.alergias = { si: true, detalle: "Penicilina" };
    e.examen_estomatologico.lengua = { estado: "anormal", hallazgo: "Úlcera" };
    expect(completarNo(e, "antecedentes_medicos").antecedentes_medicos.alergias).toEqual({ si: true, detalle: "Penicilina" });
    expect(completarExamen(e).examen_estomatologico.lengua).toEqual({ estado: "anormal", hallazgo: "Úlcera" });
    expect(e.antecedentes_medicos.asma.si).toBeNull();
  });
});
