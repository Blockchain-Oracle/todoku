"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Layers, Loader2, Pencil, Printer, Store } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormError } from "@/components/ui/form-error";
import { AGENT } from "@/config/constants";
import { useConnection } from "@/hooks/use-connection";
import { useWalletSession } from "@/hooks/use-wallet-session";
import { formatNaira } from "@/lib/format";
import { shopReceiptsQuery } from "@/lib/query-keys";
import type { OrderView } from "@/server/orders/view";

const SOLD = new Set(["delivered", "released"]);
const RETURNED = new Set(["refunded", "reclaimed"]);

/**
 * An agent's sale on its order page (C10), for the agent only: who it was for (their private note, editable),
 * the agent price, Print, and the rest of the bulk sale it belongs to.
 */
export function SaleCard({ view }: { view: OrderView }) {
  const { address } = useConnection();
  const session = useWalletSession();
  const queryClient = useQueryClient();
  const isPayer = address?.toLowerCase() === view.payer.toLowerCase();
  const receipts = useQuery(shopReceiptsQuery([view.id], address, isPayer && session.signedIn && Boolean(view.sale)));
  const mine = receipts.data?.receipts[0];
  const label = mine?.customerLabel ?? null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!view.sale || !isPayer) return null;
  const discount = mine?.discountLocal ?? null;
  const paid = discount !== null ? view.amountLocal - discount : null;
  const money = (n: number) => formatNaira(n, { kobo: !Number.isInteger(n) });

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const response = await fetch(`/api/orders/${view.id}/label`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: draft }),
      });
      if (!response.ok) throw new Error(response.status === 401 ? "Sign in to save the note" : "Couldn’t save the note");
      await queryClient.invalidateQueries({ queryKey: ["shop-receipts"] });
      setEditing(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Couldn’t save the note");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="Your sale" className="space-y-3 rounded-[28px] border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-ink-foreground">
          <Store className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">Sale at {view.sale.shopName}</p>
          {paid !== null && discount !== null ? (
            <p className="amount text-sm text-muted-foreground">
              {RETURNED.has(view.status) ? (
                <>{money(paid)} came back to your wallet</>
              ) : SOLD.has(view.status) ? (
                <>
                  You paid {money(paid)} · kept <span className="font-semibold text-success-ink">{money(discount)}</span>
                </>
              ) : (
                <>
                  You paid {money(paid)} · you keep {money(discount)} once it’s delivered
                </>
              )}
            </p>
          ) : null}
        </div>
      </div>

      {editing ? (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Input
            autoFocus
            value={draft}
            maxLength={AGENT.customerLabelMax}
            placeholder="Customer name or note"
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button type="submit" size="icon" aria-label="Save" disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
          </Button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraft(label ?? "");
            setSaveError(null);
            setEditing(true);
          }}
          className="flex w-full items-center justify-between rounded-2xl bg-wash px-3 py-2.5 text-left text-sm"
        >
          <span>
            <span className="block text-xs text-muted-foreground">Customer (only you see this)</span>
            <span className="font-semibold">{label ?? (session.signedIn ? "Add a note" : "Sign in to see it")}</span>
          </span>
          <Pencil className="size-4 text-muted-foreground" />
        </button>
      )}

      {saveError ? <FormError>{saveError}</FormError> : null}

      <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="outline">
          <Link href={`/app/agent/print?ids=${view.id}`}>
            <Printer className="size-4" /> Print receipt
          </Link>
        </Button>
        {mine?.batchId ? (
          <Button asChild variant="outline">
            <Link href={`/app/agent/sales/${mine.batchId}`}>
              <Layers className="size-4" /> Whole sale
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline">
            <Link href="/app/agent">
              <Store className="size-4" /> Your shop
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}
