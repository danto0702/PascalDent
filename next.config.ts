import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfjs-dist se carga tal cual en Node (lectura del PDF de la resolución CUPS).
  serverExternalPackages: ["pdfjs-dist"],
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
