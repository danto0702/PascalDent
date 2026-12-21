import { EstadoMarca } from "@/components/shell/estado-marca";

export const metadata = { title: "No encontramos la página" };

export default function NotFound() {
  return (
    <EstadoMarca titulo="No encontramos esta página" href="/" accion="Ir al inicio">
      Puede que el enlace esté mal escrito o que la página ya no exista.
    </EstadoMarca>
  );
}
