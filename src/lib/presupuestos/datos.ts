import type { AccesoPresupuestos } from "./estados";
import type { Convenio, PlanCompleto, PrecioConvenio, Servicio, TratamientoOdonto } from "./tipos";

/** Todo lo que necesita la pestaña «Presupuestos» de la ficha del paciente. */
export interface DatosPresupuestos {
  planes: PlanCompleto[];
  /** Servicios activos (los inactivos no se pueden agregar). */
  servicios: Servicio[];
  convenios: Convenio[];
  preciosConvenio: PrecioConvenio[];
  convenioPaciente: { agreement_id: string; numero_afiliado: string | null } | null;
  profesionales: Array<{ id: string; nombre: string }>;
  paciente: { nombre: string; telefono: string | null; documento: string };
  clinica: string;
  acceso: AccesoPresupuestos;
  /** Tratamientos en «plan» del odontograma (vacío para quien no puede leer la historia). */
  tratamientosOdonto: TratamientoOdonto[];
  puedeTraerOdonto: boolean;
}
