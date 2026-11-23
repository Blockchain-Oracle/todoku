"use client";

import type { ReactNode } from "react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsDesktop } from "@/hooks/use-media-query";

/**
 * shadcn's responsive dialog recipe: a centred dialog on desktop, a bottom sheet you can swipe away on phones
 * (where it sits under the thumb and feels native).
 */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const desktop = useIsDesktop();

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="rounded-[32px] p-6 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-[1.6rem] font-semibold tracking-[-0.04em]">{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="rounded-t-[32px] pb-[max(env(safe-area-inset-bottom),1rem)]">
        <DrawerHeader className="text-left">
          <DrawerTitle className="font-display text-[1.6rem] font-semibold tracking-[-0.04em]">{title}</DrawerTitle>
          {description ? <DrawerDescription>{description}</DrawerDescription> : null}
        </DrawerHeader>
        <div className="px-4">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}
