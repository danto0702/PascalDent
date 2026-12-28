"use client";

import { ArrowRight, Send, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { abrirFlor, anotarDuda, type DatosFlor } from "@/app/(app)/ayuda/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { SALUDO } from "@/lib/ayuda/bienvenida";
import type { Respuesta } from "@/lib/ayuda/buscar";
import { sugeridas, type Pregunta } from "@/lib/ayuda/preguntas";
import { EVENTO_PREGUNTAR } from "@/lib/ayuda/senalar";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";
import { Flor, PrecargarPoses, type Pose } from "./flor";
import { EscribirPersona, RespuestaAyuda } from "./respuesta";
import { Senalador } from "./senalador";

/** El buscador pesa: se baja al abrir a Pascalia, no en cada pantalla. */
const cerebro = () => import("@/lib/ayuda/buscar");
type Mensaje = { n: number; yo: string; r: Respuesta; anotada?: boolean; util?: "si" | "no" };
const opcion = "flex min-h-11 w-full items-center gap-2 rounded-lg border border-marino-300 bg-superficie px-3.5 py-2 text-left text-base font-semibold text-marino-900 hover:bg-amarillo-50";

/** Pascalia, la asistente de PascalDent: siempre a la mano. Responde con textos revisados; nada de lo escrito sale a otro servicio. */
export function Asistente() {
  const pathname = usePathname();
  // En la agenda se para sobre la columna de las horas: así no tapa ninguna cita.
  const enAgenda = pathname === "/agenda";
  const [abierta, setAbierta] = useState(false);
  const [saludo, setSaludo] = useState(false);
  const [datos, setDatos] = useState<DatosFlor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  // La charla vive en memoria: se borra al cerrar sesión, porque el equipo puede ser compartido.
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const boton = useRef<HTMLButtonElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => { try { if (!localStorage.getItem(SALUDO) && !document.querySelector("dialog[open]")) setSaludo(true); } catch { /* sin almacenamiento no se saluda */ } }, 1500);
    return () => clearTimeout(t);
  }, []);
  const saludada = useCallback(() => { setSaludo(false); try { localStorage.setItem(SALUDO, "1"); } catch { /* igual se cierra */ } }, []);

  const cargar = useCallback(async () => {
    setError(null);
    const r = await conRespuesta(abrirFlor(), 15_000, SIN_CARGA);
    if (r.ok) setDatos(r.datos);
    else setError(r.error);
  }, []);
  const abrir = useCallback(() => { setAbierta(true); saludada(); void cargar(); cerebro().catch(() => undefined); }, [cargar, saludada]);
  const cerrar = useCallback((devolver = true) => { setAbierta(false); if (devolver) setTimeout(() => boton.current?.focus(), 0); }, []);

  const preguntar = useCallback(async (t: string, directa?: Pregunta) => {
    const yo = t.trim();
    if (!yo) return;
    let r: Respuesta;
    try { r = directa ? { tipo: "respuesta", q: directa, otras: [] } : (await cerebro()).responder(yo); }
    catch { setError("No pudimos buscar la respuesta. Revisa tu internet y vuelve a preguntar."); return; }
    setError(null);
    setMensajes((m) => [...m, { n: m.length, yo, r }]);
    setTexto("");
    if (r.tipo === "nada") {
      anotarDuda({ texto: yo, pantalla: window.location.pathname, motivo: "sin_respuesta" })
        .then((x) => { if (x.ok) setMensajes((m) => m.map((y) => (y.yo === yo && y.r.tipo === "nada" ? { ...y, anotada: true } : y))); })
        .catch(() => undefined);
    }
  }, []);
  const calificar = (m: Mensaje, util: "si" | "no") => {
    setMensajes((l) => l.map((x) => (x.n === m.n ? { ...x, util } : x)));
    // El botón para escribirle a una persona aparece debajo: se baja lo justo para verlo.
    if (util === "no") setTimeout(() => { lista.current?.scrollBy({ top: 170 }); }, 60);
    if (util === "no" && m.r.tipo === "respuesta") anotarDuda({ texto: m.yo, pantalla: pathname, motivo: "no_sirvio", respuesta: m.r.q.id }).catch(() => undefined);
  };

  useEffect(() => {
    const f = (e: Event) => { abrir(); void preguntar((e as CustomEvent<string>).detail); };
    window.addEventListener(EVENTO_PREGUNTAR, f);
    return () => window.removeEventListener(EVENTO_PREGUNTAR, f);
  }, [abrir, preguntar]);

  useEffect(() => {
    if (!abierta) return;
    // En el celular no se abre el teclado de una vez: taparía las sugerencias.
    (window.matchMedia("(min-width: 1024px)").matches ? campo.current : titulo.current)?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierta, cerrar]);
  const guias = datos?.guias ?? [];
  const anotada = mensajes.at(-1)?.anotada;
  // Se lee desde la pregunta, no desde el final de la respuesta.
  useEffect(() => { 
    const caja = lista.current;
    const ultimo = caja?.querySelector<HTMLElement>("[data-ultimo]");
    // Solo se mueve la charla: scrollIntoView también correría la ventana y escondería el encabezado.
    if (caja && ultimo) caja.scrollTop += ultimo.getBoundingClientRect().top - caja.getBoundingClientRect().top - 12;
  }, [mensajes.length, anotada]);


  const ultimo = mensajes.at(-1);
  // La cara acompaña lo que pasa: piensa mientras carga o mientras la persona escribe; no inventa esperas.
  const pose: Pose = (!datos && !error) || texto.trim() ? "piensa" : error || ultimo?.r.tipo === "nada" ? "nose" : ultimo?.util === "si" ? "celebra" : !ultimo || ultimo.r.tipo === "charla" ? "saluda" : "normal";
  const siguiente = guias.find((g) => !g.hecha);
  const ideas = datos ? sugeridas(pathname, datos.acceso) : [];

  return (
    <>
      <Senalador />
      <div data-flor="" className="print:hidden">
        {!abierta ? (
          <div className={cn("flor-boton fixed bottom-20 z-30 lg:bottom-6", enAgenda ? "left-4 lg:left-6" : "right-3 lg:right-6")}>
            {saludo && !enAgenda ? (
              <div role="status" className="absolute right-0 bottom-full mb-2 flex w-64 items-start rounded-lg border border-linea-fuerte bg-superficie py-2 pl-3.5 shadow-lg">
                <p className="py-1.5 text-base text-tinta"><strong className="text-marino-900">Hola, soy Pascalia.</strong> Pregúntame cómo se hace algo.</p>
                <button type="button" onClick={saludada} aria-label="Cerrar el saludo" className="-mt-1 flex size-11 shrink-0 items-center justify-center rounded-lg text-tinta-suave hover:bg-marino-50"><X aria-hidden="true" className="size-5" /></button>
              </div>
            ) : null}
            <button ref={boton} type="button" onClick={abrir} aria-label="Preguntar a Pascalia cómo se hace algo" title="Pregúntale a Pascalia" className="superficie-marino flex size-15 shrink-0 items-center justify-center rounded-full border-2 border-white bg-marino-900 shadow-lg hover:bg-marino-700 lg:size-16">
              <Flor pose={saludo && !enAgenda ? "saluda" : "normal"} className="size-13 lg:size-14" />
            </button>
          </div>
        ) : (
          <>
            <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => cerrar()} className="fixed inset-0 z-[54] bg-marino-950/40 lg:hidden" />
            <section role="dialog" aria-label="Pascalia, asistente de PascalDent" className="fixed inset-x-0 bottom-0 z-[55] flex h-[86dvh] flex-col overflow-hidden rounded-t-[10px] border border-linea-fuerte bg-hueso shadow-lg lg:inset-x-auto lg:right-6 lg:bottom-6 lg:h-[min(42rem,calc(100dvh-7rem))] lg:w-[26rem] lg:rounded-lg">
              <header className="superficie-marino flex items-center gap-3 bg-marino-900 py-2 pr-2 pl-3 text-white">
                <PrecargarPoses />
                <Flor pose={pose} vuelta={mensajes.length} className="size-16 shrink-0" />
                <div className="min-w-0 flex-1">
                  <h2 ref={titulo} tabIndex={-1} style={{ outline: "none", boxShadow: "none" }} className="text-xl leading-tight font-bold">Pascalia</h2>
                  <p className="text-base text-marino-100">Tu asistente en PascalDent</p>
                </div>
                <button type="button" onClick={() => cerrar()} aria-label="Cerrar a Pascalia" className="flex size-11 items-center justify-center rounded-lg hover:bg-white/10"><X aria-hidden="true" className="size-6" /></button>
              </header>

              <div ref={lista} role="log" aria-label="Conversación con Pascalia" className="grid flex-1 content-start gap-4 overflow-y-auto overscroll-contain p-4 text-base text-tinta">
                {mensajes.length === 0 ? <p className="text-lg text-marino-900">Hola. ¿Qué quieres hacer? Te explico cómo y te señalo dónde tocar.</p> : null}
                {error ? <div className="grid justify-items-start gap-2"><p>{error}</p><Button variant="secundario" onClick={() => void cargar()}>Intentar de nuevo</Button></div> : null}
                {!datos && !error ? <p className="flex items-center gap-2 text-tinta-suave"><Spinner />Un momento…</p> : null}

                {datos ? mensajes.map((m, i) => (
                  <div key={m.n} data-ultimo={i === mensajes.length - 1 ? "" : undefined} className="grid gap-3">
                    <p className="max-w-[85%] justify-self-end rounded-lg bg-marino-100 px-3.5 py-2 text-marino-900"><span className="sr-only">Preguntaste: </span>{m.yo}</p>
                    <div className="grid gap-3">
                      {m.r.tipo === "charla" ? <p>{m.r.texto}</p> : null}
                      {m.r.tipo === "nada" ? <p>Esa no la sé. Prueba con otras palabras, por ejemplo «cambiar una cita».{m.anotada ? " La dejé anotada para que el equipo de PascalDent agregue la respuesta." : ""} <Link href="/ayuda#preguntas" className="enlace" onClick={() => cerrar(false)}>Ver todas las preguntas</Link></p> : null}
                      {m.r.tipo === "nada" ? <EscribirPersona /> : null}
                      {m.r.tipo === "opciones" ? (
                        <><p>¿Es alguna de estas?</p><Opciones preguntas={m.r.opciones} alElegir={(q) => void preguntar(q.p, q)} />
                          <button type="button" className="enlace min-h-11 justify-self-start text-base font-semibold" onClick={() => void preguntar("Ninguna, quiero hablar con una persona")}>Ninguna: hablar con una persona</button></>
                      ) : null}
                      {m.r.tipo === "respuesta" ? (
                        <>
                          {m.yo !== m.r.q.p ? <h3 className="text-lg font-bold text-marino-900">{m.r.q.p}</h3> : null}
                          <RespuestaAyuda q={m.r.q} acceso={datos.acceso} guias={guias.map((g) => g.id)} alIr={() => cerrar(false)} />
                          {m.util === "si" ? <p className="text-tinta-suave">¡Qué bueno!</p> : m.util === "no" ? <div className="grid gap-2"><p className="text-tinta-suave">Gracias por decirlo: lo usamos para mejorar esta respuesta. Prueba con otras palabras o escríbenos.</p>{m.r.q.contacto ? null : <EscribirPersona />}</div> : (
                            <div className="flex items-center gap-1 text-tinta-suave"><span className="mr-1">¿Te sirvió?</span>
                              <Button variant="fantasma" className="px-3" onClick={() => calificar(m, "si")}>Sí</Button><Button variant="fantasma" className="px-3" onClick={() => calificar(m, "no")}>No</Button></div>
                          )}
                          {m.r.otras.length ? <div className="grid gap-2"><p className="text-tinta-suave">También puede servirte:</p><Opciones preguntas={m.r.otras} alElegir={(q) => void preguntar(q.p, q)} /></div> : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                )) : null}

                {datos && mensajes.length === 0 ? (
                  <>
                    <Opciones preguntas={ideas} alElegir={(q) => void preguntar(q.p, q)} />
                    {siguiente ? (
                      <Link href={`/ayuda/${siguiente.id}`} onClick={() => cerrar(false)} className="grid gap-1 rounded-lg bg-amarillo-100 p-3.5 text-marino-900 no-underline hover:bg-amarillo-200">
                        <span className="flex items-center gap-2 text-lg font-bold"><span className="flex-1">Aprende a: {siguiente.titulo.charAt(0).toLowerCase() + siguiente.titulo.slice(1)}</span><ArrowRight aria-hidden="true" className="size-5 shrink-0" /></span>
                        <span className="datos">Tutorial corto. Llevas {guias.filter((g) => g.hecha).length} de {guias.length}.</span>
                      </Link>
                    ) : null}
                  </>
                ) : null}
              </div>

              <form onSubmit={(e) => { e.preventDefault(); void preguntar(texto); }} className="border-t border-linea bg-superficie p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <div className="flex gap-2">
                  <Input ref={campo} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={200} autoComplete="off" enterKeyHint="send" aria-label="Escribe tu pregunta" aria-describedby="flor-nota" placeholder="Escribe tu pregunta" />
                  <Button type="submit" disabled={!texto.trim() || !datos} aria-label="Preguntar" className="px-4"><Send aria-hidden="true" className="size-5" /></Button>
                </div>
                <p id="flor-nota" className="mt-1.5 text-sm text-tinta-suave">No escribas nombres ni datos de pacientes.</p>
              </form>
            </section>
          </>
        )}
      </div>
    </>
  );
}

function Opciones({ preguntas, alElegir }: { preguntas: readonly Pregunta[]; alElegir: (q: Pregunta) => void }) {
  return <ul className="grid gap-2">{preguntas.map((q) => <li key={q.id}><button type="button" onClick={() => alElegir(q)} className={opcion}>{q.p}</button></li>)}</ul>;
}
