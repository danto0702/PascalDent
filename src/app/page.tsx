import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VentaView } from "@/components/venta/venta-view";
import { getSessionState } from "@/lib/auth.server";
import { homePathFor } from "@/lib/modules";

export const dynamic = "force-dynamic";

const titulo = "PascalDent: software para consultorios odontológicos";
const descripcion = "Citas, historia clínica con odontograma, presupuestos, abonos y caja en un solo lugar. Para computador y celular, hecho en Colombia.";
export const metadata: Metadata = {
  title: { absolute: titulo },
  description: descripcion,
  alternates: { canonical: "/" },
  openGraph: { type: "website", locale: "es_CO", url: "/", siteName: "PascalDent", title: titulo, description: descripcion, images: [{ url: "/brand/compartir.jpg", width: 1200, height: 630, alt: "PascalDent en el computador y en el celular" }] },
  twitter: { card: "summary_large_image" },
};

/** Punto de entrada: con sesión → su inicio (o /admin); la aplicación instalada (?app=1) → /login; los demás ven la página de venta. */
export default async function Home({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const state = await getSessionState();
  if (state) redirect(homePathFor(state.profile));
  if ((await searchParams).app) redirect("/login");
  return <VentaView />;
}
