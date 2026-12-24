const PETALO = "M0,-8 C40,-34 44,-78 0,-108 C-44,-78 -40,-34 0,-8Z";
const GIROS = [0, 60, 120, 180, 240, 300];

/** La flor de PascalIA, sonriendo. `vuelta` cuenta las respuestas: cada una mueve los pétalos un puesto. */
export function Flor({ vuelta = 0, className }: { vuelta?: number; className?: string }) {
  return (
    <svg viewBox="-112 -112 224 224" aria-hidden="true" className={className}>
      <g className="flor-petalos" style={{ transform: `rotate(${vuelta * 60}deg)` }}>
        {GIROS.map((g) => (
          <g key={g} transform={`rotate(${g})`}>
            <path d={PETALO} fill="#FFC107" fillOpacity="0.94" />
            <circle cy="-78" r="7" fill="#fff" />
          </g>
        ))}
      </g>
      <circle r="51" fill="#FFF8E1" />
      <g fill="#023867">
        <ellipse cx="-17" cy="-8" rx="6" ry="8" />
        <ellipse cx="17" cy="-8" rx="6" ry="8" />
      </g>
      <g fill="#FF9E80" fillOpacity="0.75">
        <circle cx="-32" cy="10" r="7" />
        <circle cx="32" cy="10" r="7" />
      </g>
      <path d="M-19,13 Q0,35 19,13" fill="none" stroke="#023867" strokeWidth="6.5" strokeLinecap="round" />
    </svg>
  );
}
