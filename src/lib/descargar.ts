/** Descarga un archivo generado en el navegador (nada sale al servidor). */
export function descargarArchivo(contenido: Uint8Array | string, nombre: string, tipo: string): void {
  const blob = new Blob([contenido as BlobPart], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
