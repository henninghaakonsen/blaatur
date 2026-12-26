import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import { Suspense } from "react";
import { BackTracker } from "@/components/back-link";
import { RegisterServiceWorker } from "@/components/register-sw";
import { startupImages } from "@/lib/startup-images";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Blåtur",
  description: "Hemmelig tur, felles trening",
  appleWebApp: { capable: true, title: "Blåtur", statusBarStyle: "default", startupImage: startupImages },
  // Next skriver bare den nye «mobile-web-app-capable». iOS bruker oppstartsbildene når Apples egen også er satt.
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nb" className={`${inter.variable} ${bricolage.variable} h-full antialiased`}>
      <body className="min-h-full">
        <RegisterServiceWorker />
        <Suspense fallback={null}><BackTracker /></Suspense>
        {children}
      </body>
    </html>
  );
}
