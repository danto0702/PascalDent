import { ariaDiente, ariaSuperficie, claveCelda, colorEntrada, disposicionOdontograma, letraSuperficie, poligonosDeDiente, TAM_DIENTE, type CondicionOdonto, type Dentadura, type EntradaOdonto, type Superficie } from "@/lib/historia/odontograma";
import { Patrones, rellenoSuperficie, simboloDiente } from "./simbolos";

export interface SeleccionDiente {
  diente: number;
  /** null = diente completo. */
  superficie: Superficie | null;
}

export interface OdontogramaSvgProps {
  dentadura: Dentadura;
  estado: ReadonlyMap<string, EntradaOdonto>;
  condiciones: readonly CondicionOdonto[];
  seleccion?: SeleccionDiente | null;
  /** Sin esta función el dibujo es solo de lectura (impresión). */
  onSelect?: (s: SeleccionDiente) => void;
  /** 1 = 44 px por diente. */
  zoom?: number;
  prefijo?: string;
  className?: string;
}

const COLORES_PATRON = ["#B3261E", "#1B5FA8", "#475A6E", "#1D6A44"] as const;

/**
 * Odontograma en SVG con el lenguaje de la cuadrícula FDI: dos arcadas, número tabular sobre cada pieza,
 * línea media y plano oclusal punteados. El número de cada diente es un botón (diente completo) y cada superficie se toca por separado.
 */
export function OdontogramaSvg({ dentadura, estado, condiciones, seleccion, onSelect, zoom = 1, prefijo = "odo", className }: OdontogramaSvgProps) {
  const g = disposicionOdontograma(dentadura, TAM_DIENTE);
  const cond = new Map(condiciones.map((c) => [c.code, c]));
  const nombres = new Map(condiciones.map((c) => [c.code, c.nombre]));
  const interactivo = !!onSelect;
  const t = g.tam;

  return (
    <svg
      viewBox={`0 0 ${g.ancho} ${g.alto}`}
      width={g.ancho * zoom}
      height={g.alto * zoom}
      className={className}
      role={interactivo ? "group" : "img"}
      aria-label={interactivo ? `Odontograma, dentición ${dentadura}` : `Odontograma, dentición ${dentadura}. El detalle está en la lista de entradas.`}
      fill="none"
      style={{ maxWidth: "none" }}
    >
      <Patrones colores={COLORES_PATRON} prefijo={prefijo} />
      <line x1={g.lineaMediaX} y1={6} x2={g.lineaMediaX} y2={g.alto - 6} stroke="currentColor" strokeWidth={1} strokeDasharray="3 4" opacity={0.55} />
      <line x1={6} y1={g.planoOclusalY} x2={g.ancho - 6} y2={g.planoOclusalY} stroke="currentColor" strokeWidth={1} strokeDasharray="3 4" opacity={0.55} />

      {g.dientes.map((d) => {
        const sup = d.arcada === "sup";
        const completo = estado.get(claveCelda(d.diente, null));
        const cCompleto = completo ? cond.get(completo.condition_code) : undefined;
        const sel = seleccion?.diente === d.diente;
        const selTodo = sel && seleccion?.superficie === null;
        const ausente = completo && cCompleto?.simbolo === "barras";
        return (
          <g key={d.diente} data-fdi={d.diente} transform={`translate(${d.x} ${d.y})`}>
            <g opacity={ausente ? 0.45 : 1}>
              {poligonosDeDiente(d.diente, t).map((p) => {
                const e = estado.get(claveCelda(d.diente, p.superficie));
                const c = e ? cond.get(e.condition_code) : undefined;
                const color = e && c ? colorEntrada(e.tipo, c.color) : null;
                const rel = e && c && color ? rellenoSuperficie(c.simbolo, color, prefijo) : { fill: "#fff", stroke: "currentColor", strokeWidth: 1.25 };
                const activa = sel && seleccion?.superficie === p.superficie;
                return (
                  <polygon
                    key={p.superficie}
                    points={p.puntos}
                    fill={rel.fill}
                    stroke={rel.stroke}
                    strokeWidth={rel.strokeWidth}
                    strokeLinejoin="round"
                    data-superficie={p.superficie}
                    data-condicion={e?.condition_code}
                    {...(interactivo
                      ? {
                          role: "button",
                          tabIndex: -1,
                          "aria-label": ariaSuperficie(d.diente, p.superficie, e, nombres),
                          "aria-pressed": !!activa,
                          onClick: () => onSelect?.({ diente: d.diente, superficie: p.superficie }),
                          style: { cursor: "pointer" },
                        }
                      : {})}
                  />
                );
              })}
              <rect x={0} y={0} width={t} height={t} rx={9} stroke="currentColor" strokeWidth={1.25} fill="none" pointerEvents="none" />
            </g>
            {completo && cCompleto ? <g pointerEvents="none">{simboloDiente(cCompleto.simbolo, t, colorEntrada(completo.tipo, cCompleto.color), sup)}</g> : null}
            {sel ? <rect x={-2} y={-2} width={t + 4} height={t + 4} rx={11} stroke="#fdc303" strokeWidth={3.5} fill="none" pointerEvents="none" /> : null}
            {sel && seleccion?.superficie ? (
              <text x={t / 2} y={sup ? t + 14 : -4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#023867" pointerEvents="none">{letraSuperficie(d.diente, seleccion.superficie)}</text>
            ) : null}
            <g
              {...(interactivo
                ? {
                    role: "button",
                    tabIndex: 0,
                    "aria-label": ariaDiente(d.diente, estado, nombres),
                    "aria-pressed": !!selTodo,
                    onClick: () => onSelect?.({ diente: d.diente, superficie: null }),
                    onKeyDown: (ev: React.KeyboardEvent) => {
                      if (ev.key === "Enter" || ev.key === " ") {
                        ev.preventDefault();
                        onSelect?.({ diente: d.diente, superficie: null });
                      }
                    },
                    style: { cursor: "pointer" },
                  }
                : {})}
            >
              <rect x={0} y={sup ? -26 : t + 2} width={t} height={24} rx={6} fill={selTodo ? "#fdc303" : "transparent"} />
              <text x={t / 2} y={sup ? -9 : t + 19} textAnchor="middle" fontSize={14} fontWeight={sel ? 700 : 400} fill={selTodo ? "#023867" : "currentColor"} style={{ fontVariantNumeric: "tabular-nums" }}>
                {d.diente}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}
