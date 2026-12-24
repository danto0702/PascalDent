"use client";

import { Check, Copy, KeyRound, RefreshCw, UserCog, UserPlus, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { setUserProfile } from "@/app/admin/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { faltantes, nivelDe, puedeAtender, type Sugerido } from "@/lib/perfiles";
import { conRespuesta } from "@/lib/respuesta";
import { callUsuarios } from "@/lib/usuarios-client";
import { generatePassword, usernameToEmail, validatePassword, validateUsername } from "@/lib/usuarios";
import { CambiarPerfil } from "./cambiar-perfil";
import { ElegirPerfil } from "./elegir-perfil";

interface UserRow { user_id: string; full_name: string | null; username: string | null; is_platform_admin: boolean; clinic_id: string | null; role_id: string | null; atiende: boolean }
interface RoleRow { id: string; clinic_id: string | null; code: string; name: string }
interface Props { users: UserRow[]; clinics: { id: string; name: string; nivel: number | null }[]; roles: RoleRow[]; currentUserId: string; clinicaInicial?: string }

type Notice = { tone: "exito" | "peligro"; text: string; credentials?: { username: string; password: string } };

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="secundario"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          /* el texto está visible: se puede copiar a mano */
        }
      }}
    >
      {done ? <Check aria-hidden="true" className="size-5" /> : <Copy aria-hidden="true" className="size-5" />}
      {done ? "Copiada" : "Copiar"}
    </Button>
  );
}

export function UsuariosView({ users, clinics, roles, currentUserId, clinicaInicial = "" }: Props) {
  const router = useRouter();
  const ids = { name: useId(), user: useId(), pass: useId(), clinic: useId() };
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [clinicId, setClinicId] = useState(clinicaInicial);
  const [perfil, setPerfil] = useState({ roleId: "", atiende: false });
  const { roleId, atiende } = perfil;
  const [cambiando, setCambiando] = useState<UserRow | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const aviso = useRef<HTMLDivElement>(null);
  // El aviso trae la contraseña y sale arriba: se lleva a la persona hasta él.
  useEffect(() => { if (notice) aviso.current?.scrollIntoView({ block: "start" }); }, [notice]);

  const clinicName = (id: string | null) => clinics.find((c) => c.id === id)?.name ?? "—";
  const roleName = (id: string | null) => roles.find((r) => r.id === id)?.name ?? "—";
  const rolTexto = (u: UserRow) => `${roleName(u.role_id)}${u.atiende && puedeAtender(roles.find((r) => r.id === u.role_id)?.code) ? " · atiende pacientes" : ""}`;
  const roleOptions = useMemo(() => roles.filter((r) => r.clinic_id === null || r.clinic_id === clinicId), [roles, clinicId]);
  const nivel = nivelDe(clinics.find((c) => c.id === clinicId)?.nivel);
  const porCrear = faltantes(nivel, users.filter((u) => u.clinic_id === clinicId).map((u) => roles.find((r) => r.id === u.role_id)?.code ?? ""));
  const usarSugerido = (s: Sugerido) => {
    const r = roles.find((x) => x.code === s.rol && x.clinic_id === null);
    if (r) setPerfil({ roleId: r.id, atiende: s.atiende && puedeAtender(s.rol) });
  };

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const next: Record<string, string> = {};
    const name = fullName.trim();
    if (name.length < 2) next.fullName = "Escribe el nombre completo (mínimo 2 letras).";
    const uErr = validateUsername(username.trim().toLowerCase());
    if (uErr) next.username = uErr;
    const pErr = validatePassword(password);
    if (pErr) next.password = `${pErr} Puedes usar «Generar».`;
    if (!isAdmin && !clinicId) next.clinicId = "Elige la clínica.";
    if (!isAdmin && !roleId) next.roleId = "Elige el rol.";
    setErrors(next);
    if (Object.keys(next).length) return;
    const user = username.trim().toLowerCase();
    setBusy(true);
    const res = await callUsuarios(
      isAdmin
        ? { action: "crear", fullName: name, username: user, password, isPlatformAdmin: true, clinicId: null, roleId: null }
        : { action: "crear", fullName: name, username: user, password, isPlatformAdmin: false, clinicId, roleId },
    );
    // El profesional, y quien «también atiende», quedan de una vez en la agenda.
    const codigo = roles.find((r) => r.id === roleId)?.code;
    let sinAgenda = "";
    if (res.ok && !isAdmin && (codigo === "profesional" || atiende)) {
      const r = res.userId ? await conRespuesta(setUserProfile({ userId: res.userId, roleId, atiende: true })) : null;
      if (!r?.ok) sinAgenda = " No pudimos ponerlo en la agenda: usa «Cambiar rol» en su fila para volver a intentarlo.";
    }
    setBusy(false);
    if (!res.ok) {
      if (res.field) setErrors({ [res.field]: res.error });
      setNotice({ tone: "peligro", text: res.error });
      return;
    }
    setNotice({ tone: "exito", text: `Usuario creado. Entrega estos datos a la persona; la contraseña no se vuelve a mostrar.${sinAgenda}`, credentials: { username: user, password } });
    setFullName("");
    setUsername("");
    setPassword("");
    setIsAdmin(false);
    setPerfil({ roleId: "", atiende: false });
    router.refresh();
  }

  async function reset(u: UserRow, pw: string): Promise<string | null> {
    setRowBusy(u.user_id);
    setNotice(null);
    const res = await callUsuarios({ action: "restablecer", userId: u.user_id, password: pw });
    setRowBusy(null);
    if (!res.ok) return res.error;
    setNotice({ tone: "exito", text: `Contraseña cambiada para ${u.full_name ?? u.username ?? "el usuario"}. Entrégasela; no se vuelve a mostrar.`, credentials: { username: u.username ?? "", password: pw } });
    return null;
  }

  async function deactivate(u: UserRow) {
    setRowBusy(u.user_id);
    setNotice(null);
    const res = await callUsuarios({ action: "desactivar", userId: u.user_id });
    setRowBusy(null);
    setConfirming(null);
    if (!res.ok) return setNotice({ tone: "peligro", text: res.error });
    setNotice({ tone: "exito", text: `Cuenta de ${u.full_name ?? u.username ?? "el usuario"} desactivada: ya no puede ingresar.` });
  }

  return (
    <div>
      <h1 className="text-3xl font-bold text-marino-900">Usuarios</h1>
      <p className="mt-1 text-tinta-suave" data-datos="">{users.length} {users.length === 1 ? "usuario" : "usuarios"}. Tú creas las cuentas y entregas el usuario y la contraseña.</p>

      <div ref={aviso} className="scroll-mt-32">
      {notice ? (
        <Alert tone={notice.tone} className="mt-5">
          <p>{notice.text}</p>
          {notice.credentials ? (
            <dl className="mt-3 grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-center sm:gap-x-3" data-datos="">
              {notice.credentials.username ? (
                <>
                  <dt className="font-semibold">Usuario</dt>
                  <dd className="font-mono text-lg">{notice.credentials.username}</dd>
                  <dd className="sm:justify-self-end"><CopyButton text={notice.credentials.username} label="Copiar usuario" /></dd>
                </>
              ) : null}
              <dt className="font-semibold">Contraseña</dt>
              <dd className="font-mono text-lg tracking-wide">{notice.credentials.password}</dd>
              <dd className="sm:justify-self-end"><CopyButton text={notice.credentials.password} label="Copiar contraseña" /></dd>
            </dl>
          ) : null}
        </Alert>
      ) : null}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <section aria-label="Lista de usuarios">
          {users.length === 0 ? (
            <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-8 text-center text-tinta-suave">Aún no hay usuarios. Crea el primero con el formulario.</p>
          ) : (
            <ul className="grid gap-3">
              {users.map((u) => (
                <li key={u.user_id} className="grid gap-3 rounded-lg border border-linea bg-superficie p-4">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                    <div className="min-w-0">
                      <p className="text-lg font-bold break-words text-tinta">{u.full_name ?? "—"}{u.user_id === currentUserId ? <span className="font-normal text-tinta-suave"> (tú)</span> : null}</p>
                      <p className="text-base break-all text-tinta-suave" data-datos="">{u.username ?? "Sin usuario"}</p>
                    </div>
                    <p className="text-base sm:text-right">{u.is_platform_admin ? <Badge tone="marino">Super administrador</Badge> : <><span className="block">{clinicName(u.clinic_id)}</span><span className="block text-tinta-suave">{rolTexto(u)}</span></>}</p>
                  </div>
                  <RowActions u={u} self={u.user_id === currentUserId} busy={rowBusy === u.user_id} confirming={confirming === u.user_id} setConfirming={setConfirming} onRol={u.is_platform_admin || !u.clinic_id ? undefined : () => { setNotice(null); setCambiando(u); }} onReset={reset} onDeactivate={deactivate} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="nuevo-usuario" className="rounded-lg border border-linea bg-superficie p-5 shadow-sm">
          <h2 id="nuevo-usuario" className="flex items-center gap-2 text-xl font-bold text-marino-900"><UserPlus aria-hidden="true" className="size-6" />Nuevo usuario</h2>
          <form onSubmit={create} noValidate className="mt-4 grid gap-4">
            <div>
              <Label htmlFor={ids.name}>Nombre completo</Label>
              <Input id={ids.name} value={fullName} autoComplete="off" onChange={(e) => setFullName(e.target.value)} invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? `${ids.name}-e` : undefined} disabled={busy} />
              <FieldError id={`${ids.name}-e`}>{errors.fullName}</FieldError>
            </div>
            <div>
              <Label htmlFor={ids.user}>Usuario</Label>
              <Input id={ids.user} value={username} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setUsername(e.target.value.toLowerCase())} invalid={Boolean(errors.username)} aria-describedby={`${ids.user}-h${errors.username ? ` ${ids.user}-e` : ""}`} disabled={busy} />
              <p id={`${ids.user}-h`} className="mt-1.5 text-sm text-tinta-suave" data-datos="">Minúsculas, números, punto y guion (3 a 30). {username.length >= 3 ? `Correo interno: ${usernameToEmail(username)}` : ""}</p>
              <FieldError id={`${ids.user}-e`}>{errors.username}</FieldError>
            </div>
            <div>
              <Label htmlFor={ids.pass}>Contraseña</Label>
              <div className="flex gap-2">
                <Input id={ids.pass} value={password} type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} className="font-mono" onChange={(e) => setPassword(e.target.value)} invalid={Boolean(errors.password)} aria-describedby={errors.password ? `${ids.pass}-e` : undefined} disabled={busy} />
                <Button variant="secundario" onClick={() => setPassword(generatePassword())} disabled={busy}><RefreshCw aria-hidden="true" className="size-5" />Generar</Button>
              </div>
              {password ? <div className="mt-2"><CopyButton text={password} label="Copiar contraseña" /></div> : null}
              <FieldError id={`${ids.pass}-e`}>{errors.password}</FieldError>
            </div>
            <label className="flex min-h-11 items-center gap-3 text-base font-semibold text-tinta">
              <input type="checkbox" checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)} disabled={busy} className="size-5 accent-marino-900" />
              Super administrador
            </label>
            {!isAdmin ? (
              <>
                <div>
                  <Label htmlFor={ids.clinic}>Clínica</Label>
                  <Select id={ids.clinic} value={clinicId} onChange={(e) => { setClinicId(e.target.value); setPerfil({ roleId: "", atiende: false }); }} invalid={Boolean(errors.clinicId)} aria-describedby={errors.clinicId ? `${ids.clinic}-e` : undefined} disabled={busy}>
                    <option value="">Elige una clínica…</option>
                    {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                  <FieldError id={`${ids.clinic}-e`}>{errors.clinicId}</FieldError>
                </div>
                {nivel && porCrear.length ? (
                  <div className="rounded-lg border border-linea bg-superficie-2 p-3">
                    <p className="text-base text-tinta"><strong>{nivel.nombre}.</strong> Te sugerimos crear:</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {porCrear.map((x) => <Button key={x.rol} variant="secundario" onClick={() => usarSugerido(x)} disabled={busy}>{x.nota}</Button>)}
                    </div>
                  </div>
                ) : null}
                {clinicId ? <ElegirPerfil roles={roleOptions} roleId={roleId} atiende={atiende} onCambio={setPerfil} error={errors.roleId} disabled={busy} /> : <p className="text-base text-tinta-suave">Al elegir la clínica verás los roles y qué puede hacer cada uno.</p>}
              </>
            ) : null}
            <Button type="submit" block loading={busy} loadingText="Creando…" className="min-h-12 text-lg">Crear usuario</Button>
          </form>
        </section>
      </div>
      {cambiando ? (
        <CambiarPerfil key={cambiando.user_id} usuario={{ ...cambiando, nombre: cambiando.full_name ?? cambiando.username ?? "este usuario" }} clinica={clinicName(cambiando.clinic_id)}
          roles={roles.filter((r) => r.clinic_id === null || r.clinic_id === cambiando.clinic_id)} onCerrar={() => setCambiando(null)}
          onGuardado={(text) => { setCambiando(null); setNotice({ tone: "exito", text }); router.refresh(); window.scrollTo({ top: 0 }); }} />
      ) : null}
    </div>
  );
}

function RowActions({ u, self, busy, confirming, setConfirming, onRol, onReset, onDeactivate }: { u: UserRow; self: boolean; busy: boolean; confirming: boolean; setConfirming: (id: string | null) => void; onRol?: () => void; onReset: (u: UserRow, clave: string) => Promise<string | null>; onDeactivate: (u: UserRow) => void }) {
  const id = useId();
  const [clave, setClave] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (clave !== null) {
    const guardar = async (e: React.FormEvent) => {
      e.preventDefault();
      const mal = validatePassword(clave);
      if (mal) return setError(mal);
      const r = await onReset(u, clave);
      setError(r);
      if (!r) setClave(null);
    };
    return (
      <form onSubmit={(e) => void guardar(e)} noValidate className="grid gap-3 rounded-lg border border-marino-300 bg-marino-50 p-3">
        <div>
          <Label htmlFor={id}>Contraseña nueva para {u.full_name ?? u.username}</Label>
          <div className="flex flex-wrap gap-2">
            <Input id={id} value={clave} type="text" autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} className="w-full max-w-72 font-mono" onChange={(e) => { setClave(e.target.value); setError(null); }} invalid={!!error} aria-describedby={error ? `${id}-e` : undefined} disabled={busy} />
            <Button variant="secundario" onClick={() => { setClave(generatePassword()); setError(null); }} disabled={busy}><RefreshCw aria-hidden="true" className="size-5" />Generar</Button>
          </div>
          <FieldError id={`${id}-e`}>{error}</FieldError>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy} loadingText="Guardando…">Guardar contraseña</Button>
          <Button variant="fantasma" onClick={() => { setClave(null); setError(null); }} disabled={busy}>Cancelar</Button>
        </div>
      </form>
    );
  }
  if (confirming) {
    return (
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirmar desactivación">
        <span className="text-sm font-semibold">¿Desactivar?</span>
        <Button variant="peligro" loading={busy} loadingText="Desactivando…" onClick={() => onDeactivate(u)}>Sí, desactivar</Button>
        <Button variant="fantasma" onClick={() => setConfirming(null)} disabled={busy}>Cancelar</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secundario" className="whitespace-nowrap" onClick={() => setClave("")} disabled={busy}><KeyRound aria-hidden="true" className="size-5" />Cambiar contraseña</Button>
      {onRol ? <Button variant="secundario" className="whitespace-nowrap" onClick={onRol} disabled={busy}><UserCog aria-hidden="true" className="size-5" />Cambiar rol</Button> : null}
      {!self ? <Button variant="fantasma" className="whitespace-nowrap" onClick={() => setConfirming(u.user_id)} disabled={busy}><UserX aria-hidden="true" className="size-5" />Desactivar</Button> : null}
    </div>
  );
}
