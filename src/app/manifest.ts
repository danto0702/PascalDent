import type { MetadataRoute } from "next";

/** `id` fija la identidad de la aplicación instalada: no se debe cambiar aunque cambie start_url. */
export default function manifest(): MetadataRoute.Manifest {
  const icons = [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }];
  return {
    id: "/",
    name: "PascalDent",
    short_name: "PascalDent",
    description: "Agenda, historia clínica, presupuestos y caja de tu consultorio odontológico.",
    lang: "es-CO",
    dir: "ltr",
    start_url: "/?app=1",
    scope: "/",
    display: "standalone",
    background_color: "#fbfaf7",
    theme_color: "#023867",
    categories: ["medical", "business", "productivity"],
    icons: [
      ...icons,
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Agenda", url: "/agenda", icons },
      { name: "Pacientes", url: "/pacientes", icons },
      { name: "Caja", url: "/caja", icons },
    ],
    // El navegador las muestra en la ventana de instalar.
    screenshots: [
      ...["agenda", "odontograma", "cuenta", "inicio"].map((id) => ({ src: `/ayuda/${id}-m.webp`, sizes: "780x1560", type: "image/webp", form_factor: "narrow" as const })),
      ...["inicio", "agenda", "odontograma"].map((id) => ({ src: `/ayuda/${id}-d.webp`, sizes: "1800x1125", type: "image/webp", form_factor: "wide" as const })),
    ],
  };
}
