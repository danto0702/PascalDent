import { Check, Minus } from "lucide-react";
import { PlanPricesForm } from "@/components/admin/plan-prices-form";
import { formatCop } from "@/lib/admin-schemas";
import { loadCatalog, loadPlans } from "@/lib/admin-data.server";
import { requirePlatformAdmin } from "@/lib/auth.server";
import { groupByModule, moduleLabel } from "@/lib/feature-origin";

export const metadata = { title: "Planes" };

export default async function PlanesPage() {
  const { supabase } = await requirePlatformAdmin();
  const [todos, catalog] = await Promise.all([loadPlans(supabase), loadCatalog(supabase)]);
  const plans = todos.filter((p) => p.en_venta);
  const groups = groupByModule(catalog);
  return (
    <div>
      <h1 className="text-3xl font-bold text-marino-900">Planes</h1>
      <p className="mt-1 max-w-3xl text-tinta-suave">Precio base con 1 profesional incluido y valor por cada profesional adicional, en pesos colombianos (COP). Solo cuentan los profesionales que atienden. Las funciones de cada plan se ven abajo.</p>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {plans.map((p) => (
          <section key={p.id} aria-labelledby={`plan-${p.code}`} className="rounded-lg border border-linea bg-superficie p-5">
            <h2 id={`plan-${p.code}`} className="text-2xl font-bold text-marino-900">{p.name}</h2>
            {p.description ? <p className="mt-1 text-tinta-suave">{p.description}</p> : null}
            <p className="mt-3 text-lg font-semibold" data-datos="">{formatCop(p.base_price_cop)} <span className="text-sm font-normal text-tinta-suave">al mes</span></p>
            <p className="text-sm text-tinta-suave" data-datos="">Profesional adicional: {formatCop(p.extra_professional_price_cop)}</p>
            <div className="mt-4 border-t border-linea pt-4"><PlanPricesForm planId={p.id} base={p.base_price_cop} extra={p.extra_professional_price_cop} /></div>
          </section>
        ))}
      </div>

      <h2 className="mt-10 text-2xl font-bold text-marino-900">Funciones incluidas por plan</h2>
      <div tabIndex={0} className="mt-3 overflow-x-auto rounded-lg border border-linea bg-superficie">
        <table className="w-full min-w-[34rem] text-left text-base">
          <caption className="sr-only">Funciones incluidas en cada plan</caption>
          <thead className="bg-superficie-2 text-sm text-tinta-suave">
            <tr><th scope="col" className="px-4 py-3 font-semibold">Función</th>{plans.map((p) => <th key={p.id} scope="col" className="px-4 py-3 text-center font-semibold">{p.name}</th>)}</tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.module} className="divide-y divide-linea border-t border-linea">
              <tr className="bg-hueso"><th scope="colgroup" colSpan={plans.length + 1} className="px-4 py-2 text-sm font-bold uppercase tracking-wide text-marino-800">{moduleLabel(g.module)}</th></tr>
              {g.items.map((f) => (
                <tr key={f.code}>
                  <th scope="row" className="px-4 py-2.5 font-medium">{f.name}</th>
                  {plans.map((p) => {
                    const on = p.features.includes(f.code);
                    return (
                      <td key={p.id} className="px-4 py-2.5 text-center">
                        {on ? <Check aria-hidden="true" className="mx-auto size-5 text-exito" /> : <Minus aria-hidden="true" className="mx-auto size-5 text-linea-fuerte" />}
                        <span className="sr-only">{on ? "Incluida" : "No incluida"}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}
