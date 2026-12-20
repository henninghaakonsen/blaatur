import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { RegisterServiceWorker } from "@/components/register-sw";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Blåtur",
  description: "Hemmelig tur, felles trening",
  appleWebApp: { capable: true, title: "Blåtur", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#185b8b", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="nb" className={`${geist.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <RegisterServiceWorker />
        {children}
      </body>
    </html>
  );
}
