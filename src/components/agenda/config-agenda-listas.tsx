"use client";

import { Pencil, Plus } from "lucide-react";
import { useId, useState } from "react";
import { crearBloqueo, desactivarBloqueo, guardarMotivo, guardarProfesional, guardarSillon } from "@/app/(app)/configuracion/agenda/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { COLORES } from "@/lib/agenda/esquemas";
import { aInstante, fechaCorta, fechaEnZona, hhmmAMinutos, horaLegible, minutosDelDia } from "@/lib/agenda/tiempo";
import { TIPOS_BLOQUEO, type Bloqueo, type CitaAfectada, type Motivo, type Profesional, type Sillon, type TipoBloqueo } from "@/lib/agenda/tipos";
import { Resultado, Seccion, useGuardar } from "./config-comun";

function SelectorColor({ valor, onCambio, nombre }: { valor: string; onCambio: (c: string) => void; nombre: string }) {
  return (
    <div role="radiogroup" aria-label={`Color de ${nombre}`} className="flex flex-wrap gap-1">
      {COLORES.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={valor.toUpperCase() === c} aria-label={`Color ${c}`} onClick={() => onCambio(c)} className="flex size-11 items-center justify-center rounded-lg hover:bg-marino-50">
          <span className={cn("size-7 rounded-full border-2", valor.toUpperCase() === c ? "border-marino-900 shadow-[0_0_0_2px_white,0_0_0_4px_var(--color-marino-900)]" : "border-white shadow-[0_0_0_1px_var(--color-linea-fuerte)]")} style={{ background: c }} />
        </button>
      ))}
    </div>
  );
}

const Punto = ({ color }: { color: string }) => <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-white shadow-[0_0_0_1px_var(--color-linea-fuerte)]" style={{ background: color }} />;

// ───────── Motivos ─────────
export function SeccionMotivos({ motivos }: { motivos: Motivo[] }) {
  const id = useId();
  const [editando, setEditando] = useState<Motivo | "nuevo" | null>(null);
  const [f, setF] = useState({ nombre: "", duracion: "30", color: COLORES[0] as string });
  const g = useGuardar();
  const abrir = (m: Motivo | "nuevo") => { setEditando(m); setF(m === "nuevo" ? { nombre: "", duracion: "30", color: COLORES[0] } : { nombre: m.nombre, duracion: String(m.duracion_min), color: m.color }); };
  const guardar = (m: Motivo | null, cambios: Partial<{ nombre: string; duracion_min: number; color: string; activo: boolean }>, ok?: string, alExito?: () => void) =>
    g.ejecutar(() => guardarMotivo({ id: m?.id ?? null, nombre: m?.nombre ?? "", duracion_min: m?.duracion_min ?? 30, color: m?.color ?? COLORES[0], activo: m?.activo ?? true, ...cambios }), ok, alExito);

  return (
    <Seccion id={`${id}-t`} titulo="Motivos de cita" descripcion="Al elegir un motivo, la agenda propone su duración; quien agenda puede cambiarla libremente.">
      <ul className="divide-y divide-linea rounded-lg border border-linea">
        {motivos.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2">
            <Punto color={m.color} />
            <span className={cn("min-w-32 flex-1 text-base font-semibold", !m.activo && "text-tinta-suave")}>{m.nombre}</span>
            <span className="datos text-base text-tinta">{m.duracion_min} min</span>
            {m.activo ? <Badge tone="exito">Activo</Badge> : <Badge>Inactivo</Badge>}
            <Button variant="fantasma" onClick={() => abrir(m)} aria-label={`Editar ${m.nombre}`}><Pencil aria-hidden="true" className="size-5" />Editar</Button>
            <Button variant="secundario" onClick={() => guardar(m, { activo: !m.activo }, m.activo ? "Motivo desactivado." : "Motivo activado.")} disabled={g.pendiente}>{m.activo ? "Desactivar" : "Activar"}</Button>
          </li>
        ))}
      </ul>
      {editando ? (
        <form noValidate className="mt-4 grid gap-3 rounded-lg border border-marino-900 bg-marino-50/40 p-4 md:grid-cols-[1fr_9rem]"
          onSubmit={(e) => { e.preventDefault(); guardar(editando === "nuevo" ? null : editando, { nombre: f.nombre, duracion_min: Number(f.duracion), color: f.color }, "Motivo guardado.", () => setEditando(null)); }}>
          <div>
            <Label htmlFor={`${id}-n`}>Nombre del motivo</Label>
            <Input id={`${id}-n`} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} invalid={!!g.errores.nombre} autoFocus />
            <FieldError id={`${id}-n-e`}>{g.errores.nombre}</FieldError>
          </div>
          <div>
            <Label htmlFor={`${id}-d`}>Duración (min)</Label>
            <Input id={`${id}-d`} type="number" inputMode="numeric" min={5} max={480} step={5} value={f.duracion} onChange={(e) => setF({ ...f, duracion: e.target.value })} invalid={!!g.errores.duracion_min} />
            <FieldError id={`${id}-d-e`}>{g.errores.duracion_min}</FieldError>
          </div>
          <div className="md:col-span-2"><Label>Color</Label><SelectorColor valor={f.color} onCambio={(color) => setF({ ...f, color })} nombre="el motivo" /></div>
          <div className="flex flex-wrap items-center gap-2 md:col-span-2">
            <Button type="submit" loading={g.pendiente} loadingText="Guardando…">Guardar motivo</Button>
            <Button variant="fantasma" onClick={() => setEditando(null)} disabled={g.pendiente}>Cancelar</Button>
          </div>
        </form>
      ) : <div className="mt-4"><Button variant="secundario" onClick={() => abrir("nuevo")}><Plus aria-hidden="true" className="size-5" />Agregar motivo</Button></div>}
      <div className="mt-3"><Resultado mensaje={g.mensaje} /></div>
    </Seccion>
  );
}

// ───────── Profesionales ─────────
export function SeccionProfesionales({ profesionales, cuentas }: { profesionales: Profesional[]; cuentas: Array<{ id: string; nombre: string }> }) {
  const id = useId();
  const [editando, setEditando] = useState<Profesional | "nuevo" | null>(null);
  const [f, setF] = useState({ nombre: "", especialidad: "", registro: "", color: COLORES[0] as string, profile_id: "" });
  const g = useGuardar();
  const abrir = (p: Profesional | "nuevo") => { setEditando(p); setF(p === "nuevo" ? { nombre: "", especialidad: "", registro: "", color: COLORES[profesionales.length % COLORES.length], profile_id: "" } : { nombre: p.nombre, especialidad: p.especialidad ?? "", registro: p.registro_profesional ?? "", color: p.color, profile_id: p.profile_id ?? "" }); };
  const nombreCuenta = (pid: string | null) => cuentas.find((c) => c.id === pid)?.nombre;
  const alternar = (p: Profesional) => g.ejecutar(() => guardarProfesional({ id: p.id, nombre: p.nombre, especialidad: p.especialidad, color: p.color, profile_id: p.profile_id, activo: !p.activo }), p.activo ? "Profesional desactivado: ya no recibe citas nuevas." : "Profesional activado.");

  return (
    <Seccion id={`${id}-t`} titulo="Profesionales" descripcion="Quienes aparecen como columnas en la agenda. Al desactivar a alguien conserva su historial, pero ya no recibe citas nuevas.">
      <ul className="divide-y divide-linea rounded-lg border border-linea">
        {profesionales.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2">
            <Punto color={p.color} />
            <span className="min-w-40 flex-1">
              <span className={cn("block truncate text-base font-semibold", !p.activo && "text-tinta-suave")}>{p.nombre}</span>
              <span className="block truncate text-sm text-tinta-suave">{[p.especialidad, p.profile_id ? `Usuario: ${nombreCuenta(p.profile_id) ?? "vinculado"}` : "Sin usuario vinculado"].filter(Boolean).join(" · ")}</span>
            </span>
            {p.activo ? <Badge tone="exito">Activo</Badge> : <Badge>Inactivo</Badge>}
            <Button variant="fantasma" onClick={() => abrir(p)} aria-label={`Editar a ${p.nombre}`}><Pencil aria-hidden="true" className="size-5" />Editar</Button>
            <Button variant="secundario" onClick={() => alternar(p)} disabled={g.pendiente}>{p.activo ? "Desactivar" : "Activar"}</Button>
          </li>
        ))}
        {profesionales.length === 0 ? <li className="px-3.5 py-3 text-base text-tinta-suave">Todavía no hay profesionales.</li> : null}
      </ul>
      {editando ? (
        <form noValidate className="mt-4 grid gap-3 rounded-lg border border-marino-900 bg-marino-50/40 p-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const ed = editando === "nuevo" ? null : editando;
            g.ejecutar(() => guardarProfesional({ id: ed?.id ?? null, nombre: f.nombre, especialidad: f.especialidad.trim() || null, registro_profesional: f.registro.trim() || null, color: f.color, profile_id: f.profile_id || null, activo: ed?.activo ?? true }), "Profesional guardado.", () => setEditando(null));
          }}>
          <div>
            <Label htmlFor={`${id}-n`}>Nombre (como se verá en la agenda)</Label>
            <Input id={`${id}-n`} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Dra. Laura Gómez" invalid={!!g.errores.nombre} autoFocus />
            <FieldError id={`${id}-n-e`}>{g.errores.nombre}</FieldError>
          </div>
          <div>
            <Label htmlFor={`${id}-e`}>Especialidad (opcional)</Label>
            <Input id={`${id}-e`} value={f.especialidad} onChange={(e) => setF({ ...f, especialidad: e.target.value })} placeholder="Odontología general" />
          </div>
          <div>
            <Label htmlFor={`${id}-r`}>Registro profesional (sale en recetas y consentimientos)</Label>
            <Input id={`${id}-r`} value={f.registro} onChange={(e) => setF({ ...f, registro: e.target.value })} placeholder="Tarjeta profesional o registro" maxLength={60} />
          </div>
          <div>
            <Label htmlFor={`${id}-u`}>Usuario de acceso (opcional)</Label>
            <Select id={`${id}-u`} value={f.profile_id} onChange={(e) => setF({ ...f, profile_id: e.target.value })} invalid={!!g.errores.profile_id}>
              <option value="">Sin usuario vinculado</option>
              {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </Select>
            <FieldError id={`${id}-u-e`}>{g.errores.profile_id}</FieldError>
          </div>
          <div><Label>Color en la agenda</Label><SelectorColor valor={f.color} onCambio={(color) => setF({ ...f, color })} nombre="el profesional" /></div>
          <div className="flex flex-wrap items-center gap-2 md:col-span-2">
            <Button type="submit" loading={g.pendiente} loadingText="Guardando…">Guardar profesional</Button>
            <Button variant="fantasma" onClick={() => setEditando(null)} disabled={g.pendiente}>Cancelar</Button>
          </div>
        </form>
      ) : <div className="mt-4"><Button variant="secundario" onClick={() => abrir("nuevo")}><Plus aria-hidden="true" className="size-5" />Agregar profesional</Button></div>}
      <div className="mt-3"><Resultado mensaje={g.mensaje} /></div>
    </Seccion>
  );
}

// ───────── Sillones ─────────
export function SeccionSillones({ sillones }: { sillones: Sillon[] }) {
  const id = useId();
  const [editando, setEditando] = useState<Sillon | "nuevo" | null>(null);
  const [nombre, setNombre] = useState("");
  const g = useGuardar();
  const abrir = (s: Sillon | "nuevo") => { setEditando(s); setNombre(s === "nuevo" ? `Sillón ${sillones.length + 1}` : s.name); };
  return (
    <Seccion id={`${id}-t`} titulo="Sillones" descripcion="Úsalos si quieres ver la agenda por sillón y evitar que dos citas ocupen el mismo.">
      <ul className="divide-y divide-linea rounded-lg border border-linea">
        {sillones.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2">
            <span className={cn("min-w-0 flex-1 text-base font-semibold", !s.activa && "text-tinta-suave")}>{s.name}</span>
            {s.activa ? <Badge tone="exito">Activo</Badge> : <Badge>Inactivo</Badge>}
            <Button variant="fantasma" onClick={() => abrir(s)} aria-label={`Cambiar el nombre de ${s.name}`}><Pencil aria-hidden="true" className="size-5" />Editar</Button>
            <Button variant="secundario" disabled={g.pendiente} onClick={() => g.ejecutar(() => guardarSillon({ id: s.id, name: s.name, activa: !s.activa }), s.activa ? "Sillón desactivado." : "Sillón activado.")}>{s.activa ? "Desactivar" : "Activar"}</Button>
          </li>
        ))}
      </ul>
      {editando ? (
        <form noValidate className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border border-marino-900 bg-marino-50/40 p-4"
          onSubmit={(e) => { e.preventDefault(); const ed = editando === "nuevo" ? null : editando; g.ejecutar(() => guardarSillon({ id: ed?.id ?? null, name: nombre, activa: ed?.activa ?? true }), "Sillón guardado.", () => setEditando(null)); }}>
          <div className="min-w-56 flex-1">
            <Label htmlFor={`${id}-n`}>Nombre del sillón</Label>
            <Input id={`${id}-n`} value={nombre} onChange={(e) => setNombre(e.target.value)} invalid={!!g.errores.name} autoFocus />
            <FieldError id={`${id}-n-e`}>{g.errores.name}</FieldError>
          </div>
          <Button type="submit" loading={g.pendiente} loadingText="Guardando…">Guardar</Button>
          <Button variant="fantasma" onClick={() => setEditando(null)} disabled={g.pendiente}>Cancelar</Button>
        </form>
      ) : <div className="mt-4"><Button variant="secundario" onClick={() => abrir("nuevo")}><Plus aria-hidden="true" className="size-5" />Agregar sillón</Button></div>}
      <div className="mt-3"><Resultado mensaje={g.mensaje} /></div>
    </Seccion>
  );
}

// ───────── Bloqueos ─────────
const TIPO_LABEL: Record<TipoBloqueo, string> = { festivo: "Festivo propio", vacaciones: "Vacaciones", almuerzo: "Almuerzo", reunion: "Reunión", otro: "Otro" };

function aInstanteLocal(valor: string, tz: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(valor);
  return m ? aInstante(m[1], hhmmAMinutos(m[2]), tz).toISOString() : null;
}

export function SeccionBloqueos({ bloqueos, profesionales, timezone }: { bloqueos: Bloqueo[]; profesionales: Profesional[]; timezone: string }) {
  const id = useId();
  const [f, setF] = useState({ tipo: "vacaciones" as TipoBloqueo, prof: "", desde: "", hasta: "", motivo: "" });
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  // Citas que ya están en el horario que se quiere bloquear: se muestran y la persona decide.
  const [afectadas, setAfectadas] = useState<{ titulo: string; citas: CitaAfectada[] } | null>(null);
  const cambiar = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setAfectadas(null); };
  const g = useGuardar();
  const nombre = (pid: string | null) => (pid ? profesionales.find((p) => p.id === pid)?.nombre ?? "Un profesional" : "Toda la clínica");
  const fmt = (iso: string) => `${fechaCorta(fechaEnZona(iso, timezone))}, ${horaLegible(minutosDelDia(iso, timezone))}`;

  function crear(confirmado: boolean) {
    const inicio = aInstanteLocal(f.desde, timezone);
    const fin = aInstanteLocal(f.hasta, timezone);
    if (!inicio || !fin) return void setErrorLocal("Elige desde cuándo y hasta cuándo.");
    if (Date.parse(fin) <= Date.parse(inicio)) return void setErrorLocal("El fin debe ser posterior al inicio.");
    setErrorLocal(null);
    g.ejecutar(
      () => crearBloqueo({ professional_id: f.prof || null, inicio, fin, tipo: f.tipo, motivo: f.motivo.trim() || null }, confirmado),
      confirmado ? "Bloqueo creado. Las citas de ese horario siguen en la agenda: muévelas o cancélalas desde allí." : "Bloqueo creado.",
      () => cambiar({ desde: "", hasta: "", motivo: "" }),
      (r) => {
        if (!r.citas?.length) return false;
        setAfectadas({ titulo: r.error, citas: r.citas });
        return true;
      },
    );
  }

  return (
    <Seccion id={`${id}-t`} titulo="Bloqueos y excepciones" descripcion="Vacaciones, un festivo propio, una reunión o el almuerzo de un día. Esas horas se marcan como bloqueadas en la agenda. Los festivos de Colombia ya se avisan solos.">
      <ul className="divide-y divide-linea rounded-lg border border-linea">
        {bloqueos.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-tinta">{TIPO_LABEL[b.tipo]}{b.motivo ? `: ${b.motivo}` : ""}</span>
              <span className="datos block text-sm text-tinta-suave">{nombre(b.professional_id)} · {fmt(b.inicio)} → {fmt(b.fin)}</span>
            </span>
            <Button variant="secundario" disabled={g.pendiente} onClick={() => g.ejecutar(() => desactivarBloqueo(b.id), "Bloqueo quitado.")} aria-label={`Quitar el bloqueo ${TIPO_LABEL[b.tipo]} de ${nombre(b.professional_id)}`}>Quitar</Button>
          </li>
        ))}
        {bloqueos.length === 0 ? <li className="px-3.5 py-3 text-base text-tinta-suave">No hay bloqueos próximos.</li> : null}
      </ul>
      <form noValidate onSubmit={(e) => { e.preventDefault(); crear(false); }} className="mt-4 grid gap-3 rounded-lg border border-linea bg-superficie-2 p-4 md:grid-cols-2 lg:grid-cols-4">
        <div>
          <Label htmlFor={`${id}-tipo`}>Tipo</Label>
          <Select id={`${id}-tipo`} value={f.tipo} onChange={(e) => cambiar({ tipo: e.target.value as TipoBloqueo })}>{TIPOS_BLOQUEO.map((t) => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}</Select>
        </div>
        <div>
          <Label htmlFor={`${id}-prof`}>Aplica a</Label>
          <Select id={`${id}-prof`} value={f.prof} onChange={(e) => cambiar({ prof: e.target.value })}>
            <option value="">Toda la clínica</option>
            {profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-d`}>Desde</Label>
          <Input id={`${id}-d`} type="datetime-local" value={f.desde} onChange={(e) => cambiar({ desde: e.target.value })} />
        </div>
        <div>
          <Label htmlFor={`${id}-h`}>Hasta</Label>
          <Input id={`${id}-h`} type="datetime-local" value={f.hasta} onChange={(e) => cambiar({ hasta: e.target.value })} />
        </div>
        <div className="md:col-span-2 lg:col-span-4">
          <Label htmlFor={`${id}-m`}>Motivo (opcional)</Label>
          <Input id={`${id}-m`} value={f.motivo} maxLength={200} onChange={(e) => cambiar({ motivo: e.target.value })} placeholder="Vacaciones de fin de año" />
        </div>
        {errorLocal ? <div className="md:col-span-2 lg:col-span-4"><Alert tone="peligro">{errorLocal}</Alert></div> : null}
        {afectadas ? (
          <div role="alert" className="rounded-lg border border-aviso-borde bg-aviso-fondo p-4 md:col-span-2 lg:col-span-4">
            <p className="text-base font-bold text-aviso">{afectadas.titulo}</p>
            <p className="mt-0.5 text-base text-tinta">Si bloqueas, las citas no se cancelan ni se mueven solas. Habría que avisarle a cada paciente:</p>
            <ul className="mt-2 max-h-72 divide-y divide-aviso-borde overflow-y-auto rounded-lg border border-aviso-borde bg-superficie">
              {afectadas.citas.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 px-3.5 py-1.5">
                  <span className="min-w-0 flex-1 basis-56 text-base text-tinta"><span className="font-semibold">{c.paciente}</span><span className="datos block text-sm text-tinta-suave">{fmt(c.inicio)}{c.profesional ? ` · ${c.profesional}` : ""}</span></span>
                  <a href={`/agenda?fecha=${fechaEnZona(c.inicio, timezone)}`} target="_blank" rel="noopener" className="min-h-11 content-center text-sm font-semibold" aria-label={`Ver en la agenda la cita de ${c.paciente} (se abre aparte)`}>Ver en la agenda</a>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => crear(true)} loading={g.pendiente} loadingText="Guardando…">Bloquear de todos modos</Button>
              <Button variant="secundario" onClick={() => setAfectadas(null)} disabled={g.pendiente}>No bloquear</Button>
            </div>
          </div>
        ) : <div className="md:col-span-2 lg:col-span-4"><Button type="submit" loading={g.pendiente} loadingText="Guardando…"><Plus aria-hidden="true" className="size-5" />Agregar bloqueo</Button></div>}
      </form>
      <div className="mt-3"><Resultado mensaje={g.mensaje} /></div>
    </Seccion>
  );
}
