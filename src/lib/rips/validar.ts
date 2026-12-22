/**
 * Revisión previa del RIPS con las reglas del Documento Técnico 1 (Res. 948 de 2026), antes de enviarlo al validador del
 * Ministerio. «rechazo» impide generar; «notificacion» avisa. Es una ayuda: quien manda es el validador oficial.
 */
import { tipoDocumentoRips, zonaRips } from "./mapeos";
import { fechaColombia, type DocumentoRips, type LineaRips, type PacienteRips } from "./documento";
import { agrupar, codIncapacidad, codSexo } from "./generar";
import { CODIGO, extraCol, extraLista, fechaExtra, normalizarNombre, sirvePara } from "./referencias";
import type { TablaRips } from "./tablas";

export type Nivel = "rechazo" | "notificacion";
export type Destino = "ficha" | "paciente" | "linea" | "encabezado" | "config" | "admin";

export interface Hallazgo {
  regla: string;
  nivel: Nivel;
  mensaje: string;
  arreglo: string;
  destino: Destino;
  pacienteId?: string;
  lineaId?: string;
}

const pesos = (n: number) => `$${n.toLocaleString("es-CO")}`;
const PROF_DOCS = ["CC", "CE", "CD", "PA", "SC", "PE", "DE", "PT"];

/** Edad cumplida en años y en días entre dos fechas «aaaa-mm-dd». */
export function edad(nacimiento: string, en: string): { anos: number; dias: number } {
  const [a1, m1, d1] = nacimiento.split("-").map(Number);
  const [a2, m2, d2] = en.split("-").map(Number);
  const anos = a2 - a1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
  return { anos, dias: Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000) };
}

/** RVC007: tipo de documento según la edad, con la tolerancia de un año menos un día. */
export function documentoAcordeConEdad(tipo: string, anos: number, dias: number): boolean {
  if (tipo === "CN") return dias <= 119;
  if (tipo === "RC") return anos < 8;
  if (tipo === "TI") return anos >= 7 && anos < 19;
  if (tipo === "CC") return anos >= 18;
  if (tipo === "MS") return anos < 18;
  if (tipo === "AS") return anos >= 18;
  return true; // documentos de extranjeros: cualquier edad
}

export function validarRips(doc: DocumentoRips): Hallazgo[] {
  const out: Hallazgo[] = [];
  const { encabezado: e, clinica, refs } = doc;
  const hoy = fechaColombia(doc.ahora);
  const evento = e.modalidad_pago === CODIGO.modalidadEvento;
  const add = (regla: string, nivel: Nivel, destino: Destino, mensaje: string, arreglo: string, ids: { pacienteId?: string; lineaId?: string } = {}) =>
    out.push({ regla, nivel, destino, mensaje, arreglo, ...ids });

  // ── Tablas del Ministerio ──
  const necesarias: TablaRips[] = ["TipoIdPISIS", "RIPSTipoUsuarioVersion2", "Sexo", "Pais", "Municipio", "ZonaVersion2", "LstSiNo", "ModalidadAtencion",
    "GrupoServicios", "Servicios", "RIPSFinalidadConsultaVersion2", "RIPSCausaExternaVersion2", "RIPSTipoDiagnosticoPrincipalVersion2",
    "ViaIngresoUsuario", "conceptoRecaudo", "modalidadPago", "coberturaPlan", "CUPSRips"];
  for (const t of necesarias) {
    if (!refs[t].cargada) add("RVG06", "rechazo", "admin", `Falta cargar la tabla del Ministerio «${t}».`, "Pídele al administrador de PascalDent que la cargue en Administración.");
  }
  /** true si el código existe y está activo (o si la tabla no está cargada: eso ya se avisó arriba). */
  const enTabla = (t: TablaRips, c: string) => !refs[t].cargada || refs[t].valores.get(c)?.activo === true;

  // ── Factura y clínica ──
  if (!clinica.factura_electronica) add("RVG02", "rechazo", "config", "Los RIPS sin factura electrónica todavía no están disponibles.", "Revisa la casilla «La clínica emite factura electrónica» en Configuración.");
  if (!clinica.nit || !/^[0-9]{4,12}$/.test(clinica.nit)) add("RVC001", "rechazo", "config", "Falta el NIT de la clínica o no tiene de 4 a 12 números.", "Escríbelo en Configuración, RIPS, tal como está en la factura y sin dígito de verificación.");
  if (!e.num_factura.trim() || /\s/.test(e.num_factura)) add("RVC004", "rechazo", "encabezado", "El número de factura está vacío o tiene espacios.", "Cópialo exactamente como está en la factura electrónica.");
  if (e.fecha_factura > hoy) add("RVG06", "rechazo", "encabezado", "La fecha de la factura es posterior a hoy.", "Corrige la fecha de la factura.");
  if (!e.codigo_habilitacion || !/^[0-9]{12}$/.test(e.codigo_habilitacion)) {
    add("RVC012", "rechazo", "config", `La sede «${e.sede_nombre}» no tiene un código de habilitación de 12 números.`, "Escríbelo en Configuración, RIPS.");
  }
  if (!e.cobertura_plan) add("RVG06", "rechazo", "encabezado", "Falta la cobertura o plan de beneficios de la factura.", "Elígela en los datos de la factura.");
  else if (!enTabla("coberturaPlan", e.cobertura_plan)) add("RVG06", "rechazo", "encabezado", "La cobertura elegida ya no está en la tabla del Ministerio.", "Elige otra cobertura.");
  if (!e.modalidad_pago) add("RVG06", "rechazo", "encabezado", "Falta la modalidad de pago.", "Elígela en los datos de la factura.");
  else if (!enTabla("modalidadPago", e.modalidad_pago)) add("RVG06", "rechazo", "encabezado", "La modalidad de pago ya no está en la tabla del Ministerio.", "Elige otra modalidad.");

  // Cruces de la cobertura (numeral 1.8), tomados de la tabla coberturaPlan.
  const cob = e.cobertura_plan ? refs.coberturaPlan.valores.get(e.cobertura_plan) : undefined;
  const cruces = cob ? { usuarios: extraLista(cob.extra, "Extra_I"), modalidades: extraLista(cob.extra, "Extra_II"), conceptos: extraLista(cob.extra, "Extra_III") } : null;
  // Celda vacía = nada permitido, salvo que la cobertura no traiga ninguna de las tres.
  const cruza = !!cruces && (cruces.usuarios.length > 0 || cruces.modalidades.length > 0 || cruces.conceptos.length > 0);
  if (cob) {
    const desde = fechaExtra(extraCol(cob.extra, "Extra_IV"));
    const hasta = fechaExtra(extraCol(cob.extra, "Extra_V"));
    if ((desde && e.fecha_factura < desde) || (hasta && e.fecha_factura > hasta)) {
      add("RVC005", "rechazo", "encabezado", `La cobertura «${cob.nombre}» no está vigente en la fecha de la factura.`, "Elige la cobertura que corresponde o revisa la fecha.");
    }
  }
  if (cruza && e.modalidad_pago && !cruces.modalidades.includes(e.modalidad_pago)) {
    add("1.8", "rechazo", "encabezado", `La cobertura «${cob!.nombre}» no admite esa modalidad de pago.`, "Revisa la cobertura y la modalidad de pago en los datos de la factura.");
  }

  // ── Servicios en general ──
  const grupos = agrupar(doc);
  if (grupos.length === 0) add("RVG03", "rechazo", "encabezado", "El RIPS no tiene ninguna atención.", "Anula este RIPS y crea uno nuevo eligiendo las atenciones.");
  for (const p of doc.pacientes) {
    if (!doc.lineas.some((l) => l.patient_id === p.id)) add("RVG07", "rechazo", "paciente", `${p.nombre} no tiene ninguna atención.`, "Cada usuario necesita al menos un servicio.", { pacienteId: p.id });
  }

  const suma = doc.lineas.reduce((t, l) => t + l.vr_servicio, 0);
  if (evento && suma !== e.total_factura) {
    add("RVG08", "rechazo", "encabezado", `Las atenciones suman ${pesos(suma)} y la factura dice ${pesos(e.total_factura)}.`, "Corrige el valor de las atenciones o el total de la factura.");
  }
  const sumaModerador = doc.lineas.reduce((t, l) => t + l.valor_moderador, 0);
  if (sumaModerador !== e.total_moderador) {
    add("RVC036", "rechazo", "encabezado", `Los pagos moderadores de las atenciones suman ${pesos(sumaModerador)} y la factura dice ${pesos(e.total_moderador)} (también RVG09).`, "Corrige el valor moderador de las atenciones o el de la factura.");
  }

  // ── Usuarios ──
  const vistos = new Map<string, string>();
  for (const { paciente: p, lineas } of grupos) {
    const de = { pacienteId: p.id };
    const falta = (que: string, regla = "RVG06") => add(regla, "rechazo", "ficha", `${p.nombre}: falta ${que}.`, "Complétalo en la ficha del paciente.", de);
    const tipo = tipoDocumentoRips(p.tipo_documento);
    const llave = `${tipo}|${p.numero_documento}`;
    if (vistos.has(llave)) add("RVG12", "rechazo", "ficha", `${p.nombre} y ${vistos.get(llave)} tienen el mismo documento.`, "Corrige el documento o deja una sola ficha.", de);
    vistos.set(llave, p.nombre);
    if (!enTabla("TipoIdPISIS", tipo)) add("RVG06", "rechazo", "ficha", `${p.nombre}: el tipo de documento ${tipo} no está en la tabla del Ministerio.`, "Revisa el tipo de documento en la ficha.", de);
    if (!/^[A-Z0-9]{4,20}$/.test(p.numero_documento)) add("RVG05", "rechazo", "ficha", `${p.nombre}: el número de documento debe tener de 4 a 20 letras o números.`, "Corrígelo en la ficha.", de);

    if (!p.tipo_usuario) add("RVG06", "rechazo", "paciente", `${p.nombre}: falta el tipo de usuario.`, "Elígelo en «Datos del paciente en esta factura» o en la ficha.", de);
    else if (!enTabla("RIPSTipoUsuarioVersion2", p.tipo_usuario)) add("RVG06", "rechazo", "paciente", `${p.nombre}: el tipo de usuario ya no está en la tabla del Ministerio.`, "Elige otro.", de);
    else if (cruza && !cruces.usuarios.includes(p.tipo_usuario)) {
      add("RVC005", "rechazo", "paciente", `${p.nombre}: el tipo de usuario «${refs.RIPSTipoUsuarioVersion2.valores.get(p.tipo_usuario)?.nombre ?? p.tipo_usuario}» no corresponde a la cobertura «${cob!.nombre}».`, "Cambia el tipo de usuario o la cobertura de la factura.", de);
    }

    if (!p.fecha_nacimiento) falta("la fecha de nacimiento");
    else {
      if (p.fecha_nacimiento > hoy) add("RVC006", "rechazo", "ficha", `${p.nombre}: la fecha de nacimiento es posterior a hoy.`, "Corrígela en la ficha.", de);
      const en = fechaColombia(lineas[0].fecha);
      const x = edad(p.fecha_nacimiento, en);
      if (p.fecha_nacimiento <= en && !documentoAcordeConEdad(tipo, x.anos, x.dias)) {
        add("RVC007", "notificacion", "ficha", `${p.nombre}: el documento ${tipo} no corresponde a su edad (${x.anos} años).`, "Revisa el tipo de documento y la fecha de nacimiento.", de);
      }
    }
    if (!p.sexo) falta("el sexo");
    else if (refs.Sexo.cargada && !codSexo(doc, p)) add("RVG06", "rechazo", "ficha", `${p.nombre}: la tabla Sexo no trae el código para ese sexo.`, "Revisa la tabla Sexo en Administración.", de);

    if (!p.pais_residencia) falta("el país de residencia");
    else if (!/^[0-9]{3}$/.test(p.pais_residencia) || !enTabla("Pais", p.pais_residencia)) add("RVG06", "rechazo", "ficha", `${p.nombre}: el país de residencia no está en la tabla del Ministerio.`, "Elígelo de nuevo en la ficha.", de);
    if (!p.pais_origen) falta("el país de origen");
    else if (!/^[0-9]{3}$/.test(p.pais_origen) || !enTabla("Pais", p.pais_origen)) add("RVG06", "rechazo", "ficha", `${p.nombre}: el país de origen no está en la tabla del Ministerio.`, "Elígelo de nuevo en la ficha.", de);
    if (p.pais_residencia === CODIGO.colombia) {
      if (!p.municipio_codigo) falta("el municipio donde vive");
      else if (!enTabla("Municipio", p.municipio_codigo)) add("RVG06", "rechazo", "ficha", `${p.nombre}: el municipio ${p.municipio_codigo} no está en la tabla del Ministerio.`, "Búscalo de nuevo en la ficha.", de);
      if (!p.zona) falta("la zona (urbana o rural)");
      else if (!zonaRips(p.zona, clinica)) add("RVG06", "rechazo", "config", `${p.nombre}: falta decir qué código usa la zona ${p.zona === "U" ? "urbana" : "rural"}.`, "Elígelo en Configuración, RIPS.", de);
    }
    if (refs.LstSiNo.cargada && !codIncapacidad(doc, p)) add("RVG06", "rechazo", "admin", "La tabla LstSiNo no trae el código de incapacidad.", "Carga de nuevo la tabla en Administración.", de);
    const victima = !!p.tipo_usuario && (CODIGO.victimaTransito as readonly string[]).includes(p.tipo_usuario);
    if (victima && !p.registro_siras) add("RVC095", "notificacion", "paciente", `${p.nombre}: falta el registro SIRAS (víctima de accidente de tránsito).`, "Escríbelo en «Datos del paciente en esta factura».", de);
    if (p.registro_siras && p.registro_siras.length > 60) add("RVG05", "rechazo", "paciente", `${p.nombre}: el registro SIRAS admite hasta 60 caracteres.`, "Corrígelo.", de);
  }

  // ── Líneas ──
  const porDia = new Map<string, { linea: LineaRips; paciente: PacienteRips; n: number }>();
  for (const { paciente: p, lineas } of grupos) {
    for (const l of lineas) validarLinea(l, p);
  }

  function validarLinea(l: LineaRips, p: PacienteRips) {
    const ids = { pacienteId: p.id, lineaId: l.id };
    const quien = `${p.nombre}, ${l.descripcion}${l.diente ? ` (diente ${l.diente})` : ""}`;
    const r = (regla: string, mensaje: string, arreglo: string, nivel: Nivel = "rechazo", destino: Destino = "linea") => add(regla, nivel, destino, `${quien}: ${mensaje}`, arreglo, ids);
    const consulta = l.tipo === "consulta";
    const dia = fechaColombia(l.fecha);

    if (new Date(l.fecha).getTime() > doc.ahora.getTime()) r("RVC013", "la fecha de la atención es posterior a hoy.", "Revisa la evolución.");
    if (dia < e.periodo_desde || dia > e.periodo_hasta) r("RVC014", "se hizo fuera del periodo de la factura.", "Corrige el periodo de la factura o quita la atención.");
    if (p.fecha_nacimiento && dia < p.fecha_nacimiento) r("RVC079", "la atención es anterior a la fecha de nacimiento.", "Revisa la fecha de nacimiento en la ficha.", "rechazo", "ficha");

    // CUPS
    const cups = l.cups ? refs.CUPSRips.valores.get(l.cups) : undefined;
    if (!l.cups || (refs.CUPSRips.cargada && !cups?.activo)) {
      r("RVC096", l.cups ? `el código CUPS ${l.cups} no existe o no está habilitado en CUPSRips.` : "no tiene código CUPS.", "Quita la atención; el código se corrige desde la historia clínica.");
    } else if (cups) {
      const uso = extraCol(cups.extra, "Extra_I");
      if (consulta && uso !== "AC") r("RVC015", `el código ${l.cups} no es de consulta.`, "Revisa el código CUPS.", "notificacion");
      if (!consulta && uso !== "AP") r("RVC020", `el código ${l.cups} no es de procedimiento.`, "Revisa el código CUPS.", "notificacion");
      const sexoCups = extraCol(cups.extra, "Extra_VI").toUpperCase();
      const sexo = codSexo(doc, p);
      if ((sexoCups === "M" || sexoCups === "F") && (sexo === "M" || sexo === "F") && sexo !== sexoCups) {
        r("RVC016", `el código ${l.cups} no corresponde al sexo del paciente.`, "Revisa el código y el sexo en la ficha.", "notificacion");
      }
      const llave = `${p.id}|${dia}|${l.cups}`;
      const c = porDia.get(llave) ?? { linea: l, paciente: p, n: 0 };
      c.n += 1;
      porDia.set(llave, c);
    }

    // Códigos de la atención
    const codigo = (valor: string | null, tabla: TablaRips, nombre: string, largo: RegExp, uso?: "consulta" | "procedimiento") => {
      if (!valor) return r("RVG06", `falta ${nombre}.`, "Edita la atención o pon el valor habitual en Configuración, RIPS.");
      if (!largo.test(valor)) return r("RVG05", `${nombre} no tiene el tamaño que pide el Ministerio.`, "Elige otro valor.");
      if (!enTabla(tabla, valor)) return r("RVG06", `${nombre} no está en la tabla del Ministerio.`, "Elige otro valor.");
      const v = refs[tabla].valores.get(valor);
      if (uso && v && !sirvePara(v.extra, uso)) r("RVG06", `«${v.nombre}» no se usa en ${uso === "consulta" ? "consultas" : "procedimientos"} (${nombre}).`, "Elige otro valor.");
    };
    codigo(l.modalidad, "ModalidadAtencion", "la modalidad de atención", /^.{2}$/);
    codigo(l.grupo, "GrupoServicios", "el grupo de servicios", /^.{2}$/);
    codigo(l.servicio, "Servicios", "el servicio", /^[0-9]{3,4}$/);
    codigo(l.finalidad, "RIPSFinalidadConsultaVersion2", "la finalidad", /^.{2}$/, l.tipo);
    if (consulta) {
      codigo(l.causa, "RIPSCausaExternaVersion2", "la causa que motiva la atención", /^.{2}$/, "consulta");
      codigo(l.tipo_dx, "RIPSTipoDiagnosticoPrincipalVersion2", "el tipo de diagnóstico", /^.{2}$/);
    } else {
      codigo(l.via, "ViaIngresoUsuario", "la vía de ingreso", /^.{2}$/, "procedimiento");
    }
    if (l.autorizacion && l.autorizacion.length > 30) r("RVG05", "la autorización admite hasta 30 caracteres.", "Corrígela.");
    if (!l.prof_tipo_doc || !PROF_DOCS.includes(l.prof_tipo_doc) || !l.prof_num_doc || !/^[A-Z0-9]{4,20}$/.test(l.prof_num_doc)) {
      r("RVG06", `falta el documento del profesional${l.profesional_nombre ? ` (${l.profesional_nombre})` : ""}.`, "Escríbelo en la atención o en Configuración, RIPS.");
    }

    // Diagnósticos
    const rel = consulta ? [l.dx_rel1, l.dx_rel2, l.dx_rel3] : [l.dx_rel1];
    if (!l.dx_principal) r("RVG06", "falta el diagnóstico principal.", "Escribe el código CIE-10 en la atención.");
    for (const d of [l.dx_principal, ...rel]) {
      if (!d) continue;
      if (!/^[A-Z][0-9]{2}[0-9A-Z]$/.test(d)) { r("RVG05", `el diagnóstico ${d} debe tener 4 caracteres.`, "Usa el código CIE-10 completo."); continue; }
      const c = doc.cie10.get(d);
      if (doc.cie10Cargado && !c?.activo) { r("RVG06", `el diagnóstico ${d} no está en el catálogo CIE-10.`, "Elige otro código."); continue; }
      if (!c) continue;
      const sexo = codSexo(doc, p);
      // Catálogo del SISPRO: 1 hombre, 2 mujer, 3 ambos.
      if ((c.aplica_sexo === 1 && sexo === "F") || (c.aplica_sexo === 2 && sexo === "M")) r("RVC028", `el diagnóstico ${d} no corresponde al sexo del paciente.`, "Revisa el diagnóstico y el sexo.", "notificacion");
      if (p.fecha_nacimiento) {
        const { anos } = edad(p.fecha_nacimiento, dia);
        if ((c.edad_min !== null && anos < c.edad_min) || (c.edad_max !== null && anos > c.edad_max)) r("RVC028", `el diagnóstico ${d} no corresponde a la edad del paciente.`, "Revisa el diagnóstico.", "notificacion");
      }
    }
    const usados = rel.filter((d): d is string => !!d);
    if (l.dx_principal && usados.includes(l.dx_principal)) r("RVC086", "un diagnóstico relacionado repite el principal.", "Bórralo o cámbialo.");
    if (new Set(usados).size !== usados.length) r("RVC087", "hay diagnósticos relacionados repetidos.", "Deja cada uno una sola vez.");
    const d0 = l.dx_principal;
    if (d0) {
      if (!/^([A-Q]|S|T[0-8]|T9[0-8])/.test(d0)) r("RVC031", `el diagnóstico principal ${d0} debería ser preferiblemente de una enfermedad o lesión (A00-Q99, S00-T98).`, "Revisa si hay un diagnóstico más preciso.", "notificacion");
      if (!consulta && d0.startsWith("R")) r("RVC032", `en un procedimiento el diagnóstico principal no debería ser un síntoma (${d0}).`, "Elige el diagnóstico de la enfermedad.", "notificacion");
      if (!consulta && d0.startsWith("Z")) r("RVC033", `en un procedimiento el diagnóstico principal no debería ser un código Z (${d0}).`, "Elige el diagnóstico de la enfermedad.", "notificacion");
    }

    // Valores
    if (!Number.isInteger(l.vr_servicio) || l.vr_servicio < 0 || String(l.vr_servicio).length > 15) r("RVG04", "el valor no es un número válido.", "Corrígelo.");
    if (evento && l.vr_servicio <= 0) r("RVC034", "falta el valor (en pago por evento debe ser mayor que cero).", "Escribe el valor de la atención.");
    if (!evento && e.modalidad_pago && l.vr_servicio !== 0) r("RVC034", "con esta modalidad de pago el valor debe ser cero.", "Pon el valor en 0.");

    const concepto = l.concepto_recaudo;
    if (!concepto) r("RVG06", "falta el concepto de recaudo.", "Elígelo en la atención (si no aplica, «No aplica»).");
    else if (concepto === CODIGO.anticipo) r("RVC092", "los anticipos solo van en la factura, nunca en el RIPS.", "Cambia el concepto de recaudo.");
    else {
      if (!enTabla("conceptoRecaudo", concepto)) r("RVG06", "el concepto de recaudo no está en la tabla del Ministerio.", "Elige otro.");
      if (cruza && !cruces.conceptos.includes(concepto)) r("CIN006", `la cobertura «${cob!.nombre}» no admite el concepto «${refs.conceptoRecaudo.valores.get(concepto)?.nombre ?? concepto}».`, "Cambia el concepto de recaudo o la cobertura.");
      const moderadora = concepto === CODIGO.cuotaModeradora;
      const voluntario = concepto === CODIGO.pagoCompartidoVoluntario;
      if (moderadora && p.tipo_usuario && !(CODIGO.contributivo as readonly string[]).includes(p.tipo_usuario)) r("RVC035", "la cuota moderadora solo se cobra a afiliados del régimen contributivo.", "Revisa el concepto y el tipo de usuario.", "notificacion");
      if (voluntario && p.tipo_usuario && (CODIGO.subsidiado as readonly string[]).includes(p.tipo_usuario)) r("RVC037", "a un usuario subsidiado no se le reportan pagos de planes voluntarios.", "Cambia el concepto de recaudo.", "notificacion");
      if ((moderadora || voluntario) && l.valor_moderador < 1) r("RVC060", "con ese concepto el valor moderador debe ser mayor que cero.", "Escribe el valor que pagó o cambia el concepto.");
      if (concepto === CODIGO.noAplicaRecaudo && l.valor_moderador !== 0) r("RVC061", "si no aplica pago moderador, el valor debe ser cero.", "Pon el valor en 0 o cambia el concepto.");
      if (concepto === CODIGO.copago && /^890[23]/.test(l.cups ?? "")) r("1.8", "el copago no aplica para consultas de primera vez ni de control (grupos 8902 y 8903).", "Revisa el concepto de recaudo.", "notificacion");
    }
    if (l.valor_moderador < 0 || String(l.valor_moderador).length > 10) r("RVG05", "el valor moderador no es válido.", "Corrígelo.");

    // Finalidades de promoción y mantenimiento (por el nombre que trae la tabla).
    const nombreFin = l.finalidad ? normalizarNombre(refs.RIPSFinalidadConsultaVersion2.valores.get(l.finalidad)?.nombre ?? "") : "";
    if (consulta && nombreFin.startsWith("valoracion integral") && d0 && !d0.startsWith("Z")) r("RVC085", "con esa finalidad el diagnóstico principal debe ser un código Z.", "Cambia la finalidad o el diagnóstico.", "notificacion");
    if (consulta && SIN_PAGO_MODERADOR.some((n) => nombreFin.startsWith(n)) && concepto && concepto !== CODIGO.noAplicaRecaudo) r("RVC084", "con esa finalidad no se cobra pago moderador.", "Pon el concepto «No aplica» o cambia la finalidad.");
  }

  // RVC018: veces por paciente y día.
  for (const { linea, paciente, n } of porDia.values()) {
    const max = Number(extraCol(refs.CUPSRips.valores.get(linea.cups!)?.extra, "Extra_IV"));
    if (max > 0 && n > max) {
      add("RVC018", "notificacion", "linea", `${paciente.nombre}: el código ${linea.cups} va ${n} veces el mismo día y lo usual es máximo ${max}.`, "Revisa si hay atenciones repetidas.", { pacienteId: paciente.id, lineaId: linea.id });
    }
  }

  // Rechazos primero.
  return out.sort((a, b) => Number(a.nivel !== "rechazo") - Number(b.nivel !== "rechazo"));
}

const SIN_PAGO_MODERADOR = ["valoracion integral", "deteccion temprana de enfermedad general", "proteccion especifica", "planificacion familiar",
  "promocion y apoyo a la lactancia", "atencion basica de orientacion familiar", "atencion para el cuidado preconcepcional",
  "atencion para el cuidado prenatal", "interrupcion voluntaria del embarazo", "atencion del parto", "atencion para el seguimiento del recien nacido"];

export const hayRechazos = (h: readonly Hallazgo[]) => h.some((x) => x.nivel === "rechazo");
