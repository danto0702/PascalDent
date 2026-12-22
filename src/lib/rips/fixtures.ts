/** Datos ficticios para las pruebas de revisión y armado. Los códigos de CUPS, diagnósticos y coberturas son inventados. */
import type { DocumentoRips, LineaRips, PacienteRips } from "./documento";
import { referenciasVacias, type Referencias } from "./referencias";
import type { TablaRips } from "./tablas";

export function poner(refs: Referencias, tabla: TablaRips, codigo: string, nombre = codigo, extra: Record<string, string> = {}, activo = true) {
  refs[tabla].cargada = true;
  refs[tabla].valores.set(codigo, { nombre, activo, extra });
}

export function refsFicticias(): Referencias {
  const r = referenciasVacias();
  for (const t of Object.values(r)) t.cargada = true;
  poner(r, "TipoIdPISIS", "CC"); poner(r, "TipoIdPISIS", "TI"); poner(r, "TipoIdPISIS", "RC"); poner(r, "TipoIdPISIS", "PT");
  for (const c of ["01", "02", "04", "10", "12"]) poner(r, "RIPSTipoUsuarioVersion2", c);
  poner(r, "Sexo", "H", "Hombre", { Extra_III: "M" }); poner(r, "Sexo", "M", "Mujer", { Extra_III: "F" });
  poner(r, "Pais", "170"); poner(r, "Pais", "862");
  poner(r, "Municipio", "05001");
  poner(r, "ZonaVersion2", "01", "Rural"); poner(r, "ZonaVersion2", "02", "Urbano");
  poner(r, "LstSiNo", "SI", "SI", { Extra_IV: "01" }); poner(r, "LstSiNo", "NO", "NO", { Extra_IV: "02" });
  poner(r, "ModalidadAtencion", "01"); poner(r, "GrupoServicios", "01"); poner(r, "Servicios", "334");
  poner(r, "RIPSFinalidadConsultaVersion2", "15", "Diagnóstico ficticio", { "Extra_I:Consultas": "SI", "Extra_II:Procedimientos": "SI" });
  poner(r, "RIPSFinalidadConsultaVersion2", "14", "PROTECCION ESPECIFICA", { "Extra_I:Consultas": "SI", "Extra_II:Procedimientos": "SI" });
  poner(r, "RIPSFinalidadConsultaVersion2", "11", "VALORACION INTEGRAL PARA LA PROMOCION Y MANTENIMIENTO", { "Extra_I:Consultas": "SI" });
  poner(r, "RIPSFinalidadConsultaVersion2", "44", "Solo procedimientos", { "Extra_I:Consultas": "NO", "Extra_II:Procedimientos": "SI" });
  poner(r, "RIPSCausaExternaVersion2", "38", "Causa ficticia", { "Extra_I:Consultas": "SI" });
  poner(r, "RIPSTipoDiagnosticoPrincipalVersion2", "01"); poner(r, "ViaIngresoUsuario", "01", "Demanda", { "Extra_II:Procedimientos": "SI" });
  for (const c of ["01", "02", "03", "04", "05"]) poner(r, "conceptoRecaudo", c, `Concepto ${c}`);
  poner(r, "modalidadPago", "04", "Pago por evento"); poner(r, "modalidadPago", "03", "Capitación");
  poner(r, "coberturaPlan", "15", "Particular", { "Extra_I:TipoUsuario": "12", "Extra_II:ModalidadPago": "01,04", "Extra_III:ConceptoRecaudo": "04,05", Extra_IV: "01/11/2025", Extra_V: "31/12/2050" });
  poner(r, "coberturaPlan", "01", "UPC", { "Extra_I:TipoUsuario": "01,02,04", "Extra_II:ModalidadPago": "03,04", "Extra_III:ConceptoRecaudo": "01,02,03,05" });
  poner(r, "coberturaPlan", "03", "Sin restricciones");
  poner(r, "CUPSRips", "111111", "Consulta ficticia", { "Extra_I:UsoCodigoCUP": "AC", "Extra_IV:NroMaximo": "1", "Extra_VI:Sexo": "Z" });
  poner(r, "CUPSRips", "222222", "Procedimiento ficticio", { "Extra_I:UsoCodigoCUP": "AP", "Extra_IV:NroMaximo": "2", "Extra_VI:Sexo": "Z" });
  poner(r, "CUPSRips", "890201", "Consulta grupo 8902", { "Extra_I:UsoCodigoCUP": "AC" });
  return r;
}

export const paciente = (x: Partial<PacienteRips> = {}): PacienteRips => ({
  id: "p1", nombre: "Ana Prueba", tipo_documento: "CC", numero_documento: "12345678", fecha_nacimiento: "1990-05-10", sexo: "M",
  municipio_codigo: "05001", zona: "U", pais_residencia: "170", pais_origen: "170", tipo_usuario: "12", incapacidad: false, registro_siras: null, ...x,
});

export const linea = (x: Partial<LineaRips> = {}): LineaRips => ({
  id: "l1", patient_id: "p1", tipo: "consulta", cups: "111111", descripcion: "Consulta", diente: null, fecha: "2026-12-10T15:30:00Z",
  profesional_nombre: "Dra. Prueba", prof_tipo_doc: "CC", prof_num_doc: "80100200", dx_principal: "K021", dx_rel1: null, dx_rel2: null, dx_rel3: null,
  tipo_dx: "01", finalidad: "15", causa: "38", modalidad: "01", grupo: "01", servicio: "334", via: null, autorizacion: null,
  vr_servicio: 50000, concepto_recaudo: "05", valor_moderador: 0, num_fev_moderador: null, ...x,
});

export const procedimiento = (x: Partial<LineaRips> = {}): LineaRips =>
  linea({ id: "l2", tipo: "procedimiento", cups: "222222", descripcion: "Procedimiento", diente: 11, tipo_dx: null, causa: null, via: "01", vr_servicio: 70000, ...x });

export function documento(x: Partial<DocumentoRips> = {}): DocumentoRips {
  return {
    ahora: new Date("2026-12-22T17:00:00Z"),
    clinica: { nit: "900123456", factura_electronica: true, zona_urbana: "02", zona_rural: "01" },
    encabezado: {
      num_factura: "FVE100", fecha_factura: "2026-12-15", total_factura: 120000, total_moderador: 0, periodo_desde: "2026-12-01", periodo_hasta: "2026-12-31",
      cobertura_plan: "15", modalidad_pago: "04", sede_nombre: "Principal", codigo_habilitacion: "050010000001",
    },
    pacientes: [paciente()],
    lineas: [linea(), procedimiento()],
    refs: refsFicticias(),
    cie10Cargado: false,
    cie10: new Map(),
    ...x,
  };
}
