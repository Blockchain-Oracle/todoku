import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";

import { ThemeProvider } from "@/components/providers/theme-provider";
import { RefCapture } from "@/components/ref-capture";
import { TooltipProvider } from "@/components/ui/tooltip";

import "./globals.css";

/** Geist for interface text, Geist Mono for ids and hashes, Bricolage Grotesque only for big numbers and headings. */
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], weight: ["600", "700", "800"] });

export const metadata: Metadata = {
  title: { default: "Todoku", template: "%s · Todoku" },
  description: "Pay airtime, data, electricity and TV with QIE. If it doesn't arrive, your money comes back on its own.",
  icons: { icon: "/favicon.ico" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${bricolage.variable} h-full antialiased`}
    >
      <body className="min-h-dvh flex flex-col">
        <ThemeProvider>
          <TooltipProvider>{children}</TooltipProvider>
          {/* Invite links work on any page; read in the browser only. */}
          <Suspense fallback={null}>
            <RefCapture />
          </Suspense>
        </ThemeProvider>
      </body>
    </html>
  );
}
