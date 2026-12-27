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
    <html lang="es-CO" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        {/* El navegador puede avisar que se puede instalar antes de que cargue la aplicación: se guarda para el botón. Y se decide antes de pintar si se invita a instalarla. */}
        <script dangerouslySetInnerHTML={{ __html: 'addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__pdInstalar=e},{once:true});try{if(!matchMedia("(display-mode: standalone)").matches&&!navigator.standalone&&!(Date.now()-Number(localStorage.getItem("pascaldent-instalar-despues")||0)<2592e6))document.documentElement.dataset.instalar=""}catch(e){}' }} />
        {children}
        <AvisoCookies />
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
