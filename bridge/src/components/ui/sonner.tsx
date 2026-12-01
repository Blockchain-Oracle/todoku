"use client";

import { CheckIcon, CircleAlertIcon, InfoIcon, Loader2Icon, TriangleAlertIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/**
 * Notices in Payday Paper: a paper card with a hairline ring and a soft drop, the kind in a tinted circle (green for
 * done, red for a problem), a bold title over one muted line, and pill buttons. Wallet notices bring their own card
 * (features/wallets/connect-notice.tsx) and sit in the same stack.
 */

const tint = "grid size-8 place-items-center rounded-full";

const ICONS: ToasterProps["icons"] = {
  success: (
    <span className={`${tint} bg-success text-success-ink`}>
      <CheckIcon className="size-4" strokeWidth={2.5} />
    </span>
  ),
  error: (
    <span className={`${tint} bg-destructive/12 text-destructive`}>
      <CircleAlertIcon className="size-4" strokeWidth={2.25} />
    </span>
  ),
  warning: (
    <span className={`${tint} bg-warning text-warning-foreground`}>
      <TriangleAlertIcon className="size-4" strokeWidth={2.25} />
    </span>
  ),
  info: (
    <span className={`${tint} bg-secondary text-foreground`}>
      <InfoIcon className="size-4" strokeWidth={2.25} />
    </span>
  ),
  loading: (
    <span className={`${tint} bg-secondary text-foreground`}>
      <Loader2Icon className="size-4 animate-spin" />
    </span>
  ),
};

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={ICONS}
      gap={10}
      style={{ "--width": "372px" } as React.CSSProperties}
      mobileOffset={{ bottom: "max(env(safe-area-inset-bottom), 16px)" }}
      toastOptions={{
        classNames: {
          // Sonner's own toasts only (data-styled); a custom one (the wallet notice) is its own card.
          toast:
            "font-sans! data-[styled=false]:rounded-[20px] data-[styled=false]:data-[expanded=false]:data-[front=false]:overflow-hidden data-[styled=true]:gap-3! data-[styled=true]:rounded-[20px]! data-[styled=true]:border-0! data-[styled=true]:bg-popover! data-[styled=true]:p-3! data-[styled=true]:pr-4! data-[styled=true]:text-popover-foreground! data-[styled=true]:shadow-[0_0_0_1px_var(--border),0_18px_40px_-18px_rgb(22_22_23/0.35)]!",
          icon: "m-0! size-8! shrink-0! self-start!",
          content: "min-w-0! gap-0.5! self-center!",
          title: "text-[14px]! font-semibold! leading-snug!",
          description: "text-[13px]! leading-snug! text-muted-foreground!",
          actionButton: "h-8! rounded-full! bg-primary! px-3.5! text-[13px]! font-semibold! text-primary-foreground!",
          cancelButton: "h-8! rounded-full! bg-secondary! px-3.5! text-[13px]! font-semibold! text-foreground!",
          closeButton: "border-0! bg-popover! text-muted-foreground! shadow-[0_0_0_1px_var(--border)]! hover:text-foreground!",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
