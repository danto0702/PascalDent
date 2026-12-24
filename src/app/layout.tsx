import type { Metadata, Viewport } from "next";
import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/600.css";
import "@fontsource/atkinson-hyperlegible-next/700.css";
import { AvisoCookies } from "@/components/legal/aviso-cookies";
import { RegisterServiceWorker } from "@/components/register-sw";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://pascaldent.pascalia.lat"),
  title: { default: "PascalDent", template: "%s · PascalDent" },
  description: "Gestión para consultorios odontológicos",
  applicationName: "PascalDent",
  appleWebApp: { capable: true, title: "PascalDent", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#023867" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {/* El navegador puede avisar que se puede instalar antes de que cargue la aplicación: se guarda para el botón. */}
        <script dangerouslySetInnerHTML={{ __html: 'addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__pdInstalar=e},{once:true})' }} />
        {children}
        <AvisoCookies />
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
