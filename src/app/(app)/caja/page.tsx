import { EstadoMarca } from "@/components/shell/estado-marca";

export const metadata = { title: "Caja" };

export default function CajaPage() {
  return (
    <EstadoMarca compacto titulo="Caja: en construcción" href="/" accion="Ir al inicio">
      Estamos preparando este módulo. Pronto lo verás aquí.
    </EstadoMarca>
  );
}
