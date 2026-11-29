"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsDesktop } from "@/hooks/use-media-query";

/**
 * shadcn's responsive dialog recipe: a panel down the right side on desktop (the page stays in view beside it, never a
 * box in the middle of the screen), a bottom sheet you can swipe away on phones
 * (where it sits under the thumb and feels native). The sheet's body scrolls on its own (short phones still reach the
 * Pay button) and has a visible close as well as the swipe.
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
        <DialogContent
          className="top-3 right-3 bottom-3 left-auto max-h-none translate-x-0 translate-y-0 content-start rounded-[28px] p-6 sm:max-w-md data-open:zoom-in-100 data-open:slide-in-from-right-8 data-closed:zoom-out-100 data-closed:slide-out-to-right-8"
          {...(description ? {} : { "aria-describedby": undefined })}
        >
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
      <DrawerContent className="rounded-t-[32px]" {...(description ? {} : { "aria-describedby": undefined })}>
        <DrawerHeader className="relative pr-14 text-left">
          <DrawerTitle className="font-display text-[1.6rem] font-semibold tracking-[-0.04em]">{title}</DrawerTitle>
          {description ? <DrawerDescription>{description}</DrawerDescription> : null}
          <DrawerClose asChild>
            <Button variant="ghost" size="icon" aria-label="Close" className="absolute right-2 top-2 size-11">
              <X className="size-5" />
            </Button>
          </DrawerClose>
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(env(safe-area-inset-bottom),1rem)]">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}
