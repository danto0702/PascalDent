/**
 * Solo navegador. Las fotos de la cámara pesan varios MB: se reducen a JPEG de hasta 1600 px por el lado largo antes de subirlas
 * como comprobante (el servidor admite hasta 3 MB y vuelve a validar el contenido). Si algo falla, se devuelve el archivo original.
 */
export async function reducirFoto(archivo: File, ladoMax = 1600, calidad = 0.82): Promise<File> {
  if (!archivo.type.startsWith("image/") || archivo.size <= 600 * 1024) return archivo;
  try {
    const bmp = await createImageBitmap(archivo);
    const escala = Math.min(1, ladoMax / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * escala));
    canvas.height = Math.max(1, Math.round(bmp.height * escala));
    const ctx = canvas.getContext("2d");
    if (!ctx) return archivo;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", calidad));
    return blob && blob.size < archivo.size ? new File([blob], "comprobante.jpg", { type: "image/jpeg" }) : archivo;
  } catch {
    return archivo;
  }
}
