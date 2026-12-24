import { expect, it } from "vitest";
import { fechaHora } from "@/lib/rips/formato";
import { espaciosIguales } from "./espacios";

it("deja un solo tipo de espacio", () => {
  expect(espaciosIguales("11:40\u202fa.\u00a0m.")).toBe("11:40 a. m.");
  expect(fechaHora("2026-12-24T16:40:00Z")).not.toMatch(/[\u00a0\u202f]/);
});
