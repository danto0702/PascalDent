import type { Metadata } from "next";
import { Recorrido } from "@/components/ayuda/recorrido";

export const metadata: Metadata = {
  title: "Un día con PascalDent",
  description: "Recorre un día en un consultorio odontológico con PascalDent: agenda, historia clínica, presupuestos, abonos y caja.",
};

export default function RecorridoPage() {
  return <Recorrido />;
}
