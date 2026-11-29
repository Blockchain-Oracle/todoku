"use client";

import { MotionConfig } from "motion/react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";
import { type ReactNode, useEffect } from "react";

/** The page colour per theme, for the browser's own bars (theme-color). */
const BAR = { light: "#f2efe9", dark: "#141413" } as const;

/**
 * Themes, and one rule for every animation built with Motion: when the device asks for reduced motion, things
 * appear in place instead of moving.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <ThemeColor />
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </NextThemesProvider>
  );
}

/**
 * The layout's theme-color follows the system setting; someone who picks Dark on a light phone would keep a light
 * status bar. Once the theme is known, every theme-color tag takes the theme actually shown.
 */
function ThemeColor() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (resolvedTheme !== "light" && resolvedTheme !== "dark") return;
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = BAR[resolvedTheme];
      meta.removeAttribute("media");
    }
  }, [resolvedTheme]);
  return null;
}
