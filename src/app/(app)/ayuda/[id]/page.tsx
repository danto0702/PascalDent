import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GuiaView } from "@/components/ayuda/guia-view";
import { miAyuda } from "@/lib/ayuda/acceso.server";
import { GUIAS } from "@/lib/ayuda/guias";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: GUIAS.find((g) => g.id === id)?.titulo ?? "Ayuda" };
}

export default async function GuiaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const guia = (await miAyuda()).guias.find((g) => g.id === id);
  if (!guia) notFound();
  return (
    <main className="mx-auto grid max-w-6xl grid-cols-1 gap-4 p-4 lg:p-8">
      <Link href="/ayuda" className="inline-flex min-h-11 items-center gap-2 justify-self-start font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Ayuda</Link>
      <h1 className="text-2xl font-bold text-marino-900 sm:text-3xl">{guia.titulo}</h1>
      <GuiaView guia={guia} />
    </main>
  );
}
