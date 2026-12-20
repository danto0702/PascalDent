import { FDI_LOWER, FDI_UPPER, toothKind, type ToothKind } from "@/lib/fdi";

const CELL = 30;
const MID_GAP = 14;
const PAD = 6;
const NUM_H = 18; // franja del número
const TOOTH_H = 36; // franja de la corona
const GAP_Y = 14; // plano oclusal entre arcadas
const ROW_H = NUM_H + TOOTH_H;
const WIDTH = PAD * 2 + CELL * 16 + MID_GAP;
const HEIGHT = ROW_H * 2 + GAP_Y + PAD * 2;

const SIZE: Record<ToothKind, { w: number; h: number }> = {
  molar: { w: 26, h: 24 },
  premolar: { w: 21, h: 24 },
  canino: { w: 18, h: 30 },
  incisivo: { w: 17, h: 28 },
};

function cellX(index: number): number {
  return PAD + index * CELL + (index >= 8 ? MID_GAP : 0);
}

export interface FdiGridProps {
  /** Piezas FDI que se resaltan en amarillo (p. ej. [11, 21]). */
  highlight?: readonly number[];
  className?: string;
  /** Si se da, la figura se anuncia a lectores de pantalla; si no, es decorativa. */
  title?: string;
}

export function FdiGrid({ highlight = [], className, title }: FdiGridProps) {
  const lit = new Set(highlight);
  const midX = PAD + CELL * 8 + MID_GAP / 2;
  const upperTop = PAD;
  const lowerTop = PAD + ROW_H + GAP_Y;
  const planeY = PAD + ROW_H + GAP_Y / 2;

  function arch(codes: readonly number[], top: number, upper: boolean) {
    return codes.map((code, i) => {
      const { w, h } = SIZE[toothKind(code)];
      const cx = cellX(i) + CELL / 2;
      // Las coronas se apoyan en el plano oclusal: las superiores cuelgan hacia él, las inferiores parten de él.
      const y = upper ? top + NUM_H + (TOOTH_H - h) : top;
      const on = lit.has(code);
      const numY = upper ? top + 12 : top + TOOTH_H + 13;
      return (
        <g key={code} data-fdi={code} data-on={on || undefined}>
          <rect
            x={cx - w / 2}
            y={y}
            width={w}
            height={h}
            rx={on ? 8 : 7}
            fill={on ? "#fdc303" : "none"}
            stroke={on ? "#fdc303" : "currentColor"}
            strokeWidth={on ? 2 : 1.25}
          />
          {kindDetail(toothKind(code), cx, y, w, h, on)}
          {on ? (
            <>
              <rect x={cx - 12} y={numY - 12} width={24} height={16} rx={5} fill="#fdc303" />
              <text x={cx} y={numY} textAnchor="middle" fontSize={11} fontWeight={700} fill="#023867" style={{ fontVariantNumeric: "tabular-nums" }}>
                {code}
              </text>
            </>
          ) : (
            <text x={cx} y={numY} textAnchor="middle" fontSize={11} fill="currentColor" style={{ fontVariantNumeric: "tabular-nums" }}>
              {code}
            </text>
          )}
        </g>
      );
    });
  }

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      fill="none"
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {/* Ejes: línea media y plano oclusal. */}
      <line x1={midX} y1={PAD} x2={midX} y2={HEIGHT - PAD} stroke="currentColor" strokeWidth={1} strokeDasharray="3 4" opacity={0.55} />
      <line x1={PAD} y1={planeY} x2={WIDTH - PAD} y2={planeY} stroke="currentColor" strokeWidth={1} strokeDasharray="3 4" opacity={0.55} />
      {arch(FDI_UPPER, upperTop, true)}
      {arch(FDI_LOWER, lowerTop, false)}
    </svg>
  );
}

function kindDetail(kind: ToothKind, cx: number, y: number, w: number, h: number, on: boolean) {
  const stroke = on ? "#023867" : "currentColor";
  const common = { stroke, strokeWidth: 1, opacity: on ? 0.8 : 0.7 } as const;
  if (kind === "molar") {
    // Cruz oclusal.
    return (
      <>
        <line x1={cx} y1={y + 7} x2={cx} y2={y + h - 7} {...common} />
        <line x1={cx - w / 2 + 7} y1={y + h / 2} x2={cx + w / 2 - 7} y2={y + h / 2} {...common} />
      </>
    );
  }
  if (kind === "premolar") {
    return <line x1={cx} y1={y + 7} x2={cx} y2={y + h - 7} {...common} />;
  }
  return null;
}
