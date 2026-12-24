"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { setUserProfile } from "@/app/admin/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { conRespuesta } from "@/lib/respuesta";
import { ElegirPerfil } from "./elegir-perfil";

interface Props {
  usuario: { user_id: string; nombre: string; role_id: string | null; atiende: boolean };
  clinica: string;
  roles: { id: string; code: string; name: string }[];
  onCerrar: () => void;
  onGuardado: (texto: string) => void;
}

/** Aviso de las citas que ya tenía quien deja de atender. */
export const avisoCitas = (n: number): string => (n === 0 ? "" : n === 1 ? " Tiene 1 cita pendiente en la agenda: pásala a otro profesional." : ` Tiene ${n} citas pendientes en la agenda: pásalas a otro profesional.`);

export function CambiarPerfil({ usuario, clinica, roles, onCerrar, onGuardado }: Props) {
  const id = useId();
  const caja = useRef<HTMLDialogElement>(null);
  const [v, setV] = useState({ roleId: usuario.role_id ?? "", atiende: usuario.atiende });
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const eraDeAgenda = usuario.atiende;
  const rol = roles.find((r) => r.id === v.roleId);
  const seguira = rol?.code === "profesional" || v.atiende;

  useEffect(() => { const d = caja.current; if (d && !d.open) d.showModal(); }, []);

  async function guardar() {
    if (!v.roleId) return setError("Elige un rol.");
    setGuardando(true);
    setError(null);
    const r = await conRespuesta(setUserProfile({ userId: usuario.user_id, roleId: v.roleId, atiende: v.atiende }));
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onGuardado(`${usuario.nombre} ahora es ${rol?.name ?? "otro rol"}${v.atiende ? " y atiende pacientes" : ""}.${avisoCitas(r.data?.citasFuturas ?? 0)}`);
  }

  return (
    <dialog ref={caja} aria-labelledby={`${id}-t`} onCancel={(e) => { e.preventDefault(); if (!guardando) onCerrar(); }}
      className="m-auto max-h-[92dvh] w-[min(34rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border border-linea-fuerte bg-superficie p-0 text-tinta shadow-lg backdrop:bg-marino-950/40 open:flex">
      <div className="flex items-start gap-2 border-b border-linea px-4 py-2.5">
        <div className="min-w-0 flex-1 py-1">
          <h2 id={`${id}-t`} className="text-xl font-bold text-marino-900">Cambiar el rol de {usuario.nombre}</h2>
          <p className="text-base text-tinta-suave">{clinica}</p>
        </div>
        <button type="button" onClick={onCerrar} disabled={guardando} aria-label="Cerrar" className="flex size-11 shrink-0 items-center justify-center rounded-lg text-marino-800 hover:bg-marino-50"><X aria-hidden="true" className="size-6" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <ElegirPerfil roles={roles} roleId={v.roleId} atiende={v.atiende} disabled={guardando}
          onCambio={(n) => setV({ ...n, atiende: n.roleId !== v.roleId ? n.roleId === usuario.role_id && usuario.atiende : n.atiende })} />
      </div>
      <div className="grid gap-3 border-t border-linea p-4">
        {eraDeAgenda && !seguira && rol ? <Alert tone="aviso">Dejará de recibir citas. Lo que ya hizo se conserva.</Alert> : null}
        {error ? <Alert tone="peligro">{error}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={guardar} loading={guardando} loadingText="Guardando…" className="min-h-12">Guardar rol</Button>
          <Button variant="fantasma" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
        </div>
      </div>
    </dialog>
  );
}
