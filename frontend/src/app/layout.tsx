import type { Metadata } from "next";
import { Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "sonner";
import { Providers } from "./providers";
import { Wall } from "@/components/Wall";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Workless — Moteur de workflows",
  description: "Moteur d'automatisation et d'orchestration de workflows auto-hébergé",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      className={`dark ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <body className="antialiased" suppressHydrationWarning>
        <Wall />
        <div className="relative z-10 min-h-screen">
          <Providers>
            {children}
            <Toaster
              position="bottom-right"
              theme="dark"
              toastOptions={{
                style: {
                  background: "#0d0d11",
                  border: "1px solid rgba(255, 255, 255, 0.18)",
                  borderLeft: "2px solid #ffd400",
                  color: "#ffffff",
                  borderRadius: "3px",
                },
              }}
            />
          </Providers>
        </div>
      </body>
    </html>
  );
}
