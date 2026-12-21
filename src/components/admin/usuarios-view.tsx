"use client";

import { Check, Copy, KeyRound, RefreshCw, UserPlus, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { callUsuarios } from "@/lib/usuarios-client";
import { generatePassword, usernameToEmail, validatePassword, validateUsername } from "@/lib/usuarios";

interface UserRow { user_id: string; full_name: string | null; username: string | null; is_platform_admin: boolean; clinic_id: string | null; role_id: string | null }
interface RoleRow { id: string; clinic_id: string | null; name: string }
interface Props { users: UserRow[]; clinics: { id: string; name: string }[]; roles: RoleRow[]; currentUserId: string }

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

export function UsuariosView({ users, clinics, roles, currentUserId }: Props) {
  const router = useRouter();
  const ids = { name: useId(), user: useId(), pass: useId(), clinic: useId(), role: useId() };
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [clinicId, setClinicId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const clinicName = (id: string | null) => clinics.find((c) => c.id === id)?.name ?? "—";
  const roleName = (id: string | null) => roles.find((r) => r.id === id)?.name ?? "—";
  const roleOptions = useMemo(() => roles.filter((r) => r.clinic_id === null || r.clinic_id === clinicId), [roles, clinicId]);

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
    setBusy(false);
    if (!res.ok) {
      if (res.field) setErrors({ [res.field]: res.error });
      setNotice({ tone: "peligro", text: res.error });
      return;
    }
    setNotice({ tone: "exito", text: `Usuario creado. Entrega estos datos a la persona; la contraseña no se vuelve a mostrar.`, credentials: { username: user, password } });
    setFullName("");
    setUsername("");
    setPassword("");
    setIsAdmin(false);
    setClinicId("");
    setRoleId("");
    router.refresh();
  }

  async function reset(u: UserRow) {
    const pw = generatePassword();
    setRowBusy(u.user_id);
    setNotice(null);
    const res = await callUsuarios({ action: "restablecer", userId: u.user_id, password: pw });
    setRowBusy(null);
    if (!res.ok) return setNotice({ tone: "peligro", text: res.error });
    setNotice({ tone: "exito", text: `Contraseña restablecida para ${u.full_name ?? u.username ?? "el usuario"}. Entrégasela; no se vuelve a mostrar.`, credentials: { username: u.username ?? "", password: pw } });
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

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <section aria-label="Lista de usuarios">
          {users.length === 0 ? (
            <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-8 text-center text-tinta-suave">Aún no hay usuarios. Crea el primero con el formulario.</p>
          ) : (
            <>
              <div className="hidden overflow-hidden rounded-lg border border-linea bg-superficie md:block">
                <table className="w-full text-left text-base">
                  <caption className="sr-only">Usuarios de la plataforma</caption>
                  <thead className="bg-superficie-2 text-sm text-tinta-suave">
                    <tr>
                      {["Nombre", "Usuario", "Clínica", "Rol"].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}
                      <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-linea">
                    {users.map((u) => (
                      <tr key={u.user_id}>
                        <td className="px-4 py-3 font-semibold text-tinta">{u.full_name ?? "—"}</td>
                        <td className="px-4 py-3" data-datos="">{u.username ?? <span className="text-tinta-suave">—</span>}</td>
                        <td className="px-4 py-3">{u.is_platform_admin ? <Badge tone="marino">Super administrador</Badge> : clinicName(u.clinic_id)}</td>
                        <td className="px-4 py-3">{u.is_platform_admin ? "—" : roleName(u.role_id)}</td>
                        <td className="px-4 py-3">
                          <RowActions u={u} self={u.user_id === currentUserId} busy={rowBusy === u.user_id} confirming={confirming === u.user_id} setConfirming={setConfirming} onReset={reset} onDeactivate={deactivate} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="grid gap-3 md:hidden">
                {users.map((u) => (
                  <li key={u.user_id} className="rounded-lg border border-linea bg-superficie p-4">
                    <p className="text-lg font-bold text-tinta">{u.full_name ?? "—"}</p>
                    <p className="text-sm text-tinta-suave" data-datos="">{u.username ?? "Sin usuario"}</p>
                    <p className="mt-2 text-base">{u.is_platform_admin ? <Badge tone="marino">Super administrador</Badge> : `${clinicName(u.clinic_id)} · ${roleName(u.role_id)}`}</p>
                    <div className="mt-2">
                      <RowActions u={u} self={u.user_id === currentUserId} busy={rowBusy === u.user_id} confirming={confirming === u.user_id} setConfirming={setConfirming} onReset={reset} onDeactivate={deactivate} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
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
                  <Select id={ids.clinic} value={clinicId} onChange={(e) => { setClinicId(e.target.value); setRoleId(""); }} invalid={Boolean(errors.clinicId)} aria-describedby={errors.clinicId ? `${ids.clinic}-e` : undefined} disabled={busy}>
                    <option value="">Elige una clínica…</option>
                    {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                  <FieldError id={`${ids.clinic}-e`}>{errors.clinicId}</FieldError>
                </div>
                <div>
                  <Label htmlFor={ids.role}>Rol</Label>
                  <Select id={ids.role} value={roleId} onChange={(e) => setRoleId(e.target.value)} invalid={Boolean(errors.roleId)} aria-describedby={errors.roleId ? `${ids.role}-e` : undefined} disabled={busy || !clinicId}>
                    <option value="">{clinicId ? "Elige un rol…" : "Primero elige la clínica"}</option>
                    {roleOptions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </Select>
                  <FieldError id={`${ids.role}-e`}>{errors.roleId}</FieldError>
                </div>
              </>
            ) : null}
            <Button type="submit" block loading={busy} loadingText="Creando…" className="min-h-12 text-lg">Crear usuario</Button>
          </form>
        </section>
      </div>
    </div>
  );
}

function RowActions({ u, self, busy, confirming, setConfirming, onReset, onDeactivate }: { u: UserRow; self: boolean; busy: boolean; confirming: boolean; setConfirming: (id: string | null) => void; onReset: (u: UserRow) => void; onDeactivate: (u: UserRow) => void }) {
  if (confirming) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-2" role="group" aria-label="Confirmar desactivación">
        <span className="text-sm font-semibold">¿Desactivar?</span>
        <Button variant="peligro" loading={busy} loadingText="Desactivando…" onClick={() => onDeactivate(u)}>Sí, desactivar</Button>
        <Button variant="fantasma" onClick={() => setConfirming(null)} disabled={busy}>Cancelar</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap justify-end gap-x-2 gap-y-1">
      <Button variant="secundario" className="whitespace-nowrap" loading={busy} loadingText="Restableciendo…" onClick={() => onReset(u)}><KeyRound aria-hidden="true" className="size-5" />Restablecer contraseña</Button>
      {!self ? <Button variant="fantasma" className="whitespace-nowrap" onClick={() => setConfirming(u.user_id)} disabled={busy}><UserX aria-hidden="true" className="size-5" />Desactivar</Button> : null}
    </div>
  );
}
