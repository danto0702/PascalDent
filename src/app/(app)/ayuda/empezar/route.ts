import { redirect } from "next/navigation";
import { miAyuda } from "@/lib/ayuda/acceso.server";
import { guiaBasica } from "@/lib/ayuda/guias";

/** Lleva al primer tutorial que esta persona necesita para su trabajo. Se calcula al tocar, para no recargar el Inicio. */
export async function GET() {
  const { guias, hechas, acceso } = await miAyuda();
  const g = guiaBasica(guias, hechas, acceso.rol);
  redirect(g ? `/ayuda/${g.id}` : "/ayuda");
}
