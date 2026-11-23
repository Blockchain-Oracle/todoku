import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Suspense } from "react";

import { ThemeProvider } from "@/components/providers/theme-provider";
import { RefCapture } from "@/components/ref-capture";
import { TooltipProvider } from "@/components/ui/tooltip";

import "./globals.css";

/**
 * Payday Paper type (context/build/ui-revamp.md): Funnel Sans for everything you read and tap, Funnel Display for
 * headings and money, Geist Mono for ids, times, hashes and labels.
 */
const funnelSans = Funnel_Sans({ variable: "--font-funnel-sans", subsets: ["latin"] });
const funnelDisplay = Funnel_Display({ variable: "--font-funnel-display", subsets: ["latin"], weight: ["500", "600", "700"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
/** Italic accents in the landing hero only (FluxPay's serif). */
const instrumentSerif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["italic"] });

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
    { media: "(prefers-color-scheme: light)", color: "#f2efe9" },
    { media: "(prefers-color-scheme: dark)", color: "#141413" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${funnelSans.variable} ${funnelDisplay.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full antialiased`}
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
