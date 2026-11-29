"use client";

import { KeyRound, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { cn } from "@/lib/utils";

/**
 * "Sign in to see …": shown where something is private to the person (history, saved numbers, tokens) and nobody is
 * signed in yet. The button opens the one sign-in sheet (a passkey, or any wallet); it never moves money.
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
  // Connecting is signing in (S1): while the cookie is being written this is a moment, not a question.
  if (session.loading && !session.pending) return <Skeleton className={cn("h-24 rounded-3xl", className)} />;
  if (session.pending) {
    return (
      <section className={cn("flex items-center gap-3 rounded-3xl border border-border text-sm text-muted-foreground", compact ? "p-4" : "p-5", className)}>
        <Loader2 className="size-4 animate-spin" /> Signing you in…
      </section>
    );
  }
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
          <Button size="sm" variant="outline" onClick={() => void session.signIn()}>
            Sign in
          </Button>
        ) : null}
      </div>
      {!compact ? (
        <Button className="mt-4 w-full" onClick={() => void session.signIn()}>
          Sign in
        </Button>
      ) : null}
    </section>
  );
}
