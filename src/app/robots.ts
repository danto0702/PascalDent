import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: ["/$", "/recorrido", "/instalar", "/legal", "/_next/", "/ayuda/*.webp", "/brand/"], disallow: "/" }, sitemap: "https://pascaldent.pascalia.lat/sitemap.xml" };
}
