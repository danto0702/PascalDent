import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfjs-dist se carga tal cual en Node (lectura del PDF de la resolución CUPS).
  serverExternalPackages: ["pdfjs-dist"],
  // Comprobantes y QR de cobro: hasta 3 MB por archivo (la acción los vuelve a validar byte a byte); el límite por defecto es 1 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
