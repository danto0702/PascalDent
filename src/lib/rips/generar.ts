/**
 * Arma el JSON del RIPS (Res. 948 de 2026, Documento Técnico 1). El orden de los campos es el de las tablas del documento.
 * Un dato que falta va como null (o 0 en los valores), nunca "" ni omitido. Solo van los arreglos con datos.
 */
import { tipoDocumentoRips, zonaRips } from "./mapeos";
import { fechaHoraColombia, type DocumentoRips, type LineaRips, type PacienteRips } from "./documento";
import { extraCol } from "./referencias";

const txt = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null);

export interface UsuarioJson extends Record<string, unknown> {
  servicios: { consultas?: Record<string, unknown>[]; procedimientos?: Record<string, unknown>[] };
}
export interface RipsJson {
  numDocumentoIdObligado: string | null;
  numFactura: string | null;
  tipoNota: null;
  numNota: null;
  usuarios: UsuarioJson[];
}

/** codSexo: columna «Extra III» de la tabla Sexo (la letra de la ficha NO es la del RIPS). */
export function codSexo(doc: DocumentoRips, p: PacienteRips): string | null {
  return p.sexo ? txt(extraCol(doc.refs.Sexo.valores.get(p.sexo)?.extra, "Extra_III")) : null;
}

/** incapacidad: columna «Extra IV» de LstSiNo. */
export function codIncapacidad(doc: DocumentoRips, p: PacienteRips): string | null {
  return txt(extraCol(doc.refs.LstSiNo.valores.get(p.incapacidad ? "SI" : "NO")?.extra, "Extra_IV"));
}

/** Pacientes que tienen al menos una línea, por nombre; sus líneas por fecha. */
export function agrupar(doc: DocumentoRips): Array<{ paciente: PacienteRips; lineas: LineaRips[] }> {
  return [...doc.pacientes]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || a.id.localeCompare(b.id))
    .map((paciente) => ({
      paciente,
      lineas: doc.lineas.filter((l) => l.patient_id === paciente.id).sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.cups ?? "").localeCompare(b.cups ?? "") || a.id.localeCompare(b.id)),
    }))
    .filter((g) => g.lineas.length > 0);
}

const dx = (v: string | null) => txt(v);
const servicio = (v: string | null): number | null => (v && /^[0-9]+$/.test(v) ? Number(v) : null);

function consulta(doc: DocumentoRips, l: LineaRips, consecutivo: number): Record<string, unknown> {
  return {
    codPrestador: txt(doc.encabezado.codigo_habilitacion),
    fechaInicioAtencion: fechaHoraColombia(l.fecha),
    numAutorizacion: txt(l.autorizacion),
    codConsulta: txt(l.cups),
    modalidadGrupoServicioTecSal: txt(l.modalidad),
    grupoServicios: txt(l.grupo),
    codServicio: servicio(l.servicio),
    finalidadTecnologiaSalud: txt(l.finalidad),
    causaMotivoAtencion: txt(l.causa),
    codDiagnosticoPrincipal: dx(l.dx_principal),
    codDiagnosticoPrincipalCIE11: null,
    nomCodDiagnosticoPrincipalCIE11: null,
    codDiagnosticoRelacionado1: dx(l.dx_rel1),
    codDiagnosticoRelacionado1CIE11: null,
    nomCodDiagnosticoRelacionado1CIE11: null,
    codDiagnosticoRelacionado2: dx(l.dx_rel2),
    codDiagnosticoRelacionado2CIE11: null,
    nomCodDiagnosticoRelacionado2CIE11: null,
    codDiagnosticoRelacionado3: dx(l.dx_rel3),
    codDiagnosticoRelacionado3CIE11: null,
    nomCodDiagnosticoRelacionado3CIE11: null,
    tipoDiagnosticoPrincipal: txt(l.tipo_dx),
    tipoDocumentoIdentificacion: txt(l.prof_tipo_doc),
    numDocumentoIdentificacion: txt(l.prof_num_doc),
    vrServicio: l.vr_servicio,
    conceptoRecaudo: txt(l.concepto_recaudo),
    valorPagoModerador: l.valor_moderador,
    numFEVPagoModerador: txt(l.num_fev_moderador),
    codigoVIDA: null,
    consecutivo,
  };
}

function procedimiento(doc: DocumentoRips, l: LineaRips, consecutivo: number): Record<string, unknown> {
  return {
    codPrestador: txt(doc.encabezado.codigo_habilitacion),
    fechaInicioAtencion: fechaHoraColombia(l.fecha),
    idMIPRES: null,
    numAutorizacion: txt(l.autorizacion),
    codProcedimiento: txt(l.cups),
    viaIngresoServicioSalud: txt(l.via),
    modalidadGrupoServicioTecSal: txt(l.modalidad),
    grupoServicios: txt(l.grupo),
    codServicio: servicio(l.servicio),
    finalidadTecnologiaSalud: txt(l.finalidad),
    tipoDocumentoIdentificacion: txt(l.prof_tipo_doc),
    numDocumentoIdentificacion: txt(l.prof_num_doc),
    codDiagnosticoPrincipal: dx(l.dx_principal),
    codDiagnosticoPrincipalCIE11: null,
    nomCodDiagnosticoPrincipalCIE11: null,
    codDiagnosticoRelacionado: dx(l.dx_rel1),
    codDiagnosticoRelacionadoCIE11: null,
    nomCodDiagnosticoRelacionadoCIE11: null,
    codComplicacion: null,
    codComplicacionCIE11: null,
    nomCodComplicacionCIE11: null,
    vrServicio: l.vr_servicio,
    conceptoRecaudo: txt(l.concepto_recaudo),
    valorPagoModerador: l.valor_moderador,
    numFEVPagoModerador: txt(l.num_fev_moderador),
    codigoVIDA: null,
    consecutivo,
  };
}

/** Los consecutivos empiezan en 1: el de usuarios en todo el archivo y el de cada arreglo dentro de su usuario. */
export function generarRips(doc: DocumentoRips): RipsJson {
  return {
    numDocumentoIdObligado: txt(doc.clinica.nit),
    numFactura: txt(doc.encabezado.num_factura),
    tipoNota: null,
    numNota: null,
    usuarios: agrupar(doc).map(({ paciente: p, lineas }, i) => {
      const consultas = lineas.filter((l) => l.tipo === "consulta").map((l, n) => consulta(doc, l, n + 1));
      const procedimientos = lineas.filter((l) => l.tipo === "procedimiento").map((l, n) => procedimiento(doc, l, n + 1));
      const enColombia = p.pais_residencia === "170";
      return {
        tipoDocumentoIdentificacion: tipoDocumentoRips(p.tipo_documento),
        numDocumentoIdentificacion: txt(p.numero_documento),
        tipoUsuario: txt(p.tipo_usuario),
        fechaNacimiento: txt(p.fecha_nacimiento),
        codSexo: codSexo(doc, p),
        codPaisResidencia: txt(p.pais_residencia),
        codMunicipioResidencia: enColombia ? txt(p.municipio_codigo) : null,
        codZonaTerritorialResidencia: enColombia ? zonaRips(p.zona, doc.clinica) : null,
        incapacidad: codIncapacidad(doc, p),
        consecutivo: i + 1,
        codPaisOrigen: txt(p.pais_origen),
        registroSIRAS: txt(p.registro_siras),
        servicios: { ...(consultas.length ? { consultas } : {}), ...(procedimientos.length ? { procedimientos } : {}) },
      };
    }),
  };
}

export const textoRips = (doc: DocumentoRips): string => JSON.stringify(generarRips(doc), null, 2);

export const nombreArchivoRips = (numFactura: string): string => `RIPS_${numFactura.replace(/[^A-Za-z0-9._-]+/g, "-")}.json`;
