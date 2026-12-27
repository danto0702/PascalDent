import { describe, expect, it } from "vitest";
import { ajustarAIntervalo, distribuirCarriles, estaEnHorario, generarFilas, huecosFueraDeHorario, minutoInicial, minutosDesdePosicion, pasoTactil, posicionBloque, pxPorMinuto, pxPorMinutoTactil, rangoVisible, tramosDelDia, unirTramos } from "./grilla";
import type { TramoHorario } from "./tipos";

const t = (dia: number, ini: string, fin: string, prof: string | null = null, sede: string | null = null): TramoHorario => ({ professional_id: prof, branch_id: sede, dia_semana: dia, hora_inicio: ini, hora_fin: fin });
const DEFECTO = [1, 2, 3, 4, 5].map((d) => t(d, "08:00:00", "18:00:00")).concat(t(6, "08:00:00", "12:00:00"));

describe("horario por defecto: lunes a viernes 8–18 y sábado 8–12", () => {
  it("lunes", () => expect(tramosDelDia(DEFECTO, { diaSemana: 1 })).toEqual([{ inicio: 480, fin: 1080 }]));
  it("sábado", () => expect(tramosDelDia(DEFECTO, { diaSemana: 6 })).toEqual([{ inicio: 480, fin: 720 }]));
  it("domingo cerrado", () => expect(tramosDelDia(DEFECTO, { diaSemana: 7 })).toEqual([]));
});

describe("prioridad de horarios", () => {
  const h = [...DEFECTO, t(1, "09:00", "13:00", "p1"), t(1, "15:00", "19:00", "p1"), t(2, "08:00", "12:00", null, "sedeA")];
  it("el profesional con horario propio usa solo el suyo (con almuerzo)", () => {
    expect(tramosDelDia(h, { diaSemana: 1, profesionalId: "p1" })).toEqual([{ inicio: 540, fin: 780 }, { inicio: 900, fin: 1140 }]);
  });
  it("y los días que no aparecen en su horario están cerrados para él", () => {
    expect(tramosDelDia(h, { diaSemana: 3, profesionalId: "p1" })).toEqual([]);
  });
  it("otro profesional usa el general", () => {
    expect(tramosDelDia(h, { diaSemana: 1, profesionalId: "p2" })).toEqual([{ inicio: 480, fin: 1080 }]);
  });
  it("la sede con horario propio prevalece sobre el general", () => {
    expect(tramosDelDia(h, { diaSemana: 2, sedeId: "sedeA" })).toEqual([{ inicio: 480, fin: 720 }]);
    expect(tramosDelDia(h, { diaSemana: 2, sedeId: "sedeB" })).toEqual([{ inicio: 480, fin: 1080 }]);
  });
  it("une tramos que se cruzan", () => {
    expect(unirTramos([{ inicio: 480, fin: 600 }, { inicio: 600, fin: 700 }, { inicio: 800, fin: 900 }])).toEqual([{ inicio: 480, fin: 700 }, { inicio: 800, fin: 900 }]);
  });
});

describe("rango y filas de la grilla", () => {
  it("sin horarios usa 8:00 a 18:00", () => expect(rangoVisible([])).toEqual({ inicio: 480, fin: 1080 }));
  it("redondea a horas en punto", () => expect(rangoVisible([{ inicio: 495, fin: 1030 }])).toEqual({ inicio: 480, fin: 1080 }));
  it("incluye citas fuera de horario", () => expect(rangoVisible([{ inicio: 480, fin: 1080 }], [{ inicio: 420, fin: 450 }, { inicio: 1100, fin: 1140 }])).toEqual({ inicio: 420, fin: 1140 }));

  it("filas según el intervalo configurado", () => {
    const r = { inicio: 480, fin: 600 };
    expect(generarFilas(r, 30)).toEqual([480, 510, 540, 570]);
    expect(generarFilas(r, 15)).toHaveLength(8);
    expect(generarFilas(r, 5)).toHaveLength(24);
    expect(generarFilas(r, 20)).toEqual([480, 500, 520, 540, 560, 580]);
  });
  it("la jornada de 8 a 18 cada 15 minutos tiene 40 filas", () => expect(generarFilas({ inicio: 480, fin: 1080 }, 15)).toHaveLength(40));

  it("alto de fila legible en cualquier intervalo (≥ 28 px)", () => {
    for (const i of [5, 10, 15, 20, 30]) expect(pxPorMinuto(i) * i).toBeGreaterThanOrEqual(28);
  });
  it("posición y alto de una cita", () => {
    const px = pxPorMinuto(30); // 1.5
    expect(posicionBloque(9 * 60, 9 * 60 + 40, { inicio: 480, fin: 1080 }, px)).toEqual({ top: 90, height: 60 });
  });
  it("una cita que se sale del rango se recorta", () => {
    expect(posicionBloque(400, 500, { inicio: 480, fin: 1080 }, 2)).toEqual({ top: 0, height: 40 });
  });
  it("ajusta a la grilla y convierte posición en hora", () => {
    expect(ajustarAIntervalo(487, 15)).toBe(480);
    expect(ajustarAIntervalo(493, 15)).toBe(495);
    expect(minutosDesdePosicion(90, { inicio: 480, fin: 1080 }, 1.5)).toBe(540);
  });
  it("fuera de horario", () => {
    const tr = [{ inicio: 480, fin: 720 }, { inicio: 840, fin: 1080 }];
    expect(estaEnHorario(480, tr)).toBe(true);
    expect(estaEnHorario(720, tr)).toBe(false);
    expect(huecosFueraDeHorario({ inicio: 420, fin: 1140 }, tr)).toEqual([{ inicio: 420, fin: 480 }, { inicio: 720, fin: 840 }, { inicio: 1080, fin: 1140 }]);
  });
});

describe("carriles para sobrecupos", () => {
  it("citas sin cruce usan un solo carril", () => {
    const r = distribuirCarriles([{ inicio: 540, fin: 570 }, { inicio: 570, fin: 600 }]);
    expect(r.map((x) => [x.carril, x.carriles])).toEqual([[0, 1], [0, 1]]);
  });
  it("dos citas cruzadas van lado a lado", () => {
    const r = distribuirCarriles([{ inicio: 540, fin: 600 }, { inicio: 555, fin: 585 }]);
    expect(r.map((x) => [x.carril, x.carriles])).toEqual([[0, 2], [1, 2]]);
  });
  it("un grupo no afecta al siguiente", () => {
    const r = distribuirCarriles([{ inicio: 540, fin: 600 }, { inicio: 560, fin: 580 }, { inicio: 700, fin: 730 }]);
    expect(r.map((x) => x.carriles)).toEqual([2, 2, 1]);
  });
  it("tres cruzadas necesitan tres carriles", () => {
    const r = distribuirCarriles([{ inicio: 540, fin: 600 }, { inicio: 541, fin: 600 }, { inicio: 542, fin: 600 }]);
    expect(r.every((x) => x.carriles === 3)).toBe(true);
  });
});

describe("agenda con el dedo", () => {
  it("cada espacio mide 44 px o más y cae en la hora", () => {
    for (const i of [5, 10, 15, 20, 30, 60]) {
      expect(pasoTactil(i) * pxPorMinutoTactil(i), `intervalo ${i}`).toBeGreaterThanOrEqual(43.99);
      expect(60 % pasoTactil(i), `intervalo ${i}`).toBe(0);
      expect(pasoTactil(i) % i).toBe(0);
    }
    expect([pasoTactil(5), pasoTactil(10), pasoTactil(15), pasoTactil(30)]).toEqual([15, 20, 15, 30]);
  });
  const dia = [{ inicio: 480, fin: 520 }, { inicio: 600, fin: 660 }, { inicio: 960, fin: 990 }];
  it("abre con una cita a la vista", () => {
    expect(minutoInicial(dia, null, 150)).toBe(470); // otro día: la primera
    expect(minutoInicial(dia, 620, 150)).toBe(590); // en curso
    expect(minutoInicial(dia, 560, 150)).toBe(550); // la que sigue y la hora actual caben juntas
    expect(minutoInicial(dia, 700, 150)).toBe(950); // la que sigue está lejos
    expect(minutoInicial(dia, 1100, 150)).toBe(950); // ya no quedan: la última
    expect(minutoInicial([], 700, 150)).toBe(640);
    expect(minutoInicial([], null, 150)).toBe(0);
  });
});
