import type { Metadata } from "next";
import { Recorrido } from "@/components/ayuda/recorrido";

export const metadata: Metadata = {
  title: "Un día con PascalDent",
  description: "Recorre un día en un consultorio odontológico con PascalDent: agenda, historia clínica, presupuestos, abonos y caja.",
};

export default async function RecorridoPage({ searchParams }: { searchParams: Promise<{ desde?: string | string[] }> }) {
  const { desde } = await searchParams;
  return <Recorrido volver={desde === "inicio" ? "/inicio" : desde === "ayuda" ? "/ayuda" : undefined} />;
}
