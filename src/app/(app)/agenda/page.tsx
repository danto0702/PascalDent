import { redirect } from "next/navigation";
import { AgendaView } from "@/components/agenda/agenda-view";
import { cargarAgenda, contextoAgenda, esAdminDeClinica } from "@/lib/agenda/data.server";
import { contextoHistoria } from "@/lib/historia/data.server";
import { obtenerPaciente } from "@/lib/pacientes/data.server";

export const metadata = { title: "Agenda" };

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const ctx = await contextoAgenda();
  if (!ctx) redirect("/login");
  // /agenda?paciente=<id> abre «Nueva cita» con ese paciente (enlace desde su ficha).
  const idPaciente = Array.isArray(sp.paciente) ? sp.paciente[0] : sp.paciente;
  const [datos, esAdmin, hist, paciente] = await Promise.all([cargarAgenda(ctx, sp), esAdminDeClinica(), contextoHistoria(), idPaciente ? obtenerPaciente(ctx.supabase, idPaciente) : null]);
  const pacienteInicial = paciente
    ? { id: paciente.id, nombre: `${paciente.nombres} ${paciente.apellidos}`.trim(), documento: `${paciente.tipo_documento} ${paciente.numero_documento}`, telefono: paciente.telefono_movil }
    : null;
  return <AgendaView datos={{ ...datos, esAdmin, pacienteInicial, historia: { lee: hist?.acceso.puedeLeer === true, escribe: hist?.acceso.puedeEscribir === true } }} />;
}
