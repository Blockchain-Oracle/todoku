"use client";

/* eslint-disable @next/next/no-img-element -- local logos */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, Copy } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { useConnection } from "@/hooks/use-connection";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { connectedAppsQuery } from "@/lib/query-keys";
import { mcpEndpoint } from "@/mcp/url";

import { EmptyState } from "./empty-state";
import { SignInCard } from "./sign-in-card";

/**
 * AI apps: the Todoku address to add to Claude, ChatGPT or Codex, and the apps already connected to this wallet,
 * each with Disconnect (its sign-in ends at once). Row layout follows the Telegram card's integration row.
 */

const when = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short" });

function appLogo(label: string): string | null {
  if (/\((claude\.ai|claude\.com)\)$/.test(label)) return "/logos/claude.svg";
  if (/\(chatgpt\.com\)$/.test(label)) return "/logos/openai.svg";
  return null;
}

/** `connections` shows only the apps connected to this wallet (Settings shows the address and setup above it). */
export function ConnectedAppsCard({ variant = "full" }: { variant?: "full" | "connections" }) {
  const { address } = useConnection();
  const session = useWalletSession();
  const queryClient = useQueryClient();
  const apps = useQuery(connectedAppsQuery(address, session.signedIn));
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endpoint = mcpEndpoint();

  async function copy() {
    await navigator.clipboard.writeText(endpoint).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  async function disconnect(id: string) {
    setError(null);
    setRemoving(id);
    const response = await fetch(`/api/account/connections?id=${id}`, { method: "DELETE" }).catch(() => null);
    setRemoving(null);
    if (!response?.ok) {
      setError("Couldn’t disconnect it. Try again.");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["connected-apps"] });
  }

  return (
    <section className="space-y-4 rounded-[28px] border border-border bg-card p-5">
      {variant === "full" ? (
        <>
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-wash">
              <Bot className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">AI apps</h2>
              <p className="text-sm text-muted-foreground">Add Todoku to Claude, ChatGPT or Codex and pay bills by asking.</p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-2xl bg-wash py-1.5 pr-1.5 pl-4">
            <code className="min-w-0 flex-1 truncate font-mono text-xs">{endpoint}</code>
            <Button size="sm" variant="outline" onClick={copy} aria-label="Copy the Todoku MCP address">
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </>
      ) : (
        <div>
          <h3 className="font-semibold">Connected to your wallet</h3>
          <p className="text-sm text-muted-foreground">An AI app you connect can pay your saved numbers and read your bills. Disconnect ends it at once.</p>
        </div>
      )}

      {!session.signedIn ? (
        <SignInCard compact title="Connected apps" body="Sign in to see the AI apps connected to this wallet." className="border-dashed" />
      ) : apps.data && apps.data.length > 0 ? (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {apps.data.map((app) => {
            const logo = appLogo(app.label);
            return (
              <li key={app.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-white">
                  {logo ? <img src={logo} alt="" width={20} height={20} /> : <Bot className="size-4 text-neutral-700" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{app.label}</p>
                  <p className="text-xs text-muted-foreground">
                    Connected {when.format(new Date(app.connectedAt))}
                    {app.lastUsedAt ? ` · used ${when.format(new Date(app.lastUsedAt))}` : ""}
                  </p>
                </div>
                <Button size="sm" variant="outline" loading={removing === app.id} onClick={() => disconnect(app.id)}>
                  Disconnect
                </Button>
              </li>
            );
          })}
        </ul>
      ) : apps.isPending ? null : (
        <EmptyState
          framed={false}
          className="-mx-5 -mb-5"
          icon={Bot}
          title="No AI apps connected yet"
          body="Add Todoku to an app with the step above. When it asks to connect, you approve it here with your wallet."
        />
      )}
      {error ? <FormError>{error}</FormError> : null}
    </section>
  );
}
