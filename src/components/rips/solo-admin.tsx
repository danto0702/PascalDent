import { EstadoMarca } from "@/components/shell/estado-marca";

export function SoloAdminRips() {
  return <EstadoMarca compacto titulo="Solo para el dueño o un administrador" href="/inicio" accion="Volver al inicio">Los RIPS tienen datos clínicos: los maneja el dueño o un administrador de la clínica.</EstadoMarca>;
}
