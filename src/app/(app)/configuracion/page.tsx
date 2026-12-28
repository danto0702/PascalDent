import { EnlacesLegales } from "@/components/legal/enlaces";
import { BadgeCheck, Building2, CalendarDays, ChevronRight, FileCheck2, FolderDown, Handshake, PenLine, QrCode, ReceiptText } from "lucide-react";
import Link from "next/link";
import { contextoAgenda, esAdminDeClinica } from "@/lib/agenda/data.server";
import { getSessionState } from "@/lib/auth.server";
import { contextoCobros } from "@/lib/cobros/data.server";
import { contextoPresupuestos } from "@/lib/presupuestos/data.server";
import { contextoRips } from "@/lib/rips/data.server";

export const metadata = { title: "Configuración" };

function Tarjeta({ href, icono: Icono, titulo, children }: { href: string; icono: typeof CalendarDays; titulo: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex min-h-20 items-center gap-4 rounded-lg border border-linea-fuerte bg-superficie p-4 no-underline shadow-sm hover:border-marino-400 hover:bg-marino-50">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-marino-900 text-amarillo-400"><Icono aria-hidden="true" className="size-6" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold text-marino-900">{titulo}</span>
        <span className="block text-base text-tinta-suave">{children}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-marino-700" />
    </Link>
  );
}

export default async function ConfiguracionPage() {
  const ctx = await contextoAgenda();
  const [esAdmin, pre, cobros, ctxRips] = await Promise.all([esAdminDeClinica(), contextoPresupuestos(), contextoCobros(), contextoRips()]);
  const esDueno = (await getSessionState())?.profile?.roleCode === "owner";
  const agenda = ctx?.activas.agenda === true;
  const servicios = !!pre?.acceso.puedeCatalogo;
  const convenios = servicios && !!pre?.acceso.convenios;
  const cuentas = !!cobros?.acceso.puedeConfigurarCuentas;
  const rips = !!ctxRips?.admin;
  const firma = !!pre?.acceso.puedeLeer && (esAdmin || !!(await pre.supabase.from("professionals").select("id").eq("profile_id", pre.userId).eq("activo", true).limit(1).maybeSingle()).data);
  const hayOpciones = firma || (agenda && esAdmin) || servicios || convenios || cuentas || rips || esAdmin;
  return (
    <main className="mx-auto grid max-w-3xl gap-5 p-4 lg:p-8">
      <header>
        <h1 className="text-2xl font-bold text-marino-900">Configuración</h1>
        <p className="mt-1 text-base text-tinta-suave">Ajusta cómo trabaja tu clínica. Cada módulo se configura por separado.</p>
      </header>
      {esAdmin ? <Tarjeta href="/configuracion/clinica" icono={Building2} titulo="Datos y logotipo">Tu logotipo, NIT, dirección y contacto. Salen en todo lo que imprimes.</Tarjeta> : null}
      {firma ? <Tarjeta href="/configuracion/firmas" icono={PenLine} titulo="Firma para presupuestos">Guárdala una vez y sale sola en cada presupuesto.</Tarjeta> : null}
      {agenda && esAdmin ? (
        <Tarjeta href="/configuracion/agenda" icono={CalendarDays} titulo="Agenda">Duración de las citas, horarios, motivos, profesionales, sobrecupo y mensaje de WhatsApp.</Tarjeta>
      ) : null}
      {servicios ? <Tarjeta href="/configuracion/servicios" icono={ReceiptText} titulo="Servicios y precios">Lista de servicios con su precio y código CUPS. Importa o exporta en Excel o CSV.</Tarjeta> : null}
      {convenios ? <Tarjeta href="/configuracion/convenios" icono={Handshake} titulo="Convenios">Acuerdos con empresas y entidades: descuento general y precios específicos.</Tarjeta> : null}
      {cuentas ? <Tarjeta href="/configuracion/cuentas" icono={QrCode} titulo="Cuentas y QR">Dónde recibe el dinero tu clínica: QR, cuenta bancaria, llave Bre-B, Nequi o Daviplata.</Tarjeta> : null}
      {rips ? <Tarjeta href="/configuracion/rips" icono={FileCheck2} titulo="RIPS">Datos que pide el Ministerio de Salud y lo que falta por completar.</Tarjeta> : null}
      {esAdmin ? <Tarjeta href="/configuracion/suscripcion" icono={BadgeCheck} titulo="Mi suscripción">Tu plan, cuándo vence y los pagos registrados.</Tarjeta> : null}
      {esDueno ? <Tarjeta href="/configuracion/datos" icono={FolderDown} titulo="Descargar mis datos">Pacientes, historias, pagos y documentos firmados, en un solo archivo.</Tarjeta> : null}
      {!hayOpciones ? (
        <p className="rounded-lg border border-linea bg-superficie p-5 text-base text-tinta-suave">
          {ctx ? "Por ahora no hay opciones de configuración disponibles para tu usuario. Si necesitas cambiar algo, pídeselo al dueño o a un administrador de la clínica." : "Entra con tu usuario para ver la configuración de tu clínica."}
        </p>
      ) : null}
      <EnlacesLegales className="mt-2" />
    </main>
  );
}
