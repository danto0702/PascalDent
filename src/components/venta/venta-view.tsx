import { ArrowRight, ChevronDown, MessageCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Captura } from "@/components/ayuda/captura";
import { BotonInstalar } from "@/components/instalar/instalacion";
import { EnlacesLegales } from "@/components/legal/enlaces";
import { PREGUNTAS } from "@/lib/ayuda/preguntas";
import { NIVELES } from "@/lib/perfiles";
import { Charla } from "./charla";
import { SoloWeb } from "./solo-web";

const WHATSAPP = "https://wa.me/573123885012?text=" + encodeURIComponent("Hola, quiero conocer PascalDent para mi consultorio.");
const boton = "inline-flex min-h-13 items-center justify-center gap-2 rounded-lg px-6 text-lg font-bold no-underline";
const amarillo = `${boton} bg-amarillo-400 text-marino-900 hover:bg-amarillo-300`;
const linea = `${boton} border border-marino-900 bg-superficie text-marino-900 hover:bg-marino-50`;
const ancho = "mx-auto w-full max-w-[1240px] px-4 lg:px-8";
const h2 = "text-3xl font-bold text-balance lg:text-[2.75rem] lg:leading-[1.1]";

const DUDAS = ["recordar", "importar", "consentimiento"].flatMap((id) => PREGUNTAS.filter((q) => q.id === id).map(({ p, r }) => ({ id, p, r })));

const DUDAS_COMPRA: readonly { p: string; r: string }[] = [
  { p: "¿Cuánto cuesta?", r: "Depende de cómo es tu consultorio. Escríbenos y te damos el valor total en pesos colombianos antes de que decidas." },
  { p: "¿Sirve si trabajo solo?", r: "Sí. Con un solo usuario puedes agendar, atender y cobrar. Si más adelante contratas a alguien, se le crea su propio usuario." },
  { p: "¿Puedo traer los pacientes que ya tengo?", r: "Sí, desde un archivo de Excel. Antes de guardar ves qué filas tienen errores, y los documentos repetidos no se duplican." },
  { p: "¿Hace la factura electrónica?", r: "No. PascalDent da recibos de caja, que no reemplazan la factura electrónica. La haces en tu programa de facturación y con su número armas los RIPS aquí." },
  { p: "¿Funciona sin internet?", r: "No. Para ver y guardar información necesitas conexión." },
  { p: "¿Quién puede ver la historia clínica?", r: "Solo las personas de tu clínica con ese permiso. La información de cada clínica está separada de las demás." },
];

/** Página pública de venta. Las pantallas son capturas reales de la aplicación con una clínica inventada. */
export function VentaView() {
  return (
    <div className="flex flex-1 flex-col bg-hueso">
      <SoloWeb />
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-lg focus:bg-superficie focus:p-3">Saltar al contenido</a>
      <header className="superficie-marino bg-marino-900 text-white">
        <div className={`${ancho} flex items-center gap-1 py-3`}>
          <Image src="/brand/logo-app.png" alt="" width={44} height={44} priority className="mr-2 size-11 rounded-[10px]" />
          <span className="flex-1 text-xl font-bold">PascalDent</span>
          <nav aria-label="Secciones" className="hidden items-center gap-1 md:flex">
            {[["#cobros", "Cobros"], ["#historia", "Historia clínica"], ["#agenda", "Agenda"], ["#descargar", "Descargar"]].map(([a, t]) => <a key={a} href={a} className="inline-flex min-h-11 items-center rounded-lg px-3 text-base font-semibold text-white no-underline hover:bg-white/10">{t}</a>)}
          </nav>
          <Link href="/login" className="ml-1 inline-flex min-h-11 items-center rounded-lg border border-marino-300 px-4 text-base font-bold text-white no-underline hover:bg-white/10">Entrar</Link>
        </div>
      </header>

      <main id="contenido" className="overflow-x-clip">
        <section className={`${ancho} grid items-center gap-10 pt-10 pb-16 lg:grid-cols-[minmax(0,29rem)_minmax(0,1fr)] lg:gap-12 lg:pt-16 lg:pb-24`}>
          <div>
            <h1 className="text-[2.5rem] leading-[1.06] font-bold text-balance text-marino-900 lg:text-[3.75rem]">Atiende tranquilo. Tu consultorio está en orden.</h1>
            <p className="mt-5 max-w-[46ch] text-xl leading-8 text-tinta">Citas, historia clínica, presupuestos y caja en un solo lugar, con letra grande y pocos pasos.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className={amarillo}><MessageCircle aria-hidden="true" className="size-5" />Pedir una demostración</a>
              <BotonInstalar className={linea} />
            </div>
            <Link href="/recorrido" className="enlace mt-4 inline-flex min-h-11 items-center gap-2 text-lg font-semibold">Ver un día en el consultorio<ArrowRight aria-hidden="true" className="size-5" /></Link>
          </div>
          {/* Pascalia se asoma por encima de la pantalla. */}
          <div className="relative mx-auto w-full max-w-80 pt-[46%] lg:max-w-none lg:pt-[25%] lg:pr-14 lg:pb-10">
            {/* eslint-disable-next-line @next/next/no-img-element -- ya viene en WebP y a su tamaño */}
            <img src="/brand/pascalia-grande-saluda.webp" alt="" width={640} height={640} className="absolute top-0 left-1/2 w-[62%] -translate-x-1/2 lg:left-[8%] lg:w-[34%] lg:translate-x-0" />
            <Captura id="agenda" tipo="d" senalar={false} alt="La agenda del día en el computador, con las citas de dos odontólogos" className="max-lg:hidden" />
            <div className="lg:absolute lg:right-0 lg:bottom-0 lg:w-[23%]"><Captura id="inicio" tipo="m" senalar={false} alt="El resumen del día en el celular" className="border-4 border-marino-900" /></div>
          </div>
        </section>

        <section id="cobros" aria-labelledby="cobros-t" className="superficie-marino scroll-mt-4 bg-marino-900 py-16 text-white lg:py-24">
          <div className={ancho}>
            <div className="grid gap-4 lg:grid-cols-2 lg:gap-14">
              <h2 id="cobros-t" className={h2}>El paciente paga por partes. La cuenta queda clara.</h2>
              <p className="max-w-[56ch] text-lg text-marino-50 lg:text-xl lg:leading-8">Recibe abonos, arma cuotas o combina efectivo, tarjeta y Nequi en un mismo pago. Cada abono sale con su recibo y dice cuánto falta.</p>
            </div>
            <div className="mt-10 grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-10">
              <figure className="max-lg:hidden"><Captura id="cuenta" tipo="d" senalar={false} alt="La cuenta de un paciente: total, pagado, lo que debe y el botón Recibir abono" className="border-marino-700" /><figcaption className="mt-3 text-base text-marino-100">La cuenta del paciente: cuánto vale, cuánto pagó y cuánto debe.</figcaption></figure>
              <figure className="mx-auto w-full max-w-68"><Captura id="recibo" tipo="m" senalar={false} alt="Recibo de caja con el saldo antes y después del abono" className="border-4 border-marino-950" /><figcaption className="mt-3 text-base text-marino-100">El recibo, con el logotipo de tu clínica.</figcaption></figure>
            </div>
          </div>
        </section>

        <section id="historia" aria-labelledby="historia-t" className="scroll-mt-4 py-16 lg:py-24">
          <div className={`${ancho} grid items-center gap-10 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-14`}>
            <div className="lg:-ml-6"><Captura id="odontograma" tipo="d" senalar={false} alt="Odontograma con hallazgos en rojo y tratamientos hechos en azul" className="max-lg:hidden" /><Captura id="odontograma" tipo="m" senalar={false} alt="El odontograma en el celular" className="mx-auto max-w-68 border-4 border-marino-900 lg:hidden" /></div>
            <div className="max-lg:order-first">
              <h2 id="historia-t" className={`${h2} text-marino-900`}>Toca el diente y queda en la historia</h2>
              <p className="mt-4 text-lg text-tinta">Hallazgos, planes y tratamientos con su código CUPS, diagnósticos CIE-10, evoluciones, fórmulas y consentimientos.</p>
              <p className="mt-4 text-lg text-tinta">El paciente firma con el dedo en tu celular. Lo registrado no se borra: si hay un error, se agrega una nota aclaratoria.</p>
              <p className="mt-4 text-lg text-tinta">Y con esas mismas atenciones preparas el archivo de los RIPS.</p>
            </div>
          </div>
        </section>

        <section id="agenda" aria-labelledby="agenda-t" className="scroll-mt-4 border-t border-linea bg-superficie py-16 lg:py-24">
          <div className={`${ancho} grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-20`}>
            <div>
              <h2 id="agenda-t" className={`${h2} text-marino-900`}>El recordatorio ya está escrito</h2>
              <p className="mt-4 max-w-[52ch] text-lg text-tinta lg:text-xl lg:leading-8">Toca la cita, luego «Recordar por WhatsApp», revisa el mensaje y envíalo. Cuando el paciente llega, un toque en «Llegó» y el odontólogo lo ve en su agenda.</p>
            </div>
            <div className="mx-auto grid w-full max-w-[34rem] grid-cols-2 items-start gap-4 lg:w-[34rem] lg:gap-6">
              <Captura id="agenda" tipo="m" senalar={false} alt="La agenda del día en el celular" className="border-4 border-marino-900" />
              <div className="pt-10 lg:pt-16"><Captura id="cita-whatsapp" tipo="m" senalar={false} alt="Una cita con el botón Recordar por WhatsApp" className="border-4 border-marino-900" /></div>
            </div>
          </div>
        </section>

        <section aria-labelledby="niveles-t" className="border-t border-linea py-16 lg:py-24">
          <div className={`${ancho} grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-16`}>
            <div>
              <h2 id="niveles-t" className={`${h2} text-marino-900`}>Tan sencillo como tu consultorio</h2>
              <p className="mt-4 text-lg text-tinta">Se muestra solo lo que usas y cada persona ve lo que le toca. Lo demás se enciende cuando lo necesites.</p>
            </div>
            <dl className="divide-y divide-linea-fuerte border-y border-linea-fuerte">
              {NIVELES.map((n) => <div key={n.id} className="grid gap-x-8 gap-y-1 py-5 sm:grid-cols-[15rem_minmax(0,1fr)]"><dt className="text-xl font-bold text-marino-900">{n.nombre}</dt><dd className="text-lg text-tinta">{n.descripcion}</dd></div>)}
            </dl>
          </div>
        </section>

        <section aria-labelledby="pascalia-t" className="bg-amarillo-100 py-16 lg:py-20"><div className={ancho}><Charla dudas={DUDAS} /></div></section>

        <section id="descargar" aria-labelledby="descargar-t" className="superficie-marino scroll-mt-4 bg-marino-900 py-16 text-white lg:py-24">
          <div className={`${ancho} grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-20`}>
            <div>
              <h2 id="descargar-t" className={h2}>Descárgala en tu celular, tableta o computador</h2>
              <p className="mt-4 max-w-[58ch] text-lg text-marino-50 lg:text-xl lg:leading-8">Se instala desde aquí, sin tienda de aplicaciones. Queda con su propio ícono y siempre abre la última versión.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <BotonInstalar className={amarillo} />
                <Link href="/instalar" className={`${boton} border border-marino-300 text-white hover:bg-white/10`}>Ver los pasos en cada equipo</Link>
              </div>
              <p className="mt-4 text-base text-marino-100">Para entrar necesitas el usuario de tu clínica.</p>
            </div>
            <div className="max-lg:hidden">
              <Image src="/brand/qr-instalar.svg" alt="Código QR que abre la página de descarga en el celular" width={256} height={256} unoptimized className="w-full rounded-lg bg-white p-2" />
              <p className="mt-3 text-center text-base text-marino-100">Apunta la cámara del celular</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="preguntas-t" className="py-16 lg:py-24">
          <div className={`${ancho} grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-16`}>
            <h2 id="preguntas-t" className={`${h2} text-marino-900`}>Antes de decidir</h2>
            <div className="divide-y divide-linea-fuerte border-y border-linea-fuerte">
              {DUDAS_COMPRA.map((d) => (
                <details key={d.p} className="group">
                  <summary className="flex min-h-15 cursor-pointer list-none items-center justify-between gap-4 py-3 text-xl font-semibold text-marino-900 [&::-webkit-details-marker]:hidden">{d.p}<ChevronDown aria-hidden="true" className="size-6 shrink-0 group-open:rotate-180" /></summary>
                  <p className="max-w-[65ch] pb-5 text-lg text-tinta">{d.r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="cierre-t" className="bg-amarillo-400 py-14 text-marino-900 lg:py-20">
          <div className={`${ancho} flex flex-wrap items-center justify-between gap-x-12 gap-y-6`}>
            <h2 id="cierre-t" className={`${h2} max-w-[20ch]`}>Cuéntanos cómo es tu consultorio y te lo mostramos</h2>
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className={`${boton} superficie-marino bg-marino-900 text-white hover:bg-marino-800`}><MessageCircle aria-hidden="true" className="size-5" />WhatsApp 312 388 5012</a>
          </div>
        </section>
      </main>

      <footer className="bg-superficie">
        <div className={`${ancho} py-6`}>
          <p className="text-base text-tinta-suave">Las pantallas son de la aplicación real. La clínica, las personas y los valores son inventados.</p>
          <EnlacesLegales className="mt-2" />
        </div>
      </footer>
    </div>
  );
}
