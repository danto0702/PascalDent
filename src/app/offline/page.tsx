export const metadata = { title: "Sin conexión" };

export default function Offline() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-2xl font-bold text-marino-900">Sin conexión</h1>
      <p className="text-tinta-suave">Revisa tu internet e inténtalo de nuevo.</p>
    </main>
  );
}
