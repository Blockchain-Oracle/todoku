"use client";

import { useEffect, useState } from "react";

/**
 * Todoku's own contracts on this deployment, read from /api/contracts when the page opens (the docs pages are
 * static), so the docs never show an address that isn't live: each row links to the explorer, or says it isn't
 * deployed yet.
 */

type Entry = { address: string; explorer: string } | null;
type Deployment = { network: "mainnet" | "testnet"; escrow: Entry; ngnFeed: Entry };

const ROWS = [
  { key: "escrow", name: "TodokuEscrow", what: "Holds every payment until delivery, refund or reclaim" },
  { key: "ngnFeed", name: "FiatRateFeed (NGN / USD)", what: "Todoku's naira rate, published on QIE" },
] as const;

export function Contracts() {
  const [data, setData] = useState<Deployment | null | "error">(null);
  useEffect(() => {
    let live = true;
    fetch("/api/contracts")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json: Deployment) => live && setData(json))
      .catch(() => live && setData("error"));
    return () => {
      live = false;
    };
  }, []);

  const networkName = data && data !== "error" ? (data.network === "mainnet" ? "QIE Mainnet" : "QIE Testnet") : "QIE";
  return (
    <table>
      <thead>
        <tr>
          <th>Contract</th>
          <th>What it does</th>
          <th>Address</th>
        </tr>
      </thead>
      <tbody>
        {ROWS.map((row) => {
          const entry = data && data !== "error" ? data[row.key] : undefined;
          return (
            <tr key={row.key}>
              <td className="font-semibold">{row.name}</td>
              <td>{row.what}</td>
              <td aria-live="polite">
                {data === null ? (
                  <span className="text-muted-foreground">Reading this deployment…</span>
                ) : data === "error" ? (
                  <span className="text-muted-foreground">Couldn’t read this deployment</span>
                ) : entry ? (
                  <a href={entry.explorer} target="_blank" rel="noreferrer" className="font-mono text-[13px]" translate="no">
                    {entry.address.slice(0, 6)}…{entry.address.slice(-4)}
                  </a>
                ) : (
                  <span className="text-muted-foreground">Not deployed on {networkName} yet</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
