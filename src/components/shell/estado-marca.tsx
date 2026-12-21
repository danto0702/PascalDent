import Image from "next/image";
import Link from "next/link";

/** Pantalla centrada con la marca: para 404, sin acceso y módulos en construcción. */
export function EstadoMarca({ titulo, children, href, accion, compacto = false }: { titulo: string; children: React.ReactNode; href: string; accion: string; compacto?: boolean }) {
  return (
    <main className={compacto ? "flex flex-1 items-center justify-center px-5 py-16" : "flex min-h-dvh flex-1 items-center justify-center bg-hueso px-5 py-16"}>
      <div className="w-full max-w-md text-center">
        <Image src="/brand/logo-app.png" alt="PascalDent" width={72} height={72} className="mx-auto size-18 rounded-[16px] shadow-md" />
        <h1 className="mt-6 text-3xl font-bold text-marino-900">{titulo}</h1>
        <p className="mt-2 text-lg text-tinta-suave">{children}</p>
        <Link href={href} className="mt-7 inline-flex min-h-12 items-center justify-center rounded-lg border border-amarillo-500 bg-amarillo-400 px-6 text-lg font-semibold text-marino-900 shadow-sm hover:bg-amarillo-300">
          {accion}
        </Link>
      </div>
    </main>
  );
}
