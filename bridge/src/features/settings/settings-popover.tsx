"use client";

import { Check, LoaderCircle, Settings2 } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { isVmAddress, type Vm, VM_NAME } from "@/engine/vm";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

import { type BridgeSettings, SLIPPAGE_OPTIONS, type Slippage } from "./use-settings";

/** The card's gear (Hashi's settings popover): max slippage, and who gets the QIE. The gear lights up when changed. */
/** `open`/`onOpenChange` let the card open it as a fix ("Check the recipient" → Open settings). */
export function SettingsPopover({ settings, open, onOpenChange, destVm = "evm" }: { settings: BridgeSettings; open?: boolean; onOpenChange?: (open: boolean) => void; destVm?: Vm }) {
  const { recipient } = settings;
  // Sending to Solana, Tron or TON: the field takes an address on that chain (checked for that VM, not as EVM).
  const vmDest = destVm !== "evm" && settings.recipientInput.trim() ? (isVmAddress(destVm, settings.recipientInput) ? "ok" : "bad") : null;
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label="Settings"
        className={cn(
          "hit-44 relative inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
          settings.changed && "bg-secondary text-foreground",
        )}
      >
        <Settings2 aria-hidden className="size-[18px]" />
        {settings.changed ? <span aria-hidden className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-live" /> : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] rounded-[22px] p-4">
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium">Max slippage</span>
              <span className="font-mono text-xs text-muted-foreground">{settings.slippage === "auto" ? "Relay decides · 1% on QIEDEX" : "Your ceiling"}</span>
            </div>
            <SegmentedControl
              label="Max slippage"
              className="w-full"
              options={SLIPPAGE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              value={settings.slippage}
              onValueChange={(v) => settings.setSlippage(v as Slippage)}
            />
          </section>
          <section className="flex flex-col gap-2">
            <label htmlFor="recipient" className="text-sm font-medium">
              Send to another address
            </label>
            <div className="relative">
              <Input
                id="recipient"
                autoComplete="off"
                spellCheck={false}
                placeholder="0x…, name.qie, or a Solana, Tron or TON address"
                value={settings.recipientInput}
                onChange={(e) => settings.setRecipientInput(e.target.value)}
                className="h-11 rounded-2xl pr-9 font-mono text-sm"
                aria-invalid={vmDest ? vmDest === "bad" : recipient.status === "bad"}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                {recipient.status === "checking" ? <LoaderCircle aria-hidden className="size-4 animate-spin text-muted-foreground" /> : null}
                {recipient.status === "ok" ? <Check aria-hidden className="size-4 text-success-ink" /> : null}
              </span>
            </div>
            <p className={cn("text-xs", (vmDest ? vmDest === "bad" : recipient.status === "bad") ? "text-destructive" : "text-muted-foreground")}>
              {vmDest === "ok"
                ? `${shortAddress(settings.recipientInput.trim())} on ${VM_NAME[destVm]} gets what lands`
                : vmDest === "bad"
                  ? `Not a ${VM_NAME[destVm]} address`
                  : recipient.status === "bad"
                ? recipient.reason
                : recipient.status === "ok"
                  ? `${recipient.name ? `${recipient.name} · ` : ""}${shortAddress(recipient.address)} gets what lands, on any route`
                  : "Empty = your own wallet"}
            </p>
          </section>
        </div>
      </PopoverContent>
    </Popover>
  );
}
