export const metadata = { title: "Ingresar" };

// Marcador de posición: el inicio de sesión (Supabase Auth + 2FA) se construye en una tarea posterior de F0.
export default function Login() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-2xl font-semibold">Ingresar</h1>
      <p className="text-zinc-600 dark:text-zinc-400">Pantalla de acceso pendiente.</p>
    </main>
  );
}
