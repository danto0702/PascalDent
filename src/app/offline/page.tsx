export const metadata = { title: "Sin conexión" };

export default function Offline() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-2xl font-bold text-marino-900">Sin conexión</h1>
      <p className="text-tinta-suave">Revisa tu internet e inténtalo de nuevo.</p>
      {/* Enlace normal a propósito: funciona aunque la aplicación no haya podido cargar. */}
      <a href="/inicio" className="superficie-marino mt-4 inline-flex min-h-12 items-center rounded-lg bg-marino-900 px-6 text-lg font-semibold text-white">Reintentar</a>
    </main>
  );
}
