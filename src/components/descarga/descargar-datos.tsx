"use client";

import { Download, FileSpreadsheet, FolderOpen, ShieldAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { authErrorMessage } from "@/lib/auth-errors";
import type { Avance, Resultado } from "@/lib/descarga/armar";
import type { Apertura, Pagina } from "@/lib/descarga/leer";
import { descargarArchivo } from "@/lib/descargar";
import { createBrowserSupabase } from "@/lib/supabase/client";

type Estado = { paso: "inicio" } | { paso: "armando"; avance: Avance | null } | { paso: "listo"; r: Resultado; guardado: boolean };

const PASOS: Record<Avance["paso"], string> = { datos: "Reuniendo la información", historias: "Armando las historias", archivos: "Agregando los documentos firmados" };
/** Cada parte ocupa un tramo de la barra: así nunca retrocede. */
const TRAMO: Record<Avance["paso"], [number, number]> = { datos: [0, 35], historias: [35, 75], archivos: [75, 100] };
const n = (v: number) => v.toLocaleString("es-CO");
const cuantos = (v: number, uno: string, varios: string) => `${n(v)} ${v === 1 ? uno : varios}`;
const peso = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toLocaleString("es-CO", { maximumFractionDigits: 1 })} MB`);

export function DescargarDatos({ email, ultima }: { email: string; ultima: string | null }) {
  const id = useId();
  const [clave, setClave] = useState("");
  const [errorClave, setErrorClave] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [estado, setEstado] = useState<Estado>({ paso: "inicio" });
  const [comprobando, setComprobando] = useState(false);
  const control = useRef<AbortController | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const armando = estado.paso === "armando";

  useEffect(() => () => control.current?.abort(), []);
  useEffect(() => { if (estado.paso !== "inicio") titulo.current?.focus(); }, [estado.paso]);
  useEffect(() => {
    if (!armando) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    // Que el celular no apague la pantalla a mitad de camino. Si no se puede, sigue igual.
    let bloqueo: WakeLockSentinel | undefined, vivo = true;
    navigator.wakeLock?.request("screen").then((b) => { if (vivo) bloqueo = b; else void b.release(); }).catch(() => undefined);
    return () => { vivo = false; window.removeEventListener("beforeunload", f); void bloqueo?.release().catch(() => undefined); };
  }, [armando]);

  async function preparar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setErrorClave(null);
    if (!clave) return setErrorClave("Escribe tu contraseña.");
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setComprobando(true);
    // La sesión puede estar abierta en un equipo que usan varios: se comprueba que quien descarga es el dueño.
    const { error: noEntro } = await supabase.auth.signInWithPassword({ email, password: clave }).catch((x: unknown) => ({ error: x as Error }));
    setComprobando(false);
    if (noEntro) return (noEntro as { code?: string }).code === "invalid_credentials" ? setErrorClave("Esa no es tu contraseña. Escríbela de nuevo.") : setError(authErrorMessage(noEntro, "login"));
    setClave("");
    const c = (control.current = new AbortController());
    setEstado({ paso: "armando", avance: null });
    try {
      const { armarDescarga } = await import("@/lib/descarga/armar");
      let ultimo = 0;
      const r = await armarDescarga({
        abrir: async () => { const { data, error: x } = await supabase.rpc("start_data_download"); if (x) throw x; return data as Apertura; },
        pagina: async (tabla, desde) => { const { data, error: x } = await supabase.rpc("data_download_page", { p_tabla: tabla, p_desde: desde }); if (x) throw x; return data as Pagina; },
        archivo: async (bucket, ruta) => { const { data, error: x } = await supabase.storage.from(bucket).download(ruta); if (x) throw x; return new Uint8Array(await data.arrayBuffer()); },
      }, c.signal, (avance) => {
        if (c.signal.aborted || (performance.now() - ultimo < 100 && avance.hechos < avance.total)) return;
        ultimo = performance.now();
        setEstado({ paso: "armando", avance });
      });
      if (!c.signal.aborted) setEstado({ paso: "listo", r, guardado: false });
    } catch (x) {
      if (c.signal.aborted) return;
      console.error(x);
      setEstado({ paso: "inicio" });
      setError((x as { code?: string }).code === "42501" ? "Tu usuario no puede descargar esta información. Solo el dueño de la clínica." : "No pudimos completar el archivo. No te entregamos una copia incompleta. Revisa tu internet y vuelve a intentar.");
    }
  }

  function cancelar() {
    control.current?.abort();
    setEstado({ paso: "inicio" });
  }

  if (estado.paso === "armando") {
    const a = estado.avance;
    const [desde, hasta] = a ? TRAMO[a.paso] : [0, 0];
    const pct = a ? Math.round(desde + (hasta - desde) * (a.total ? a.hechos / a.total : 1)) : 0;
    return (
      <section className="rounded-lg border border-linea-fuerte bg-superficie p-5 shadow-sm">
        <h2 ref={titulo} tabIndex={-1} className="text-xl font-bold text-marino-900 outline-none">Preparando tu archivo</h2>
        <p className="mt-1 text-base text-tinta-suave">No cierres esta ventana ni cambies de página hasta que termine.</p>
        <div role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mt-5 h-4 overflow-hidden rounded-full border border-linea-fuerte bg-marino-50">
          <div className="h-full bg-marino-800" style={{ width: `${pct}%` }} />
        </div>
        <p className="datos mt-2 text-base text-tinta">{a ? `${PASOS[a.paso]}: ${n(a.hechos)} de ${n(a.total)}` : "Empezando…"}</p>
        <Button variant="secundario" className="mt-5" onClick={cancelar}>Cancelar</Button>
      </section>
    );
  }

  if (estado.paso === "listo") {
    const { r, guardado } = estado;
    return (
      <section className="grid gap-4 rounded-lg border border-linea-fuerte bg-superficie p-5 shadow-sm">
        <div>
          <h2 ref={titulo} tabIndex={-1} className="text-xl font-bold text-marino-900 outline-none">Tu archivo está listo</h2>
          <p className="datos mt-1 text-base text-tinta">{cuantos(r.pacientes, "paciente", "pacientes")}, {cuantos(r.historias, "historia", "historias")}, {cuantos(r.pagos, "pago", "pagos")} y {cuantos(r.archivos, "documento", "documentos")}. Pesa {peso(r.zip.size)}.</p>
        </div>
        {r.faltaron.length ? (
          <Alert tone="aviso" title={r.faltaron.length === 1 ? "Faltó 1 documento" : `Faltaron ${n(r.faltaron.length)} documentos`}>Los datos, las historias y los pagos están completos. La lista de lo que faltó está en «LÉEME.txt», dentro del archivo. Prueba de nuevo más tarde.</Alert>
        ) : null}
        <Button className="w-fit" onClick={() => { descargarArchivo(r.zip, r.nombre, "application/zip"); setEstado({ ...estado, guardado: true }); }}><Download aria-hidden="true" className="size-5" />Guardar en este equipo</Button>
        {guardado ? <Alert tone="exito" title="Búscalo en tus descargas">Es un archivo ZIP: ábrelo para ver las carpetas. Empieza por «LÉEME.txt».</Alert> : null}
      </section>
    );
  }

  return (
    <>
      <section className="rounded-lg border border-linea-fuerte bg-superficie p-5 shadow-sm">
        <h2 className="text-xl font-bold text-marino-900">Qué trae</h2>
        <ul className="mt-3 grid gap-4 text-base text-tinta">
          <li className="flex gap-3"><FileSpreadsheet aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-marino-700" /><span><b>Un Excel</b> con pacientes, citas, presupuestos, tratamientos, pagos, cuotas y caja.</span></li>
          <li className="flex gap-3"><FolderOpen aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-marino-700" /><span><b>Una carpeta por paciente</b> con su historia clínica en PDF, sus documentos firmados y sus comprobantes de pago.</span></li>
        </ul>
        <div className="mt-5 flex gap-3 border-t border-linea pt-4 text-base text-tinta">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-aviso" />
          <p className="max-w-prose"><b>Cuídalo.</b> Trae las historias de tus pacientes. Guárdalo en un lugar con contraseña, no lo mandes por WhatsApp y bórralo de los equipos que usan varias personas.</p>
        </div>
      </section>
      <form onSubmit={preparar} noValidate className="grid gap-4 rounded-lg border border-linea-fuerte bg-superficie p-5 shadow-sm">
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <div className="grid max-w-md gap-1.5">
          <Label htmlFor={id}>Tu contraseña</Label>
          <PasswordInput id={id} value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" aria-invalid={errorClave ? true : undefined} aria-describedby={`${id}-a${errorClave ? ` ${id}-e` : ""}`} />
          <p id={`${id}-a`} className="text-base text-tinta-suave">La pedimos para confirmar que eres tú.</p>
          <FieldError id={`${id}-e`}>{errorClave}</FieldError>
        </div>
        {error ? <Alert tone="peligro">{error}</Alert> : null}
        <Button type="submit" className="w-fit" loading={comprobando} loadingText="Comprobando…">Preparar mi archivo</Button>
        <p className="max-w-prose text-base text-tinta-suave">Hazlo mejor desde un computador. Si tienes muchos pacientes puede tardar varios minutos.{ultima ? <><br /><span className="datos">Última descarga: {ultima}</span></> : null}</p>
      </form>
    </>
  );
}
