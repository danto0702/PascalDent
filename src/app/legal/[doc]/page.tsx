import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { DOCUMENTOS, type Tabla } from "@/lib/legal/documentos";
import { LEGAL } from "@/lib/legal/empresa";

type Props = { params: Promise<{ doc: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => DOCUMENTOS.map((d) => ({ doc: d.slug }));

export async function generateMetadata({ params }: Props) {
  const { doc } = await params;
  const d = DOCUMENTOS.find((x) => x.slug === doc);
  return { title: d?.titulo, description: d?.resumen };
}

/** En teléfono cada fila se lee como un bloque con el nombre de la columna; en pantallas anchas es una tabla normal. */
function TablaLegal({ tabla }: { tabla: Tabla }) {
  return (
    <table className="w-full border-collapse text-left text-base">
      <thead className="sr-only sm:not-sr-only"><tr>{tabla.columnas.map((c) => <th key={c} scope="col" className="border-b-2 border-marino-900 py-2 pr-4 font-bold text-marino-900">{c}</th>)}</tr></thead>
      <tbody>
        {tabla.filas.map((f) => (
          <tr key={f[0]} className="block border-b border-linea py-2 sm:table-row sm:py-0">
            {f.map((x, i) => <td key={tabla.columnas[i]} className={`block py-0.5 align-top sm:table-cell sm:py-2.5 sm:pr-4 ${i === 0 ? "font-semibold text-tinta" : "text-tinta"}`}>{x}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function DocumentoPage({ params }: Props) {
  const { doc } = await params;
  const d = DOCUMENTOS.find((x) => x.slug === doc);
  if (!d) notFound();
  return (
    <article>
      <h1 className="text-3xl font-bold text-balance text-marino-900">{d.titulo}</h1>
      <p className="datos mt-2 text-base text-tinta-suave">Versión {LEGAL.version} · {LEGAL.fecha}</p>
      {LEGAL.borrador ? <Alert tone="aviso" title="Borrador pendiente de revisión jurídica" className="mt-4">Este texto puede cambiar antes de su versión definitiva.</Alert> : null}
      {d.secciones.map((s, i) => (
        <section key={s.titulo} className="mt-7 grid gap-3 text-lg leading-relaxed text-tinta">
          <h2 className="text-xl font-bold text-marino-900">{i + 1}. {s.titulo}</h2>
          {s.parrafos?.map((p) => <p key={p}>{p}</p>)}
          {s.lista ? <ul className="grid list-disc gap-1.5 pl-6">{s.lista.map((x) => <li key={x}>{x}</li>)}</ul> : null}
          {s.tabla ? <TablaLegal tabla={s.tabla} /> : null}
          {s.cierre ? <p>{s.cierre}</p> : null}
        </section>
      ))}
    </article>
  );
}
