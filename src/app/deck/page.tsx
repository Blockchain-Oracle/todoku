/* eslint-disable @next/next/no-img-element -- pre-sized captures, logos and diagrams served from public/ */
import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./deck.css";

/**
 * The team presentation for QIE Hackathon 3.0: thirteen 16:9 slides that fill any window, scroll one at a time, and
 * print one slide per page (Save as PDF at 1600 × 900). Every number is the same one the README and the docs state,
 * and every screen is a real capture of the test build.
 */

export const metadata: Metadata = {
  title: "Deck",
  description: "Todoku in thirteen slides: pay Nigerian bills with QIE, and bridge to QIE from ten chains. Delivered, or your money back.",
};

function Slide({ ink = false, label, children }: { ink?: boolean; label: string; children: ReactNode }) {
  return (
    <div className="deck-stage">
      <section aria-label={label} className={ink ? "slide slide--ink" : "slide"}>
        {children}
      </section>
    </div>
  );
}

function Foot({ n, children }: { n: number; children?: ReactNode }) {
  return (
    <footer className="s-foot">
      <span>{children}</span>
      <span className="s-mono">todoku · {String(n).padStart(2, "0")}</span>
    </footer>
  );
}

function Phone({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="s-phone">
      <img src={`/docs/shots/phone/${src}.webp`} alt={alt} width={560} height={1212} />
    </div>
  );
}

function Logo({ src, alt }: { src: string; alt: string }) {
  return <img className="s-logo" src={`/logos/${src}`} alt={alt} width={64} height={64} />;
}

const DISCOS = ["aba", "aedc", "bedc", "eedc", "ekedc", "ibedc", "ikedc", "jed", "kaedco", "kedco", "phed", "yedc"];

export default function DeckPage() {
  return (
    <main id="main" className="deck">
      {/* 1 · Title */}
      <Slide ink label="Todoku">
        <div className="s-row s-grow" style={{ alignItems: "center" }}>
          <div className="s-grow">
            <span className="s-mark">todoku</span>
            <h1 className="s-hero" style={{ marginTop: "5cqw" }}>
              Pay Nigerian bills with QIE, and bridge to QIE from ten chains.
            </h1>
            <p className="s-motto">Delivered, or your money back.</p>
            <p className="s-lead">
              An escrow contract on QIE mainnet holds every bill’s payment until it arrives. Todoku Bridge brings coins in from Ethereum, Base, BNB
              Chain, Solana, Tron, TON and more, and takes them back out.
            </p>
          </div>
          <div className="s-row" style={{ gap: "1.6cqw", alignItems: "flex-start" }}>
            <div style={{ marginTop: "4cqw" }}>
              <Phone src="pay-review" alt="Review payment: ₦500 MTN airtime, one price held for 60 seconds, our fee ₦0, QIEDEX swap 0.31%" />
            </div>
            <Phone src="bridge" alt="Todoku Bridge: Bridge to QIE, and back, with a transfer from USDC on Base to native QIE" />
          </div>
        </div>
        <Foot n={1}>QIE Hackathon 3.0 · Commerce &amp; Real World · todokupay.xyz</Foot>
      </Slide>

      {/* 2 · The problem */}
      <Slide label="The problem">
        <p className="s-kicker">The problem</p>
        <h2 className="s-title">The money leaves first. The bill may never arrive.</h2>
        <div className="s-row s-grow" style={{ marginTop: "3cqw" }}>
          <div className="s-grow" style={{ display: "grid", gap: "1.4cqw", alignContent: "start" }}>
            <div className="s-card">
              <p className="s-num">≈30</p>
              <p className="s-body" style={{ marginTop: "0.6cqw" }}>
                people on X in 90 days whose bank or telco app took money for airtime, data or a meter token and delivered nothing.
              </p>
            </div>
            <div className="s-card">
              <p className="s-num">Bank ⇄ MTN</p>
              <p className="s-body" style={{ marginTop: "0.6cqw" }}>
                each sends them to the other. The crypto bills apps hold your deposit, and their worst reviews are about money stuck in it.
              </p>
            </div>
          </div>
          <div className="s-grow">
            <p className="s-small" style={{ marginBottom: "1.2cqw" }}>
              For someone holding QIE, a ₦1,000 top-up today:
            </p>
            <ol className="s-steps">
              <li>Send QIE to an exchange that lists it, and sell it.</li>
              <li>Get the money into a bank account or a crypto bills app.</li>
              <li>Buy the airtime there.</li>
              <li>If it doesn’t arrive, open a ticket and wait.</li>
            </ol>
            <div className="s-card" style={{ marginTop: "2cqw" }}>
              <p className="s-num" style={{ color: "var(--orange)" }}>0 of ~25</p>
              <p className="s-body" style={{ marginTop: "0.6cqw" }}>bill, airtime and cash-out providers we checked accept QIE.</p>
            </div>
          </div>
        </div>
        <Foot n={2}>Sources: a 90-day X search for debited-not-delivered bills (Sept–Nov 2026); provider checks on 20 Nov 2026; app store reviews.</Foot>
      </Slide>

      {/* 3 · The idea */}
      <Slide label="The idea">
        <p className="s-kicker">The idea</p>
        <h2 className="s-title">Pay from your own wallet. The contract waits for the bill.</h2>
        <p className="s-lead">
          One signature swaps QIE on QIEDEX into the exact QUSDC the bill costs. An escrow on QIE holds it. Only the
          provider’s answer moves it, and only to one of three places.
        </p>
        <div className="s-mid">
        <div className="s-grid-3">
          <div className="s-card">
            <span className="s-chip s-chip--ok">✓ Released</span>
            <h3 style={{ marginTop: "1.2cqw" }}>The bill arrived</h3>
            <p className="s-body">The provider confirms delivery. The operator releases the payment to Todoku’s treasury.</p>
          </div>
          <div className="s-card">
            <span className="s-chip s-chip--back">↺ Refunded</span>
            <h3 style={{ marginTop: "1.2cqw" }}>The bill failed</h3>
            <p className="s-body">The provider fails, refuses or reverses. The escrow sends the QUSDC back to the wallet that paid.</p>
          </div>
          <div className="s-card">
            <span className="s-chip s-chip--you">⟲ Taken back</span>
            <h3 style={{ marginTop: "1.2cqw" }}>Nobody acted</h3>
            <p className="s-body">After the reclaim delay, the wallet that paid takes it back itself. No ticket, no permission.</p>
          </div>
        </div>
        <p className="s-body" style={{ marginTop: "2.4cqw" }}>
          <b>Not upgradeable.</b> Pausing stops new payments and releases, never refunds or reclaims. The admin can sweep
          only what the contract holds beyond what it owes.
        </p>
        </div>
        <Foot n={3}>TodokuEscrow.sol · Solidity 0.8.28 · OpenZeppelin 5.6.1</Foot>
      </Slide>

      {/* 4 · One order */}
      <Slide ink label="One order, start to finish">
        <p className="s-kicker">One order, start to finish</p>
        <div className="s-row s-grow" style={{ marginTop: "1cqw" }}>
          <div className="s-grow">
            <h2 className="s-title">₦500 of MTN airtime, released in 10 seconds.</h2>
            <ol className="s-timeline" style={{ marginTop: "3cqw" }}>
              <li>
                <span className="t">7:55:45</span>
                <span className="w">
                  Paid in one signature
                  <small>2.137 test QIE, swapped on QIEDEX for exactly 0.349265 QUSDC, held by the escrow</small>
                </span>
              </li>
              <li>
                <span className="t">7:55:53</span>
                <span className="w">
                  Delivered by MTN
                  <small>VTpass confirms the airtime landed</small>
                </span>
              </li>
              <li>
                <span className="t">7:55:55</span>
                <span className="w">
                  Released on QIE
                  <small>0.0318 test QIE back as cashback</small>
                </span>
              </li>
            </ol>
            <div className="s-row" style={{ marginTop: "3cqw", alignItems: "baseline", gap: "1.4cqw" }}>
              <p className="s-num" style={{ color: "var(--orange-soft)" }}>14 s</p>
              <p className="s-body">median refund across the test build’s 15 failed orders</p>
            </div>
          </div>
          <div className="s-row" style={{ gap: "1.6cqw", alignItems: "flex-start" }}>
            <Phone src="order-delivered" alt="Delivered: ₦500 MTN airtime paid with 2.137 test QIE by jun.qie" />
            <div style={{ marginTop: "4cqw" }}>
              <Phone src="order-refunded" alt="Refunded: ₦99 Airtel data, Airtel couldn’t deliver, with the Refund link on QIE" />
            </div>
          </div>
        </div>
        <Foot n={4}>From the test build: a local QIE test chain with the real contracts and VTpass’s sandbox. Times are Lagos time, 24 Nov 2026.</Foot>
      </Slide>

      {/* 5 · Todoku Bridge */}
      <Slide label="Todoku Bridge">
        <p className="s-kicker">The second product</p>
        <div className="s-row s-grow" style={{ marginTop: "1cqw" }}>
          <div className="s-grow">
            <h2 className="s-title">Bridge to QIE from ten chains, and back.</h2>
            <ul className="s-body" style={{ marginTop: "2.4cqw", display: "grid", gap: "1.1cqw" }}>
              <li>
                <b>Ten chains:</b> Ethereum, Base, BNB Chain, Arbitrum, Optimism, Polygon, Avalanche, Solana, Tron and TON, into the QIE token you choose, and back out.
              </li>
              <li>
                <b>Your own wallets:</b> the EVM wallet signs QIE Bridge’s release; a Solana, Tron or TON wallet connects beside it only when that chain is the source.
              </li>
              <li>
                <b>From an exchange:</b> no wallet on that chain? Send to a deposit address.
              </li>
              <li>
                <b>No sign-in, no fee from Todoku.</b> A capped fee-cover wallet sends gas to anyone who arrives with none.
              </li>
              <li>
                <b>Into the bills app:</b> opened from Todoku, it lands QIE straight in your Todoku wallet.
              </li>
            </ul>
            <p className="s-small" style={{ marginTop: "2cqw" }}>
              Getting Todoku’s own first QIE took an hour and four tries: no cross-chain router lists QIE. The bridge is the way in we wanted.
            </p>
          </div>
          <div className="s-row" style={{ gap: "1.6cqw", alignItems: "flex-start" }}>
            <Phone src="bridge" alt="Todoku Bridge on a phone: a transfer from USDC on Base, moved to BNB Chain, released as QIE, landing on QIE" />
            <div style={{ marginTop: "4cqw" }}>
              <Phone src="bridge-card" alt="The bridge card: You send $10, pick a token; you get QIE on QIE, which pays gas there" />
            </div>
          </div>
        </div>
        <Foot n={5}>bridge.todokupay.xyz · Relay and QIE Bridge’s own lanes · first live transfer 29 Nov 2026: 0.341 USDC on Base → 1.7605 WQIE</Foot>
      </Slide>

      {/* 6 · What you can pay */}
      <Slide label="What you can pay">
        <p className="s-kicker">What you can pay</p>
        <h2 className="s-title">26 services from 22 Nigerian billers.</h2>
        <div className="s-mid">
        <table className="s-table">
          <thead>
            <tr>
              <th>Bill</th>
              <th>Who</th>
              <th>Before you pay</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Airtime and data</td>
              <td>
                <span className="s-logo-cell">
                  <span className="s-logos">
                    <Logo src="mtn.png" alt="MTN" />
                    <Logo src="airtel.png" alt="Airtel" />
                    <Logo src="glo.png" alt="Glo" />
                    <Logo src="9mobile.png" alt="T2 (9mobile)" />
                  </span>
                  MTN, Airtel, Glo, T2
                </span>
              </td>
              <td>The network is detected from the number, and can be changed</td>
            </tr>
            <tr>
              <td>Electricity</td>
              <td>
                <span className="s-logo-cell">
                  <span className="s-logos">
                    {DISCOS.slice(0, 6).map((d) => (
                      <Logo key={d} src={`disco/${d}.png`} alt={d.toUpperCase()} />
                    ))}
                  </span>
                  12 DisCos, prepaid and postpaid
                </span>
              </td>
              <td>The DisCo shows the name and address on the meter, the minimum and any debt</td>
            </tr>
            <tr>
              <td>TV</td>
              <td>
                <span className="s-logo-cell">
                  <span className="s-logos">
                    <Logo src="dstv.png" alt="DStv" />
                    <Logo src="gotv.png" alt="GOtv" />
                    <Logo src="startimes.png" alt="StarTimes" />
                    <Logo src="showmax.png" alt="Showmax" />
                  </span>
                  DStv, GOtv, StarTimes, Showmax
                </span>
              </td>
              <td>The provider confirms the card: its status, bouquet and when it runs until</td>
            </tr>
            <tr>
              <td>Exam PINs</td>
              <td>
                <span className="s-logo-cell">
                  <span className="s-logos">
                    <Logo src="waec.png" alt="WAEC" />
                    <Logo src="jamb.png" alt="JAMB" />
                  </span>
                  WAEC result checker, JAMB UTME e-PIN
                </span>
              </td>
              <td>JAMB confirms the profile code by name; PINs stay private on the order page</td>
            </tr>
          </tbody>
        </table>
        <p className="s-lead" style={{ marginTop: "2.4cqw" }}>No sign-up, no bank account and no naira. Bills are delivered by VTpass.</p>
        </div>
        <Foot n={6} />
      </Slide>

      {/* 7 · Built on QIE */}
      <Slide label="Built on QIE">
        <p className="s-kicker">Built on QIE</p>
        <h2 className="s-title">Every QIE piece has a job in the payment.</h2>
        <table className="s-table s-mid">
          <tbody>
            <tr>
              <td>
                <span className="s-logo-cell">
                  <Logo src="qie-mark.png" alt="" />
                  QIE chain and coin
                </span>
              </td>
              <td>The escrow lives on chain 1990; you pay and earn cashback in QIE; every receipt links its transactions on the explorer</td>
            </tr>
            <tr>
              <td>
                <span className="s-logo-cell">
                  <Logo src="qie-wallet.png" alt="" />
                  QIE Wallet
                </span>
              </td>
              <td>Found first and connected on its own inside its browser</td>
            </tr>
            <tr>
              <td>
                <span className="s-logo-cell">
                  <Logo src="qiedex.png" alt="" />
                  QIEDEX
                </span>
              </td>
              <td>The escrow swaps QIE for the exact QUSDC inside the same payment; the sheet shows the swap cost</td>
            </tr>
            <tr>
              <td>
                <span className="s-logo-cell">
                  <Logo src="qusdc.png" alt="" />
                  QUSDC
                </span>
              </td>
              <td>What the escrow holds, releases and refunds, so nobody carries QIE’s price swings</td>
            </tr>
            <tr>
              <td>
                <span className="s-logo-cell">
                  <Logo src="qie-id.png" alt="" />
                  QIE ID
                </span>
              </td>
              <td>Names on receipts, cashback up to 2×, who may open a shop, one drop claim per ID, invite codes</td>
            </tr>
            <tr>
              <td>
                <span className="s-logo-cell">
                  <Logo src="qielend.png" alt="" />
                  QIELend and the Oracle
                </span>
              </td>
              <td>Borrow the bill against your QIE instead of selling it, with the QIE price feed’s age shown first</td>
            </tr>
            <tr>
              <td>
                <span className="s-logo-cell">
                  <Logo src="qie-mark.png" alt="" />
                  Naira feed on QIE
                </span>
              </td>
              <td>Todoku’s NGN/USD rate published in the AggregatorV3 shape, for any QIE app to read</td>
            </tr>
          </tbody>
        </table>
        <Foot n={7}>The hackathon’s bonus list: QIE Wallet, QIE, QIE ID, QIEDEX, Oracles. Todoku uses all five, plus QUSDC and QIELend.</Foot>
      </Slide>

      {/* 8 · More than one bill */}
      <Slide ink label="More than one bill">
        <p className="s-kicker">Around the one promise</p>
        <h2 className="s-title">Shops, drops, family abroad and AI apps all pay the same way.</h2>
        <div className="s-grid-4 s-mid">
          {[
            ["Shops", "Sell to cash customers at the agent price, up to 20 numbers at once, with 58 or 80 mm printed receipts."],
            ["Drops", "Fund airtime for up to 500 people. Each claims with a free signature, no gas; the rest returns."],
            ["Pay links", "A link anyone pays, shared as a picture with its QR. Or send QIE to the bill’s own address from any wallet or exchange."],
            ["Borrow", "Borrow the bill in QUSDC on QIELend against your QIE, aiming for a loan health of 2."],
            ["QIE back", "Cashback in QIE on every delivered bill, up to 2× with a verified QIE ID."],
            ["One tap in", "A passkey or a guest account makes a wallet in seconds, and the first ₦100 bill is on us."],
            ["AI apps", "Claude, ChatGPT or Codex price a bill and show a card you pay from. The AI never holds money."],
            ["Scorecard", "Every order of the last 30 days, with the times, checked against the escrow’s own events."],
          ].map(([t, d]) => (
            <div key={t} className="s-card">
              <h3>{t}</h3>
              <p className="s-small" style={{ fontSize: "1.3cqw" }}>
                {d}
              </p>
            </div>
          ))}
        </div>
        <Foot n={8}>Plus Telegram notices and renewal reminders, and an operator console with kill switches.</Foot>
      </Slide>

      {/* 9 · How it works */}
      <Slide label="How it works">
        <p className="s-kicker">How it works</p>
        <div className="s-row s-grow" style={{ marginTop: "1cqw", alignItems: "center" }}>
          <div style={{ width: "27cqw" }}>
            <h2 className="s-title">Three processes, split keys.</h2>
            <ul className="s-body" style={{ marginTop: "2cqw", display: "grid", gap: "1cqw" }}>
              <li>
                <b>The web app</b> holds only the quote key. It can sign a price, nothing else.
              </li>
              <li>
                <b>The worker</b> holds the operator key, the only key that can release or refund, and buys the bill.
              </li>
              <li>
                <b>The escrow</b> on QIE decides where money may go. Neither key can send it anywhere else.
              </li>
            </ul>
          </div>
          <div className="s-grow" style={{ display: "grid", placeItems: "center" }}>
            <img
              className="s-picture"
              src="/docs/diagrams/system-light.png"
              alt="Todoku’s system: you, any wallet or exchange, and AI apps; the web app and MCP price and sign; TodokuEscrow and PayInbox on QIE mainnet with QIEDEX, the oracle and QIE ID; the worker buys from VTpass and releases or refunds; Todoku Bridge brings QIE to your wallet"
              width={1844}
              height={1972}
              style={{ height: "44cqw", width: "auto", maxWidth: "100%" }}
            />
          </div>
        </div>
        <Foot n={9} />
      </Slide>

      {/* 10 · Built to keep the promise */}
      <Slide label="Built to keep the promise">
        <p className="s-kicker">Technical quality</p>
        <h2 className="s-title">Built so a refund never depends on goodwill.</h2>
        <div className="s-row s-mid">
          <div className="s-card s-grow">
            <h3>The contract</h3>
            <ul className="s-body" style={{ display: "grid", gap: "0.7cqw", marginTop: "0.8cqw" }}>
              <li>✓ Not upgradeable; EIP-712 signed prices, each order id used once</li>
              <li>✓ Caps: 100 QUSDC an order, 2,000 a payment, 20 lines</li>
              <li>✓ Pause never blocks a refund or a reclaim</li>
              <li>✓ 49 Foundry tests: 4 invariants, the bill’s own address, and a fork of QIE mainnet through the real QIEDEX router</li>
            </ul>
          </div>
          <div className="s-card s-grow">
            <h3>The order engine</h3>
            <ul className="s-body" style={{ display: "grid", gap: "0.7cqw", marginTop: "0.8cqw" }}>
              <li>✓ A state machine enforced in SQL: a trigger refuses any move the map doesn’t allow</li>
              <li>✓ Idempotent at four layers, from unique keys to a chain read before signing</li>
              <li>✓ Unsure outcomes asked again at 15 s, 1 min, 5 min, then every 15 min</li>
              <li>✓ Each signed transaction saved before it is sent, so a restart never sends twice; 50 vitest tests</li>
            </ul>
          </div>
        </div>
        <Foot n={10}>Invariants: the balance covers what it owes; what it owes equals held orders plus drop pots; each order ends exactly once.</Foot>
      </Slide>

      {/* 11 · Business */}
      <Slide label="The business">
        <p className="s-kicker">Business potential</p>
        <h2 className="s-title">Paid by the provider’s commission, not by a fee.</h2>
        <div className="s-row s-mid">
          <div className="s-grow">
            <table className="s-table">
              <thead>
                <tr>
                  <th>Revenue</th>
                  <th>Today</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>VTpass API commission</td>
                  <td>MTN airtime 3% · TV 1.5–2% · electricity about 1–1.7%</td>
                </tr>
                <tr>
                  <td>Naira rate margin</td>
                  <td>1% under the reference rate</td>
                </tr>
                <tr>
                  <td>Fee line</td>
                  <td>₦0, shown on every price</td>
                </tr>
                <tr>
                  <td>Where it lands</td>
                  <td>A public treasury on QIE</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="s-grow" style={{ display: "grid", gap: "1.2cqw", alignContent: "start" }}>
            <div className="s-card">
              <h3>Who comes next</h3>
              <p className="s-body">
                Shops bring cash customers (they keep ₦15 on ₦1,000 of MTN). Brands and creators fund drops. Family
                abroad pays from links. Invites share the commission.
              </p>
            </div>
            <div className="s-card">
              <h3>The market</h3>
              <p className="s-body">
                Nigeria’s crypto economy: $38.1B, Jul 2025–Jun 2026. At least 14 Nigerian apps sell bills for crypto; none
                takes QIE, and none settles on delivery.
              </p>
            </div>
          </div>
        </div>
        <Foot n={11}>Sources: vtpass.com/commissions (API column, 20 Nov 2026); Chainalysis, Sub-Saharan Africa crypto adoption 2026.</Foot>
      </Slide>

      {/* 12 · Status and next */}
      <Slide ink label="Where it stands">
        <p className="s-kicker">Where it stands</p>
        <h2 className="s-title">Built end to end. Now on QIE mainnet.</h2>
        <div className="s-row s-mid">
          <div className="s-card s-grow">
            <h3>Live today</h3>
            <ul className="s-body" style={{ display: "grid", gap: "0.7cqw", marginTop: "0.8cqw" }}>
              <li>✓ todokupay.xyz: the app with passkey and guest sign-in, the free first bill, the scorecard, the docs</li>
              <li>✓ bridge.todokupay.xyz: ten chains into QIE and back</li>
              <li>✓ The escrow, the bill-address factory and the naira feed on QIE mainnet, verified</li>
              <li>✓ Bills run on VTpass’s test system until live access; the QIE, escrow and releases are real mainnet</li>
            </ul>
          </div>
          <div className="s-card s-grow">
            <h3>Next</h3>
            <ol className="s-steps" style={{ marginTop: "0.8cqw" }}>
              <li>VTpass switches on live API access (requested): a change of keys</li>
              <li>The first real ₦100 MTN airtime on live delivery</li>
              <li>First users from QIE Wallet, shops and drops</li>
              <li>Kenya and Ghana airtime when Fonbnk enables orders</li>
            </ol>
          </div>
        </div>
        <Foot n={12}>Not audited; amounts are capped. Nigeria’s central bank rules (§9.13) name a route for small teams: a licensee’s agent.</Foot>
      </Slide>

      {/* 13 · Team and links */}
      <Slide ink label="Team and links">
        <span className="s-mark">todoku</span>
        <div className="s-row s-grow" style={{ alignItems: "center" }}>
          <div className="s-grow">
            <p className="s-kicker">Team</p>
            <h2 className="s-hero" style={{ marginTop: "1cqw", fontSize: "4.4cqw" }}>
              Abubakr Jimoh
            </h2>
            <p className="s-lead">Designed and built Todoku: the contracts, the app, the worker and the docs.</p>
          </div>
          <table className="s-table" style={{ width: "44cqw" }}>
            <tbody>
              <tr>
                <td>App</td>
                <td className="s-mono">todokupay.xyz</td>
              </tr>
              <tr>
                <td>Bridge</td>
                <td className="s-mono">bridge.todokupay.xyz</td>
              </tr>
              <tr>
                <td>Docs</td>
                <td className="s-mono">todokupay.xyz/docs</td>
              </tr>
              <tr>
                <td>Code</td>
                <td className="s-mono">github.com/Blockchain-Oracle/todoku</td>
              </tr>
              <tr>
                <td>Telegram</td>
                <td className="s-mono">t.me/Todoku1_bot</td>
              </tr>
              <tr>
                <td>AI apps</td>
                <td className="s-mono">mcp.todokupay.xyz/mcp</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="s-motto" style={{ marginTop: 0 }}>
          Delivered, or your money back.
        </p>
        <Foot n={13}>届く · to arrive</Foot>
      </Slide>
    </main>
  );
}
