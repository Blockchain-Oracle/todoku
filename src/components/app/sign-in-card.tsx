"use client";

import { KeyRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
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
          <KeyRound className="size-5 text-success-ink" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{body}</p>
        </div>
        {compact ? (
          <Button size="sm" variant="outline" onClick={session.signIn} loading={session.pending}>
            Sign in
          </Button>
        ) : null}
      </div>
      {!compact ? (
        <div className="mt-4">
          <Button className="w-full" onClick={session.signIn} loading={session.pending}>
            Sign in with your wallet
          </Button>
          <p role="status" className="mt-2 text-center text-xs text-muted-foreground">
            {session.pending ? "Confirm in your wallet…" : "One signature. No fee, nothing moves."}
          </p>
        </div>
      ) : null}
      {session.error ? <FormError className="mt-2">{session.error}</FormError> : null}
    </section>
  );
}
