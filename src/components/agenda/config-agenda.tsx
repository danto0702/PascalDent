"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { guardarAjustes, guardarHorarios } from "@/app/(app)/configuracion/agenda/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import { INTERVALOS, POLITICAS_SOBRECUPO, type Bloqueo, type ConfigAgenda as Config, type Motivo, type PoliticaSobrecupo, type Profesional, type Sillon, type TramoHorario } from "@/lib/agenda/tipos";
import { hhmmAMinutos, NOMBRES_DIA_ISO } from "@/lib/agenda/tiempo";
import { mensajeRecordatorio, VARIABLES_PLANTILLA, variablesDesconocidas } from "@/lib/agenda/whatsapp";
import { Resultado, Seccion, useGuardar } from "./config-comun";
import { SeccionBloqueos, SeccionMotivos, SeccionProfesionales, SeccionSillones } from "./config-agenda-listas";

export interface PropsConfig {
  config: Config;
  clinicaNombre: string;
  profesionales: Profesional[];
  sillones: Sillon[];
  motivos: Motivo[];
  horarios: TramoHorario[];
  bloqueos: Bloqueo[];
  cuentas: Array<{ id: string; nombre: string }>;
}

const POLITICA_TEXTO: Record<PoliticaSobrecupo, { titulo: string; texto: string }> = {
  preguntar: { titulo: "Preguntar (recomendado)", texto: "Si la hora está ocupada, la recepción decide si agenda como sobrecupo." },
  permitir: { titulo: "Permitir siempre", texto: "Se agenda sin preguntar y la cita queda marcada como sobrecupo." },
  bloquear: { titulo: "No permitir", texto: "No se pueden agendar citas que se crucen con otra." },
};

const MUESTRA_INICIO = "2026-12-22T14:30:00Z";

export function ConfigAgenda(p: PropsConfig) {
  const activos = p.profesionales.filter((x) => x.activo);
  return (
    <main className="mx-auto grid max-w-5xl gap-5 p-4 lg:p-8">
      <header>
        <Link href="/configuracion" className="inline-flex min-h-11 items-center font-semibold">Configuración</Link>
        <h1 className="text-2xl font-bold text-marino-900">Configuración de la agenda</h1>
        <p className="mt-1 text-base text-tinta-suave">Solo el dueño y los administradores ven esta página. Los cambios aplican de inmediato a toda la clínica.</p>
      </header>
      <SeccionAjustes config={p.config} clinicaNombre={p.clinicaNombre} profesional={activos[0]?.nombre ?? "la Dra. Yolanda Ríos"} />
      <SeccionHorarios horarios={p.horarios} profesionales={activos} />
      <SeccionMotivos motivos={p.motivos} />
      <SeccionProfesionales profesionales={p.profesionales} cuentas={p.cuentas} />
      <SeccionSillones sillones={p.sillones} />
      <SeccionBloqueos bloqueos={p.bloqueos} profesionales={activos} timezone={p.config.timezone} />
    </main>
  );
}

function SeccionAjustes({ config, clinicaNombre, profesional }: { config: Config; clinicaNombre: string; profesional: string }) {
  const id = useId();
  const [duracion, setDuracion] = useState(String(config.duracion_cita_min));
  const [intervalo, setIntervalo] = useState(String(config.intervalo_min));
  const [politica, setPolitica] = useState<PoliticaSobrecupo>(config.politica_sobrecupo);
  const [plantilla, setPlantilla] = useState(config.plantilla_whatsapp);
  const area = useRef<HTMLTextAreaElement>(null);
  const g = useGuardar();
  const desconocidas = variablesDesconocidas(plantilla);

  function insertar(variable: string) {
    const el = area.current;
    const texto = `{${variable}}`;
    if (!el) return setPlantilla((t) => t + texto);
    const ini = el.selectionStart ?? plantilla.length;
    const fin = el.selectionEnd ?? plantilla.length;
    setPlantilla(plantilla.slice(0, ini) + texto + plantilla.slice(fin));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(ini + texto.length, ini + texto.length); });
  }

  return (
    <Seccion id={`${id}-t`} titulo="Citas y recordatorios" descripcion="Duración, rejilla de la agenda, qué hacer cuando dos citas se cruzan y el mensaje de WhatsApp.">
      <form
        noValidate
        className="grid gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          g.ejecutar(() => guardarAjustes({ duracion_cita_min: Number(duracion), intervalo_min: Number(intervalo), politica_sobrecupo: politica, plantilla_whatsapp: plantilla }));
        }}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor={`${id}-dur`}>Duración por defecto (minutos)</Label>
            <Input id={`${id}-dur`} type="number" inputMode="numeric" min={5} max={480} step={5} value={duracion} onChange={(e) => setDuracion(e.target.value)} invalid={!!g.errores.duracion_cita_min} />
            <FieldError id={`${id}-dur-e`}>{g.errores.duracion_cita_min}</FieldError>
            <p className="mt-1 text-sm text-tinta-suave">Cada motivo puede tener la suya y se puede cambiar al agendar.</p>
          </div>
          <div>
            <Label htmlFor={`${id}-int`}>Intervalo de la agenda</Label>
            <Select id={`${id}-int`} value={intervalo} onChange={(e) => setIntervalo(e.target.value)}>
              {INTERVALOS.map((n) => <option key={n} value={n}>Cada {n} minutos</option>)}
            </Select>
            <p className="mt-1 text-sm text-tinta-suave">Qué tan fina es la grilla donde se toca para agendar.</p>
          </div>
          <div>
            <Label htmlFor={`${id}-tz`}>Zona horaria</Label>
            <Input id={`${id}-tz`} value={config.timezone === "America/Bogota" ? "Colombia (Bogotá, UTC-5)" : config.timezone} readOnly />
            <p className="mt-1 text-sm text-tinta-suave">Todas las horas se muestran en esta zona.</p>
          </div>
        </div>

        <fieldset>
          <legend className="text-base font-semibold text-tinta">Cuando una hora ya está ocupada (sobrecupo)</legend>
          <div className="mt-2 grid gap-2 md:grid-cols-3">
            {POLITICAS_SOBRECUPO.map((k) => (
              <label key={k} className={cn("flex min-h-11 cursor-pointer gap-3 rounded-lg border p-3.5", politica === k ? "border-marino-900 bg-marino-50" : "border-linea-fuerte hover:border-marino-400")}>
                <input type="radio" name={`${id}-pol`} value={k} checked={politica === k} onChange={() => setPolitica(k)} className="mt-1 size-5 shrink-0 accent-marino-900" />
                <span><span className="block text-base font-bold text-tinta">{POLITICA_TEXTO[k].titulo}</span><span className="block text-sm text-tinta-suave">{POLITICA_TEXTO[k].texto}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <Label htmlFor={`${id}-wa`}>Mensaje de recordatorio por WhatsApp</Label>
            <textarea ref={area} id={`${id}-wa`} rows={5} maxLength={1000} value={plantilla} onChange={(e) => setPlantilla(e.target.value)} aria-invalid={!!g.errores.plantilla_whatsapp || desconocidas.length > 0 || undefined}
              className="min-h-32 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base text-tinta hover:border-marino-400" />
            <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Insertar dato en el mensaje">
              <span className="text-sm text-tinta-suave">Insertar:</span>
              {VARIABLES_PLANTILLA.map((v) => (
                <button key={v} type="button" onClick={() => insertar(v)} className="datos min-h-11 rounded-lg border border-marino-900 bg-superficie px-3 text-sm font-semibold text-marino-900 hover:bg-marino-50">{`{${v}}`}</button>
              ))}
            </div>
            <FieldError id={`${id}-wa-e`}>{g.errores.plantilla_whatsapp ?? (desconocidas.length ? `No existe ${desconocidas.map((x) => `{${x}}`).join(", ")}.` : undefined)}</FieldError>
          </div>
          <div>
            <p className="mb-1.5 text-base font-semibold text-tinta">Así lo recibirá el paciente</p>
            <p className="min-h-32 whitespace-pre-line rounded-lg border border-exito-borde bg-exito-fondo px-3.5 py-3 text-base text-tinta" aria-live="polite">
              {mensajeRecordatorio({ plantilla, paciente: "Ana Pérez", clinica: clinicaNombre, profesional, inicio: MUESTRA_INICIO, tz: config.timezone })}
            </p>
            <p className="mt-1 text-sm text-tinta-suave">Ejemplo con datos de muestra. Se abre en WhatsApp para que lo revises antes de enviarlo.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={g.pendiente} loadingText="Guardando…" disabled={desconocidas.length > 0}>Guardar</Button>
          <Resultado mensaje={g.mensaje} />
        </div>
      </form>
    </Seccion>
  );
}

// ───────── Horarios ─────────

type Dia = Array<{ ini: string; fin: string }>;
type Semana = Record<number, Dia>;

function semanaDe(horarios: TramoHorario[], professionalId: string | null): Semana {
  const s: Semana = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  for (const h of horarios) if (h.professional_id === professionalId && h.branch_id === null) s[h.dia_semana].push({ ini: h.hora_inicio.slice(0, 5), fin: h.hora_fin.slice(0, 5) });
  for (const d of Object.values(s)) d.sort((a, b) => a.ini.localeCompare(b.ini));
  return s;
}

function SeccionHorarios({ horarios, profesionales }: { horarios: TramoHorario[]; profesionales: Profesional[] }) {
  const id = useId();
  const [alcance, setAlcance] = useState<string>("");
  const propio = alcance === "" || horarios.some((h) => h.professional_id === alcance);
  const [semana, setSemana] = useState<Semana>(() => semanaDe(horarios, null));
  const [sinPropio, setSinPropio] = useState(false);
  const g = useGuardar();

  function elegirAlcance(valor: string) {
    setAlcance(valor);
    const tienePropio = valor === "" || horarios.some((h) => h.professional_id === valor);
    setSinPropio(!tienePropio);
    setSemana(semanaDe(horarios, tienePropio ? (valor || null) : null));
  }
  const cambiar = (dia: number, fn: (d: Dia) => Dia) => setSemana((s) => ({ ...s, [dia]: fn(s[dia]) }));
  const invalido = Object.values(semana).some((d) => d.some((t) => !t.ini || !t.fin || hhmmAMinutos(t.fin) <= hhmmAMinutos(t.ini)));
  const solapa = Object.values(semana).some((d) => d.some((t, i) => d.some((u, j) => i < j && hhmmAMinutos(u.ini) < hhmmAMinutos(t.fin) && hhmmAMinutos(t.ini) < hhmmAMinutos(u.fin))));

  function guardar(vacio = false) {
    const tramos = vacio ? [] : Object.entries(semana).flatMap(([dia, ts]) => ts.map((t) => ({ dia_semana: Number(dia), hora_inicio: t.ini, hora_fin: t.fin })));
    g.ejecutar(() => guardarHorarios({ professional_id: alcance || null, tramos }), vacio ? "Listo, este profesional usa el horario de la clínica." : "Horario guardado.", vacio ? () => { setSinPropio(true); setSemana(semanaDe(horarios, null)); } : () => setSinPropio(false));
  }

  return (
    <Seccion id={`${id}-t`} titulo="Horario de atención" descripcion="Por defecto: lunes a viernes de 8:00 a. m. a 6:00 p. m. y sábado de 8:00 a. m. a 12:00 m. Agrega un segundo tramo en un día para dejar el almuerzo libre.">
      <div className="grid gap-4">
        <div className="max-w-sm">
          <Label htmlFor={`${id}-alc`}>Horario de</Label>
          <Select id={`${id}-alc`} value={alcance} onChange={(e) => elegirAlcance(e.target.value)}>
            <option value="">Toda la clínica</option>
            {profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </Select>
        </div>

        {alcance && sinPropio ? (
          <Alert tone="info" title="Este profesional usa el horario de la clínica">
            Si atiende en otros días u horas, define un horario propio. Aquí se muestra el de la clínica como punto de partida.
            <div className="mt-2"><Button variant="secundario" onClick={() => setSinPropio(false)}>Definir horario propio</Button></div>
          </Alert>
        ) : null}

        <div className={cn("grid gap-2", alcance && sinPropio && "pointer-events-none opacity-60")} aria-disabled={alcance && sinPropio ? true : undefined}>
          {[1, 2, 3, 4, 5, 6, 7].map((dia) => {
            const tramos = semana[dia];
            const abierto = tramos.length > 0;
            return (
              <div key={dia} className="grid gap-2 rounded-lg border border-linea p-3 md:grid-cols-[11rem_1fr] md:items-start">
                <div className="flex min-h-11 items-center gap-3">
                  <Switch checked={abierto} aria-label={`${NOMBRES_DIA_ISO[dia - 1]}: ${abierto ? "abierto" : "cerrado"}`} onCheckedChange={(v) => cambiar(dia, () => (v ? [{ ini: "08:00", fin: dia === 6 ? "12:00" : "18:00" }] : []))} />
                  <span className="text-base font-bold capitalize text-tinta">{NOMBRES_DIA_ISO[dia - 1]}</span>
                </div>
                <div className="grid gap-2">
                  {abierto ? tramos.map((t, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                      <label className="sr-only" htmlFor={`${id}-${dia}-${i}-a`}>Abre, {NOMBRES_DIA_ISO[dia - 1]}</label>
                      <div className="w-40"><Input id={`${id}-${dia}-${i}-a`} type="time" value={t.ini} onChange={(e) => cambiar(dia, (d) => d.map((x, j) => (j === i ? { ...x, ini: e.target.value } : x)))} className="" /></div>
                      <span aria-hidden="true">a</span>
                      <label className="sr-only" htmlFor={`${id}-${dia}-${i}-b`}>Cierra, {NOMBRES_DIA_ISO[dia - 1]}</label>
                      <div className="w-40"><Input id={`${id}-${dia}-${i}-b`} type="time" value={t.fin} onChange={(e) => cambiar(dia, (d) => d.map((x, j) => (j === i ? { ...x, fin: e.target.value } : x)))} className="" /></div>
                      {tramos.length > 1 ? <Button variant="fantasma" onClick={() => cambiar(dia, (d) => d.filter((_, j) => j !== i))} aria-label={`Quitar el tramo ${i + 1} del ${NOMBRES_DIA_ISO[dia - 1]}`}>Quitar</Button> : null}
                    </div>
                  )) : <p className="min-h-11 content-center text-base text-tinta-suave">Cerrado</p>}
                  {abierto ? (
                    <div><Button variant="fantasma" onClick={() => cambiar(dia, (d) => [...d, { ini: d.length ? d[d.length - 1].fin : "14:00", fin: "18:00" }])}><Plus aria-hidden="true" className="size-5" />Agregar tramo</Button></div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {invalido ? <Alert tone="aviso">En algún tramo la hora de cierre es anterior a la de apertura.</Alert> : null}
        {!invalido && solapa ? <Alert tone="aviso">Hay tramos que se cruzan en un mismo día; se tratarán como un solo tramo.</Alert> : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => guardar(false)} loading={g.pendiente} loadingText="Guardando…" disabled={invalido || (!!alcance && sinPropio)}>Guardar horario</Button>
          {alcance && propio && !sinPropio ? <Button variant="secundario" onClick={() => guardar(true)} disabled={g.pendiente}>Usar el horario de la clínica</Button> : null}
          <Resultado mensaje={g.mensaje} />
        </div>
      </div>
    </Seccion>
  );
}
