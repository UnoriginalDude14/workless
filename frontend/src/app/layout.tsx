import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "sonner";
import { Providers } from "./providers";
import { Wall } from "@/components/Wall";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Workless — Workflow Engine",
  description: "Open-source workflow automation engine",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className="dark">
      <body className={`${inter.className} antialiased`}>
        <Providers>
          {/* the wall belongs to the product, not to a page: one canvas, every tab */}
          <Wall />
          {children}
          {/* bottom-right: a toast must never sit on top of a save button */}
          <Toaster position="bottom-right" richColors />
        </Providers>
      </body>
    </html>
  );
}
