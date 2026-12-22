import { beforeEach, describe, expect, it, vi } from "vitest";

// Con la feature apagada (contextoRips = null) o sin ser administrador, las Server Actions no llegan a la base.
const contextoRips = vi.fn();
vi.mock("@/lib/rips/data.server", () => ({ contextoRips: () => contextoRips() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const getSessionState = vi.fn();
vi.mock("@/lib/auth.server", () => ({ getSessionState: () => getSessionState() }));

import { guardarCodigoSede, guardarDocumentoProfesional, guardarFacturador } from "@/app/(app)/configuracion/rips/actions";
import { cargarLoteRips } from "@/app/admin/rips/actions";

const ID = "00000000-0000-0000-0000-000000000001";
const desde = vi.fn();
const rpc = vi.fn();
const llamadas = () => [guardarFacturador({ nit: "900000000" }), guardarCodigoSede(ID, "000000000001"), guardarDocumentoProfesional(ID, "CC", "12345")];

describe("RIPS en el servidor", () => {
  beforeEach(() => vi.clearAllMocks());

  it("feature apagada: se rechaza", async () => {
    contextoRips.mockResolvedValue(null);
    for (const r of await Promise.all(llamadas())) expect(r).toMatchObject({ ok: false, error: expect.stringContaining("RIPS no está activo") });
  });
  it("sin ser dueño o administrador: se rechaza sin consultar", async () => {
    contextoRips.mockResolvedValue({ admin: false, clinicId: ID, supabase: { from: desde } });
    for (const r of await Promise.all(llamadas())) expect(r.ok).toBe(false);
    expect(desde).not.toHaveBeenCalled();
  });
  it("las tablas de referencia solo las carga el super administrador", async () => {
    getSessionState.mockResolvedValue({ profile: { is_platform_admin: false }, supabase: { rpc } });
    const r = await cargarLoteRips({ tabla: "Pais", carga: ID, filas: [{ codigo: "001", nombre: "Ficticio" }], final: true, archivo: "a.csv", total: 1 });
    expect(r.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});
