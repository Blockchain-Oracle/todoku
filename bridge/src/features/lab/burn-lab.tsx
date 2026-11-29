"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { createConfig, fallback, http, WagmiProvider } from "wagmi";
import { formatEther, parseEther } from "viem";
import { bsc } from "viem/chains";
import { injected } from "wagmi/connectors";
import { useBalance, useConnect, useConnection, useConnectors, usePublicClient, useReadContract, useSwitchChain, useWriteContract } from "wagmi";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RPC_URLS } from "@/config/evm";
import { QIE_CHAIN_ID, qieMainnet, qieTxUrl } from "@/config/qie";
import { BSC_LANE, qieBridgeV1Abi } from "@/engine/lanes";

const erc20BalanceAbi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

const config = createConfig({
  chains: [bsc, qieMainnet],
  connectors: [injected()],
  transports: {
    [bsc.id]: fallback(RPC_URLS[bsc.id].map((url) => http(url))),
    [QIE_CHAIN_ID]: fallback(RPC_URLS[QIE_CHAIN_ID].map((url) => http(url))),
  },
  ssr: true,
});

const queryClient = new QueryClient();

export function BurnLab() {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <Lab />
      </QueryClientProvider>
    </WagmiProvider>
  );
}

type Log = { at: number; text: string; href?: string };

function Lab() {
  const { address, chainId } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const switchChain = useSwitchChain();
  const write = useWriteContract();
  const bscClient = usePublicClient({ chainId: bsc.id });
  const qieClient = usePublicClient({ chainId: QIE_CHAIN_ID });
  const wqie = useReadContract({
    address: BSC_LANE.bscWqie,
    abi: erc20BalanceAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: bsc.id,
    query: { enabled: Boolean(address), refetchInterval: 5_000 },
  });
  const qie = useBalance({ address, chainId: QIE_CHAIN_ID, query: { enabled: Boolean(address), refetchInterval: 5_000 } });
  const [amount, setAmount] = useState("");
  const [log, setLog] = useState<Log[]>([]);
  const [watch, setWatch] = useState<{ from: bigint; amount: bigint; startedAt: number } | null>(null);
  const add = (text: string, href?: string) => setLog((l) => [...l, { at: Date.now(), text, href }]);

  useEffect(() => {
    if (!watch || !address || !qieClient) return;
    const timer = setInterval(async () => {
      const logs = await qieClient.getContractEvents({
        address: BSC_LANE.qieBridge,
        abi: qieBridgeV1Abi,
        eventName: "Released",
        args: { to: address },
        fromBlock: watch.from,
      });
      const hit = logs.find((l) => l.args.amount === watch.amount);
      if (hit) {
        add(`Released ${formatEther(hit.args.amount ?? 0n)} QIE on QIE after ${Math.round((Date.now() - watch.startedAt) / 1000)} s, with no /claim call`, qieTxUrl(hit.transactionHash));
        setWatch(null);
      }
    }, 4_000);
    return () => clearInterval(timer);
  }, [watch, address, qieClient]);

  async function burn() {
    if (!address || !bscClient || !qieClient) return;
    const value = amount ? parseEther(amount) : (wqie.data ?? 0n);
    if (value <= 0n) return add("Nothing to burn: this wallet holds no WQIE on BNB Chain.");
    if (chainId !== bsc.id) await switchChain.mutateAsync({ chainId: bsc.id });
    const fromBlock = await qieClient.getBlockNumber();
    await bscClient.simulateContract({ account: address, address: BSC_LANE.bscBridge, abi: qieBridgeV1Abi, functionName: "burn", args: [value] });
    const hash = await write.mutateAsync({ address: BSC_LANE.bscBridge, abi: qieBridgeV1Abi, functionName: "burn", args: [value], chainId: bsc.id });
    add(`Burn sent on BNB Chain: ${formatEther(value)} WQIE`, `https://bscscan.com/tx/${hash}`);
    await bscClient.waitForTransactionReceipt({ hash });
    add("Burn confirmed. Watching QIE for the release (never calling /claim)…");
    setWatch({ from: fromBlock, amount: value, startedAt: Date.now() });
  }

  return (
    <section className="wrap flex flex-col gap-6 py-12">
      <h1 className="font-display text-3xl font-bold tracking-[-0.04em]">Lane test · BNB Chain → QIE</h1>
      {!address ? (
        <div className="flex gap-2">
          {connectors.map((c) => (
            <Button key={c.uid} onClick={() => connect.mutate({ connector: c })}>
              Connect {c.name}
            </Button>
          ))}
        </div>
      ) : (
        <div className="flex max-w-md flex-col gap-4">
          <p className="font-mono text-sm">{address}</p>
          <p>WQIE on BNB Chain: {wqie.data === undefined ? "…" : formatEther(wqie.data)}</p>
          <p>QIE on QIE: {qie.data === undefined ? "…" : formatEther(qie.data.value)}</p>
          <Input placeholder="Amount (empty = all)" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
          <Button onClick={() => burn().catch((e) => add(`Failed: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`))}>
            Burn on BNB Chain
          </Button>
        </div>
      )}
      <ol className="flex flex-col gap-1 font-mono text-xs">
        {log.map((l) => (
          <li key={l.at + l.text}>
            {new Date(l.at).toLocaleTimeString()} {l.text}{" "}
            {l.href ? (
              <a className="underline" href={l.href} target="_blank" rel="noreferrer">
                tx
              </a>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
