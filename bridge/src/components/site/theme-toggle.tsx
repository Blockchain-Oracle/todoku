"use client";

import { useTheme } from "next-themes";

import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { useHydrated } from "@/hooks/use-hydrated";

/** Light or dark (Hashi's toggle: the new theme spreads from the button), saved by next-themes; follows the device until picked. */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useHydrated();
  if (!hydrated) return <span aria-hidden className="inline-block size-9" />;
  return (
    <AnimatedThemeToggler
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      onThemeChange={setTheme}
      duration={500}
      aria-label="Switch between light and dark"
      className="hit-44 inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground [&_svg]:size-[18px]"
    />
  );
}
