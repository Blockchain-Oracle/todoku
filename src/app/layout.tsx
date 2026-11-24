import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans, Geist_Mono } from "next/font/google";
import { Suspense } from "react";

import { ThemeProvider } from "@/components/providers/theme-provider";
import { clientEnv } from "@/config/env";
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

export const metadata: Metadata = {
  // Link previews (receipts, pay links, the landing) need absolute image URLs on the real site, not localhost.
  metadataBase: new URL(clientEnv.NEXT_PUBLIC_APP_URL),
  title: { default: "Todoku", template: "%s · Todoku" },
  description: "Pay airtime, data, electricity and TV with QIE. If it doesn’t arrive, your money comes back on its own.",
  // favicon.ico, icon.png and apple-icon.png in this folder become the site icons (also what favicon lookups find).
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
      className={`${funnelSans.variable} ${funnelDisplay.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-dvh flex flex-col">
        {/* The first thing a keyboard reaches: straight past the header to the page. */}
        <a
          href="#main"
          className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-[100] focus-visible:rounded-full focus-visible:bg-primary focus-visible:px-5 focus-visible:py-3 focus-visible:text-sm focus-visible:font-semibold focus-visible:text-primary-foreground"
        >
          Skip to content
        </a>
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
