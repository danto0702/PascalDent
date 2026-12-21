import { EstadoMarca } from "@/components/shell/estado-marca";

export const metadata = { title: "Agenda" };

export default function AgendaPage() {
  return (
    <EstadoMarca compacto titulo="Agenda: en construcción" href="/" accion="Ir al inicio">
      Estamos preparando este módulo. Pronto lo verás aquí.
    </EstadoMarca>
  );
}
