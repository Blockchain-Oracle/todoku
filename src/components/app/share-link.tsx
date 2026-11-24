"use client";

/* eslint-disable @next/next/no-img-element -- small local logos */
import { Check, Copy, Link as LinkIcon, Share2 } from "lucide-react";
import { useSyncExternalStore } from "react";

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { useCopy } from "@/hooks/use-copy";

/**
 * A link to hand on: the address with a copy button (sean0205's share-link input group, 21st.dev, on shadcn's
 * input group) and the places people actually send things in Nigeria: WhatsApp, Telegram, or the phone's own sheet.
 */

export function ShareLinkField({ url, label }: { url: string; label: string }) {
  const { copy, copied } = useCopy();
  return (
    <InputGroup className="h-12 rounded-2xl bg-card">
      <InputGroupAddon align="inline-start">
        <LinkIcon className="size-4 opacity-60" aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        readOnly
        value={url.replace(/^https?:\/\//, "")}
        aria-label={label}
        onFocus={(event) => event.currentTarget.select()}
        className="amount text-sm"
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton variant="ghost" size="icon-sm" className="hit-44" aria-label={copied ? "Copied" : "Copy link"} onClick={() => void copy(url, label)}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

const subscribeNothing = () => () => {};

export function ShareTargets({ url, text, title }: { url: string; text: string; title: string }) {
  const canShare = useSyncExternalStore(subscribeNothing, () => "share" in navigator, () => false);
  const message = `${text} ${url}`;
  const tile =
    "flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-[20px] border border-border bg-card text-xs font-semibold transition-colors hover:bg-muted";
  return (
    <div className={canShare ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2"}>
      <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={tile}>
        <img src="/logos/whatsapp.svg" width={24} height={24} alt="" className="size-6" />
        WhatsApp
      </a>
      <a
        href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noreferrer"
        className={tile}
      >
        <img src="/logos/telegram.svg" width={24} height={24} alt="" className="size-6" />
        Telegram
      </a>
      {canShare ? (
        <button
          type="button"
          className={tile}
          onClick={() => void navigator.share({ title, text, url }).catch(() => undefined)}
        >
          <Share2 className="size-6" aria-hidden />
          More
        </button>
      ) : null}
    </div>
  );
}
