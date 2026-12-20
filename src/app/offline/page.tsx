export const metadata = { title: "Sin conexión" };

export default function Offline() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-2xl font-semibold">Sin conexión</h1>
      <p className="text-zinc-600 dark:text-zinc-400">Revisa tu internet e inténtalo de nuevo.</p>
    </main>
  );
}
