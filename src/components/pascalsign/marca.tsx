/** Logotipo de PascalSign (la flor de seis pétalos amarillos de su pantalla de carga) junto al nombre. */
export function FlorPascalSign({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="-112 -112 224 224" aria-hidden="true" className={className}>
      <g fill="#fdc303">
        <path id="petalo-pascalsign" d="M0,-8 C40,-34 44,-78 0,-108 C-44,-78 -40,-34 0,-8Z" />
        {[60, 120, 180, 240, 300].map((g) => <use key={g} href="#petalo-pascalsign" transform={`rotate(${g})`} />)}
      </g>
    </svg>
  );
}

/** «Firmado con PascalSign»: marca visible junto a los consentimientos firmados con este método. */
export function SelloPascalSign({ texto = "Firmado con PascalSign", className = "" }: { texto?: string; className?: string }) {
  return (
    <span className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border border-amarillo-500 bg-amarillo-50 px-3 text-sm font-semibold text-amarillo-900 ${className}`}>
      <FlorPascalSign className="size-4" />{texto}
    </span>
  );
}
