import type { ReactNode } from "react";

/** Símbolos de diente completo del catálogo, dibujados dentro de un recuadro de lado `t` (sin pointer-events). */
export function simboloDiente(simbolo: string, t: number, color: string, superior: boolean): ReactNode {
  const c = t / 2;
  const p = { stroke: color, strokeWidth: 3, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  switch (simbolo) {
    case "circulo":
      return <circle cx={c} cy={c} r={t / 2 - 2} {...p} />;
    case "raiz": // endodoncia: conducto
      return <path d={`M${c} 5 L${c} ${t - 5} M${c - 6} ${t - 5} L${c + 6} ${t - 5}`} {...p} />;
    case "puente":
      return <path d={`M2 ${c} L${t - 2} ${c} M2 ${c - 7} L2 ${c + 7} M${t - 2} ${c - 7} L${t - 2} ${c + 7}`} {...p} />;
    case "tornillo":
      return <path d={`M${c - 7} 8 L${c + 7} 13 M${c - 7} 17 L${c + 7} 22 M${c - 7} 26 L${c + 7} 31 M${c} 5 L${c} ${t - 5}`} {...p} strokeWidth={2.25} />;
    case "ancla":
      return <text x={c} y={c + 6} textAnchor="middle" fontSize={17} fontWeight={800} fill={color} stroke="none">Rt</text>;
    case "barras": // ausente
      return <path d={`M5 ${c - 6} L${t - 5} ${c - 6} M5 ${c + 6} L${t - 5} ${c + 6}`} {...p} />;
    case "equis": // extracción indicada
      return <path d={`M5 5 L${t - 5} ${t - 5} M${t - 5} 5 L5 ${t - 5}`} {...p} strokeWidth={3.5} />;
    case "zigzag": // fractura
      return <path d={`M4 ${c + 4} L${c - 8} ${c - 6} L${c} ${c + 6} L${c + 8} ${c - 6} L${t - 4} ${c + 4}`} {...p} />;
    case "ondas": // movilidad
      return <path d={`M4 ${c} Q${c / 2 + 2} ${c - 10} ${c} ${c} T${t - 4} ${c}`} {...p} />;
    case "resto":
      return <text x={c} y={c + 6} textAnchor="middle" fontSize={17} fontWeight={800} fill={color} stroke="none">RR</text>;
    case "flecha": // erupción
      return superior ? <path d={`M${c} 6 L${c} ${t - 6} M${c - 7} ${t - 14} L${c} ${t - 6} L${c + 7} ${t - 14}`} {...p} /> : <path d={`M${c} ${t - 6} L${c} 6 M${c - 7} 14 L${c} 6 L${c + 7} 14`} {...p} />;
    case "mas": // supernumerario
      return <path d={`M${c} 8 L${c} ${t - 8} M8 ${c} L${t - 8} ${c}`} {...p} />;
    case "check":
      return <path d={`M${c - 11} ${c} L${c - 3} ${c + 8} L${c + 11} ${c - 9}`} {...p} />;
    default:
      return null;
  }
}

/** Patrones (rayas y puntos) por color; el relleno sólido no necesita patrón. */
export function Patrones({ colores, prefijo }: { colores: readonly string[]; prefijo: string }) {
  return (
    <defs>
      {colores.map((col) => {
        const id = col.replace("#", "");
        return (
          <g key={col}>
            <pattern id={`${prefijo}-rayas-${id}`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={6} height={6} fill="#fff" />
              <line x1={0} y1={0} x2={0} y2={6} stroke={col} strokeWidth={3.2} />
            </pattern>
            <pattern id={`${prefijo}-puntos-${id}`} width={7} height={7} patternUnits="userSpaceOnUse">
              <rect width={7} height={7} fill="#fff" />
              <circle cx={3.5} cy={3.5} r={2} fill={col} />
            </pattern>
          </g>
        );
      })}
    </defs>
  );
}

/** Relleno de una superficie según el símbolo de su condición. */
export function rellenoSuperficie(simbolo: string, color: string, prefijo: string): { fill: string; stroke: string; strokeWidth: number } {
  const id = color.replace("#", "");
  switch (simbolo) {
    case "rayas": return { fill: `url(#${prefijo}-rayas-${id})`, stroke: color, strokeWidth: 1.5 };
    case "puntos": return { fill: `url(#${prefijo}-puntos-${id})`, stroke: color, strokeWidth: 1.5 };
    case "borde": return { fill: "#fff", stroke: color, strokeWidth: 3.5 };
    default: return { fill: color, stroke: color, strokeWidth: 1.5 };
  }
}
