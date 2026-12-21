import { FileSpreadsheet, UserPlus } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/link-button";
import { cn } from "@/lib/cn";
import type { CursorPacientes, FiltroEstado, PacienteFila } from "@/lib/pacientes/tipos";
import { Buscador } from "./buscador";
import { ListaPacientes } from "./lista-pacientes";

const FILTROS: Array<{ valor: FiltroEstado; etiqueta: string }> = [
  { valor: "activo", etiqueta: "Activos" },
  { valor: "inactivo", etiqueta: "Inactivos" },
  { valor: "todos", etiqueta: "Todos" },
];

/** Encabezado, buscador, filtros y lista de pacientes. */
export function PaginaLista({ q, estado, items, siguiente, error, base = "/pacientes" }: { q: string; estado: FiltroEstado; items: PacienteFila[]; siguiente: CursorPacientes | null; error?: string; base?: string }) {
  const enlace = (e: FiltroEstado) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (e !== "activo") p.set("estado", e);
    return `${base}${p.size ? `?${p}` : ""}`;
  };
  return (
    <main className="grid gap-5 p-4 lg:p-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold text-marino-900">Pacientes</h1>
        <LinkButton href="/pacientes/importar" variant="secundario"><FileSpreadsheet aria-hidden="true" className="size-5" />Importar desde Excel</LinkButton>
        <LinkButton href="/pacientes/nuevo"><UserPlus aria-hidden="true" className="size-5" />Nuevo paciente</LinkButton>
      </div>

      <Buscador valorInicial={q} estado={estado} />

      <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <Link
            key={f.valor}
            href={enlace(f.valor)}
            aria-current={estado === f.valor ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-lg border px-4 text-base font-semibold",
              estado === f.valor ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50",
            )}
          >
            {f.etiqueta}
          </Link>
        ))}
      </nav>

      {error ? <Alert tone="peligro">{error}</Alert> : <ListaPacientes key={`${q}|${estado}`} q={q} estado={estado} inicial={items} siguienteInicial={siguiente} />}
    </main>
  );
}
