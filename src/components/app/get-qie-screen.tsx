"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Fuel } from "lucide-react";
import { useState } from "react";
import { type Hex, encodeFunctionData, parseAbi } from "viem";
import { useReadContract } from "wagmi";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormError } from "@/components/ui/form-error";
import { useConnection } from "@/hooks/use-connection";
import { useCopy } from "@/hooks/use-copy";
import { useNow } from "@/hooks/use-now";
import { stepLabel, useTxFlow } from "@/hooks/use-tx-flow";
import { bridgeLink } from "@/lib/bridge";
import { formatToken } from "@/lib/format";
import { appChain, isTestnet, qieSymbol, qusdcAddress, qusdcSymbol } from "@/lib/network";

import { useBalances } from "./balances";
import { useConnectSheet } from "./connect-sheet";

/**
 * C20 "Get QIE". Testnet: QIE's own faucet for test QIE, and Todoku's test QUSDC faucet. Mainnet: Todoku Bridge
 * first (any token on any chain), then an exchange from QIE's own list, QIE Bridge with WQIE, or QUSDC → QIE on QIEDEX.
 */

const FAUCET_ABI = parseAbi([
  "function faucet()",
  "function lastFaucet(address) view returns (uint256)",
  "function FAUCET_COOLDOWN() view returns (uint256)",
]);

/** QIE publishes the only links it vouches for; we send people there rather than to one exchange. */
const BUY_LINKS = [{ name: "Exchanges QIE lists (MEXC, XT, BingX and more)", url: "https://www.qie.digital/buy" }];

/** WQIE sent back over QIE Bridge arrives as native QIE. Bridging BNB or ETH itself only gives WBNB or WETH on QIE. */
const BRIDGE_LINKS = [
  { name: "QIE Bridge", url: "https://www.bridge.qie.digital/bridge" },
  { name: "Official WQIE addresses and pools", url: "https://www.qie.digital/wqie" },
];

export function GetQieScreen() {
  const { address, status } = useConnection();
  const { open } = useConnectSheet();

  return (
    <div className="space-y-5">
      <header className="space-y-1 pt-2">
        <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Get {qieSymbol}</h1>
        <p className="text-[15px] text-muted-foreground">
          {isTestnet
            ? "Free test coins to try Todoku. They have no value."
            : "You pay in QIE. Network fees on QIE cost less than ₦1."}
        </p>
      </header>

      {status !== "connected" || !address ? (
        <section className="rounded-3xl bg-wash p-5">
          <p className="font-semibold">Connect first</p>
          <p className="mt-1 text-sm text-muted-foreground">We’ll show your address and what you can claim.</p>
          <Button className="mt-4" onClick={open}>
            Connect wallet
          </Button>
        </section>
      ) : (
        <>
          <AddressCard address={address} />
          {isTestnet ? <TestnetFaucets address={address} /> : <MainnetOptions address={address} />}
        </>
      )}
    </div>
  );
}

function AddressCard({ address }: { address: string }) {
  const { copy, copied } = useCopy();
  return (
    <section className="rounded-[28px] border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">Your address on {appChain.name}</p>
      <div className="mt-1 flex items-center gap-2">
        <code translate="no" className="flex-1 break-all font-mono text-sm">
          {address}
        </code>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={copied ? "Address copied" : "Copy address"}
          onClick={() => copy(address, "Address")}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </Button>
      </div>
    </section>
  );
}

function OptionCard({
  logo,
  title,
  body,
  children,
}: {
  logo: string;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl bg-wash p-5">
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- local logo */}
        <img width={40} height={40} decoding="async" src={logo} alt="" className="size-10 rounded-full bg-background object-contain p-1" />
        <div className="flex-1">
          <h2 className="font-semibold">{title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{body}</p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function TestnetFaucets({ address }: { address: `0x${string}` }) {
  const balances = useBalances();
  const queryClient = useQueryClient();
  const flow = useTxFlow();
  const last = useReadContract({
    address: qusdcAddress ?? undefined,
    abi: FAUCET_ABI,
    functionName: "lastFaucet",
    args: [address],
    chainId: appChain.id,
    query: { enabled: Boolean(qusdcAddress) },
  });
  const cooldown = useReadContract({
    address: qusdcAddress ?? undefined,
    abi: FAUCET_ABI,
    functionName: "FAUCET_COOLDOWN",
    chainId: appChain.id,
    query: { enabled: Boolean(qusdcAddress), staleTime: Number.POSITIVE_INFINITY },
  });

  const nextAt =
    typeof last.data === "bigint" && last.data > 0n && typeof cooldown.data === "bigint"
      ? Number(last.data + cooldown.data) * 1000
      : 0;
  const now = useNow(15_000);
  const waitMinutes = now === 0 || nextAt <= now ? 0 : Math.max(1, Math.round((nextAt - now) / 60_000));
  const noGas = !balances.isLoading && balances.qieWei === 0n;

  const claim = async () => {
    if (!qusdcAddress) return;
    const hash = await flow.send({ to: qusdcAddress, data: encodeFunctionData({ abi: FAUCET_ABI, functionName: "faucet" }) as Hex });
    if (hash) {
      toast.success(`50 ${qusdcSymbol} added to your wallet`);
      await Promise.all([balances.refetch(), last.refetch(), queryClient.invalidateQueries()]);
    }
  };

  return (
    <>
      <OptionCard
        logo="/logos/qie-mark.png"
        title="Test QIE from QIE’s faucet"
        body="2 test QIE a day for each wallet. Paste your address on the faucet page."
      >
        <Button asChild variant="outline">
          <a href="https://www.qie.digital/faucet" target="_blank" rel="noreferrer">
            Open QIE’s faucet <ExternalLink className="size-4" />
          </a>
        </Button>
        <p className="mt-3 text-xs text-muted-foreground">
          If it says it’s offline, QIE’s testnet node is down for a while. Try again later.
        </p>
      </OptionCard>

      {qusdcAddress ? (
        <OptionCard
          logo="/logos/qusdc.png"
          title={`Test QUSDC (${qusdcSymbol})`}
          body={`50 ${qusdcSymbol} an hour, to try paying with QUSDC instead of QIE.`}
        >
          <Button onClick={claim} disabled={flow.busy || noGas || waitMinutes > 0}>
            {waitMinutes > 0 ? `Next claim in ${waitMinutes} min` : stepLabel(flow.step, `Claim 50 ${qusdcSymbol}`)}
          </Button>
          {noGas ? (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Fuel className="size-3.5" /> You need a little test QIE for the network fee first.
            </p>
          ) : null}
          {flow.error ? <FormError className="mt-3">{flow.error}</FormError> : null}
        </OptionCard>
      ) : null}
    </>
  );
}

interface SwapQuote {
  amountOut: string;
  minAmountOut: string;
  priceImpactPct: number;
  totalCostPct: number;
  sufficient: boolean;
  approval: { to: Hex; data: Hex; value: string } | null;
  tx: { to: Hex; data: Hex; value: string };
}

function MainnetOptions({ address }: { address: `0x${string}` }) {
  const balances = useBalances();
  const [amount, setAmount] = useState("");
  const flow = useTxFlow();
  const value = Number(amount);
  const valid = Number.isFinite(value) && value > 0;

  const quote = useQuery({
    queryKey: ["swap-quote", address, value],
    queryFn: async (): Promise<SwapQuote> => {
      const response = await fetch(`/api/swap?amount=${value}&from=${address}`);
      if (!response.ok) throw new Error("swap_unavailable");
      return response.json();
    },
    enabled: valid,
    staleTime: 15_000,
  });

  const swap = async () => {
    let q = quote.data;
    if (!q) return;
    if (q.approval) {
      const approved = await flow.send({ to: q.approval.to, data: q.approval.data });
      if (!approved) return;
      q = (await quote.refetch()).data ?? q;
    }
    const hash = await flow.send({ to: q.tx.to, data: q.tx.data, value: BigInt(q.tx.value) });
    if (hash) {
      toast.success(`Swapped ${amount} ${qusdcSymbol} for QIE`);
      setAmount("");
      await balances.refetch();
    }
  };

  return (
    <>
      <OptionCard logo="/logos/todoku-bridge.png" title="Todoku Bridge" body="Any token on any chain, in as QIE. No sign-in, no fee from Todoku.">
        <Button asChild className="w-full">
          <a href={bridgeLink({ to: "QIE" })} target="_blank" rel="noreferrer">
            Open Todoku Bridge <ExternalLink className="size-4" />
          </a>
        </Button>
      </OptionCard>

      <OptionCard
        logo="/logos/qie-mark.png"
        title="Buy QIE on an exchange"
        body="Buy QIE, then withdraw it on the QIE network to your address above. Check the exchange's minimum withdrawal first."
      >
        <ul className="space-y-2">
          {BUY_LINKS.map((link) => (
            <li key={link.name}>
              <a
                href={link.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-2xl bg-background px-4 py-3 font-semibold transition-colors hover:bg-muted"
              >
                {link.name} <ExternalLink className="size-4 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      </OptionCard>

      <OptionCard
        logo="/logos/qie-mark.png"
        title="Or QIE Bridge, with WQIE"
        body="No account needed. Buy WQIE on PancakeSwap or Uniswap, then on QIE Bridge pick WQIE as the asset and QIE Mainnet as the destination: it arrives as QIE. Bridging BNB or ETH itself gives wrapped tokens that can't pay fees on QIE."
      >
        <ul className="space-y-2">
          {BRIDGE_LINKS.map((link) => (
            <li key={link.name}>
              <a
                href={link.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-2xl bg-background px-4 py-3 font-semibold transition-colors hover:bg-muted"
              >
                {link.name} <ExternalLink className="size-4 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      </OptionCard>

      {balances.qusdcMicro > 0n ? (
        <OptionCard
          logo="/logos/qiedex.png"
          title="Swap QUSDC for QIE"
          body={`You have ${formatToken(balances.qusdcMicro, 6)} ${qusdcSymbol}. Swapped on QIEDEX.`}
        >
          <div className="flex gap-2">
            <Input
              inputMode="decimal"
              placeholder="Amount in QUSDC"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
              className="h-11 rounded-full bg-background px-4"
            />
            <Button onClick={swap} disabled={!quote.data || flow.busy || !quote.data.sufficient}>
              {stepLabel(flow.step, quote.data?.approval ? "Approve & swap" : "Swap")}
            </Button>
          </div>
          {quote.data ? (
            <p className="amount mt-3 text-sm text-muted-foreground">
              You get about <span className="amount font-semibold text-foreground">{Number(quote.data.amountOut).toFixed(3)} QIE</span>{" "}
              (at least {Number(quote.data.minAmountOut).toFixed(3)}). Cost {quote.data.totalCostPct.toFixed(2)}%.
            </p>
          ) : quote.isError ? (
            <FormError className="mt-3">QIEDEX is not answering right now. Try again in a moment.</FormError>
          ) : null}
          {quote.data && !quote.data.sufficient ? (
            <FormError className="mt-2">That’s more than you have.</FormError>
          ) : null}
          {flow.error ? <FormError className="mt-2">{flow.error}</FormError> : null}
        </OptionCard>
      ) : null}
    </>
  );
}
