"use client";

import { KeyRound, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { cn } from "@/lib/utils";

/**
 * "Sign in to see …": one wallet signature, no fee. Shown where something is private to the wallet (history,
 * saved numbers, tokens). Signing in proves the wallet; it never moves money.
 */
export function SignInCard({
  title,
  body,
  compact = false,
  className,
}: {
  title: string;
  body: string;
  compact?: boolean;
  className?: string;
}) {
  const session = useWalletSession();
  return (
    <section className={cn("rounded-3xl border border-border", compact ? "p-4" : "p-5", className)}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-wash">
          <KeyRound className="size-5 text-forest dark:text-lime" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          <p className="text-sm text-muted-foreground">{body}</p>
        </div>
        {compact ? (
          <Button size="sm" variant="outline" onClick={session.signIn} disabled={session.pending}>
            {session.pending ? <Loader2 className="size-4 animate-spin" /> : null}
            {session.pending ? "Confirm…" : "Sign in"}
          </Button>
        ) : null}
      </div>
      {!compact ? (
        <div className="mt-4">
          <Button className="w-full" onClick={session.signIn} disabled={session.pending}>
            {session.pending ? <Loader2 className="size-4 animate-spin" /> : null}
            {session.pending ? "Confirm in wallet…" : "Sign in with your wallet"}
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">One signature. No fee, nothing moves.</p>
        </div>
      ) : null}
      {session.error ? <p className="mt-2 text-sm text-destructive">{session.error}</p> : null}
    </section>
  );
}
