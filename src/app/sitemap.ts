import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/recorrido", "/instalar"].map((r) => ({ url: `https://pascaldent.pascalia.lat${r}` }));
}
