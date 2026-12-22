import { describe, expect, it } from "vitest";
import { documento, linea, paciente, procedimiento } from "./fixtures";
import { generarRips, nombreArchivoRips, textoRips } from "./generar";

const USUARIO = ["tipoDocumentoIdentificacion", "numDocumentoIdentificacion", "tipoUsuario", "fechaNacimiento", "codSexo", "codPaisResidencia",
  "codMunicipioResidencia", "codZonaTerritorialResidencia", "incapacidad", "consecutivo", "codPaisOrigen", "registroSIRAS", "servicios"];
const CONSULTA = ["codPrestador", "fechaInicioAtencion", "numAutorizacion", "codConsulta", "modalidadGrupoServicioTecSal", "grupoServicios", "codServicio",
  "finalidadTecnologiaSalud", "causaMotivoAtencion", "codDiagnosticoPrincipal", "codDiagnosticoPrincipalCIE11", "nomCodDiagnosticoPrincipalCIE11",
  "codDiagnosticoRelacionado1", "codDiagnosticoRelacionado1CIE11", "nomCodDiagnosticoRelacionado1CIE11",
  "codDiagnosticoRelacionado2", "codDiagnosticoRelacionado2CIE11", "nomCodDiagnosticoRelacionado2CIE11",
  "codDiagnosticoRelacionado3", "codDiagnosticoRelacionado3CIE11", "nomCodDiagnosticoRelacionado3CIE11", "tipoDiagnosticoPrincipal",
  "tipoDocumentoIdentificacion", "numDocumentoIdentificacion", "vrServicio", "conceptoRecaudo", "valorPagoModerador", "numFEVPagoModerador", "codigoVIDA", "consecutivo"];
const PROCEDIMIENTO = ["codPrestador", "fechaInicioAtencion", "idMIPRES", "numAutorizacion", "codProcedimiento", "viaIngresoServicioSalud",
  "modalidadGrupoServicioTecSal", "grupoServicios", "codServicio", "finalidadTecnologiaSalud", "tipoDocumentoIdentificacion", "numDocumentoIdentificacion",
  "codDiagnosticoPrincipal", "codDiagnosticoPrincipalCIE11", "nomCodDiagnosticoPrincipalCIE11", "codDiagnosticoRelacionado", "codDiagnosticoRelacionadoCIE11",
  "nomCodDiagnosticoRelacionadoCIE11", "codComplicacion", "codComplicacionCIE11", "nomCodComplicacionCIE11", "vrServicio", "conceptoRecaudo",
  "valorPagoModerador", "numFEVPagoModerador", "codigoVIDA", "consecutivo"];

describe("armado del RIPS", () => {
  const j = generarRips(documento());
  const u = j.usuarios[0];

  it("raíz y campos en el orden del documento", () => {
    expect(Object.keys(j)).toEqual(["numDocumentoIdObligado", "numFactura", "tipoNota", "numNota", "usuarios"]);
    expect(j).toMatchObject({ numDocumentoIdObligado: "900123456", numFactura: "FVE100", tipoNota: null, numNota: null });
    expect(Object.keys(u)).toEqual(USUARIO);
    expect(Object.keys(u.servicios.consultas![0])).toEqual(CONSULTA);
    expect(Object.keys(u.servicios.procedimientos![0])).toEqual(PROCEDIMIENTO);
  });
  it("usa los códigos de las tablas: sexo, zona e incapacidad", () => {
    expect(u).toMatchObject({ codSexo: "F", codZonaTerritorialResidencia: "02", incapacidad: "02", codMunicipioResidencia: "05001" });
    const x = generarRips(documento({ pacientes: [paciente({ sexo: "H", zona: "R", incapacidad: true, tipo_documento: "PPT" })] })).usuarios[0];
    expect(x).toMatchObject({ codSexo: "M", codZonaTerritorialResidencia: "01", incapacidad: "01", tipoDocumentoIdentificacion: "PT" });
  });
  it("números donde toca y fecha en hora de Colombia", () => {
    const c = u.servicios.consultas![0];
    expect(c).toMatchObject({ codServicio: 334, vrServicio: 50000, valorPagoModerador: 0, consecutivo: 1, fechaInicioAtencion: "2026-12-10 10:30" });
    expect(c.codConsulta).toBe("111111");
    expect(u.consecutivo).toBe(1);
  });
  it("lo que falta es null, nunca vacío ni omitido", () => {
    const t = textoRips(documento({ lineas: [linea({ autorizacion: "", dx_rel1: " " }), procedimiento({ prof_num_doc: null, servicio: null })] }));
    expect(t).not.toContain('""');
    const x = JSON.parse(t).usuarios[0].servicios;
    expect(x.consultas[0]).toMatchObject({ numAutorizacion: null, codDiagnosticoRelacionado1: null, codigoVIDA: null, codDiagnosticoPrincipalCIE11: null });
    expect(x.procedimientos[0]).toMatchObject({ numDocumentoIdentificacion: null, codServicio: null, idMIPRES: null, codComplicacion: null });
  });
  it("solo van los arreglos con datos, consecutivos desde 1 y usuarios sin líneas fuera", () => {
    const x = generarRips(documento({ pacientes: [paciente({ id: "p2", nombre: "Zoe", numero_documento: "2" }), paciente()], lineas: [procedimiento(), procedimiento({ id: "l3", patient_id: "p2" }), procedimiento({ id: "l4" })] }));
    expect(x.usuarios.map((a) => a.consecutivo)).toEqual([1, 2]);
    expect(Object.keys(x.usuarios[0].servicios)).toEqual(["procedimientos"]);
    expect(x.usuarios[0].servicios.procedimientos!.map((p) => p.consecutivo)).toEqual([1, 2]);
    expect(generarRips(documento({ lineas: [] })).usuarios).toEqual([]);
  });
  it("nombre del archivo con el número de factura", () => {
    expect(nombreArchivoRips("FVE/10 0")).toBe("RIPS_FVE-10-0.json");
  });
});
