import { EstadoMarca } from "@/components/shell/estado-marca";
import { getSessionState } from "@/lib/auth.server";
import type { FeatureCode } from "@/lib/features";
import { requireFeature } from "@/lib/features.server";
import { homePathFor } from "@/lib/modules";

/** Bloquea un módulo si la función está apagada para el usuario: muestra un estado vacío con la marca, no un 404. */
export async function FeatureGate({ code, children }: { code: FeatureCode; children: React.ReactNode }) {
  if ((await requireFeature(code)) === "ok") return <>{children}</>;
  const state = await getSessionState();
  const admin = homePathFor(state?.profile ?? null) === "/admin";
  return (
    <EstadoMarca compacto titulo={admin ? "Este módulo es de las clínicas" : "Este módulo no está disponible"} href={admin ? "/admin" : "/configuracion"} accion={admin ? "Ir a la consola" : "Volver al inicio"}>
      {admin ? "Tu cuenta es de la plataforma y no pertenece a una clínica. Administra clínicas, usuarios y planes desde la consola." : "Tu clínica no tiene activa esta función o tu cuenta no tiene acceso. Pídele a tu administrador que la active."}
    </EstadoMarca>
  );
}
