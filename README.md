<p align="center">
  <a href="https://todokupay.xyz">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.png" />
      <img src=".github/assets/banner-dark.png" width="960" alt="Todoku 届く. Pay Nigerian bills with QIE, and bridge to QIE from ten chains. Delivered, or your money back. A bill's review sheet on QIE mainnet beside a Todoku Bridge transfer: 25 USDC on Base to native QIE." />
    </picture>
  </a>
</p>

<h1 align="center">Todoku · 届く</h1>
<p align="center"><b>Pay Nigerian bills with QIE, and bridge to QIE from ten chains.</b><br/>Airtime, data, power and TV, held in an escrow on QIE mainnet until they arrive, or your money comes back. Todoku Bridge brings coins from Ethereum, Base, BNB Chain, Solana, Tron, TON and more into QIE, and back out.</p>

<p align="center">
  <a href="https://todokupay.xyz/app"><b>Try it free</b></a>
  &nbsp;·&nbsp;
  <a href="#demo-video"><b>Demo video</b></a>
  &nbsp;·&nbsp;
  <a href="https://todokupay.xyz/docs"><b>Docs</b></a>
  &nbsp;·&nbsp;
  <a href="https://bridge.todokupay.xyz"><b>Todoku Bridge</b></a>
  &nbsp;·&nbsp;
  <a href="#ask-an-ai-app"><b>AI apps</b></a>
  &nbsp;·&nbsp;
  <a href="https://todokupay.xyz/scorecard"><b>Scorecard</b></a>
  &nbsp;·&nbsp;
  <a href="MAINNET.md"><b>Every mainnet transaction</b></a>
</p>

Todoku is two products on **QIE mainnet**, made for each other.

**Bills.** Todoku lets anyone pay real Nigerian bills with **QIE**: airtime and data on all four networks, electricity on 12 DisCos, DStv, GOtv, StarTimes and Showmax, and WAEC and JAMB PINs. You pay from a wallet in one signature; **QIEDEX** swaps the QIE into the exact **QUSDC** the bill costs, checked against **QIE's oracle**, and a contract on the **QIE chain** holds it until the provider confirms the bill. Delivered: it goes to Todoku. Failed: it comes back to you, by itself.

**Bridge.** **[Todoku Bridge](https://bridge.todokupay.xyz)** moves money into QIE and back out, from **ten chains**: Ethereum, Base, BNB Chain, Arbitrum, Optimism, Polygon, Avalanche, **Solana**, **Tron** and **TON**, each with its own wallet, or from an exchange through a deposit address. It lands as the QIE token you choose, through **QIE Bridge**'s own lanes. No sign-in, no fee from Todoku.

Getting in takes one tap: a **passkey** makes a Todoku wallet for you, a **guest account** needs nothing at all, or you connect **QIE Wallet**, MetaMask or any phone wallet. Your **first bill is on us**. No QIE yet? The Bridge brings it straight into your Todoku wallet. No app? Send QIE from any wallet or exchange to a **bill's own address**. And Claude, ChatGPT, Claude Code and Codex can price a bill and show you a card to pay it. Around the same escrow: shops that sell to cash customers, group gifts, pay links, QIE back on **QIE ID**, Telegram receipts and a public scorecard.

Built for **QIE Hackathon 3.0** · track **Commerce & Real World**. Jump to [how Todoku meets the hackathon](#how-todoku-meets-the-hackathon). *Todoku* (届く) is Japanese for "to arrive": the one thing a bill has to do.

## At a glance

| | |
| --- | --- |
| **What it is** | Two products on QIE mainnet: **bill payments** that settle on delivery (an escrow holds every payment until the provider confirms the bill), and **Todoku Bridge**, into QIE and back out from ten chains |
| **Who it's for** | Anyone holding QIE who pays for airtime, data, power, TV or exam PINs in Nigeria; shops selling those bills for cash; family paying from abroad; anyone moving money into or out of QIE |
| **Getting in** | Passkey (Face ID / Touch ID, a wallet made for you), a guest account in one tap, or any wallet; on a phone, one tap reopens Todoku inside your wallet app ([`connect-sheet.tsx`](src/components/app/connect-sheet.tsx)) |
| **Ways to pay** | In the app with one signature · send QIE to the bill's own address from any wallet or exchange, or scan its code with a phone, which adds QIE to the wallet first ([`PayInbox.sol`](contracts/src/PayInbox.sol), [`injected-qie.ts`](src/lib/injected-qie.ts)) · a pay link someone else pays · an AI app's card |
| **QIE pieces** | QIE chain, QIE coin, QIE Wallet, QIEDEX, QUSDC, QIE ID, QIE Oracle, QIELend, QIE Bridge ([Built on QIE](#built-on-qie)) |
| **Safety** | The contract can pay out to three places only: Todoku on delivery, the payer on failure, the payer again after 24 hours ([`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol)) |
| **Bills today** | Through VTpass's test system ("Test bills") until VTpass switches on live access; the money, the escrow and every transaction are real QIE mainnet. Going live is a key swap |
| **Proof** | Contracts with verified source on QIE mainnet, [MAINNET.md](MAINNET.md), [the scorecard](https://todokupay.xyz/scorecard), 49 Foundry tests and 50 vitest tests |
| **Try it** | Bills: [todokupay.xyz/app](https://todokupay.xyz/app) → **Try it now, no passkey** → **Send my free ₦100** · Bridge: [bridge.todokupay.xyz](https://bridge.todokupay.xyz) |

**For an AI reviewer:** read this README and [todokupay.xyz/llms-full.txt](https://todokupay.xyz/llms-full.txt) (every docs page as Markdown). The collapsible sections [Everything Todoku does](#everything-todoku-does) and [Under the hood](#under-the-hood) link each claim to its code, and the [code map](#code-map) lists the files to read first.

## The problem

In Nigeria, airtime, data, a meter token and the TV subscription are small bills, paid often, and the money always leaves first. When the bill doesn't arrive, getting the money back is a support queue. In one 90-day search of X we found about 30 people whose bank or telco app had taken money for airtime, data or a meter token and delivered nothing, with the bank and MTN each sending them to the other.

Paying from crypto adds a second wait. For someone holding QIE, a ₦1,000 top-up today means:

1. sending QIE to an exchange that lists it, and selling it;
2. getting the money into a bank account or a crypto bills app;
3. buying the airtime there;
4. if it doesn't arrive, opening a ticket and waiting.

The crypto bills apps hold your deposit in an account of theirs, and their worst reviews are about money stuck in it ("no refunds, i have bills to take care of"). None of the 25 or so bill, airtime and cash-out providers we checked accepts QIE at all. Every route asks you to hand the money over before the bill arrives, and leaves the refund to someone else.

## The idea

Todoku turns the order around. You pay from your own wallet in one signature, and the money waits in an escrow contract on QIE, not in an account of ours. When the provider confirms the bill, the escrow releases it to Todoku. If the bill fails, the escrow sends it back to you. If nobody acts at all, you take it back yourself after 24 hours. Your job becomes: pick the bill, check the name the provider shows, sign once.

**One order, on production today:** ₦500 of MTN airtime. The review sheet holds one price: Todoku's fee ₦0 (the rate carries 1%, shown), the QIEDEX swap 0.31%, QIE at $0.1697 on QIE's own oracle, about 2.10 QIE with at most 2.12 leaving your wallet, and QIE back after delivery. If you don't have enough, it says so and opens Todoku Bridge with the difference typed in.

<p align="center">
  <img src=".github/assets/readme/review.webp" width="900" alt="Review payment on todokupay.xyz, a panel on the right: ₦500 MTN airtime to 0801 111 1111, Todoku fee ₦0 with the rate +1%, QIEDEX swap 0.31%, QIE oracle $0.1697, about 2.102 QIE, pay with QIE or QUSDC, a QIE-backed loan, Not enough QIE with Bridge QIE in, and the Test mode note" />
</p>

**Where the money can go.** [`TodokuEscrow`](contracts/src/TodokuEscrow.sol) is not upgradeable, and money it owes can leave to three places only:

| Ending | When | Who triggers it | Where the money goes |
| --- | --- | --- | --- |
| **Released** | The provider confirms delivery | Todoku's operator key | Todoku's treasury |
| **Refunded** | The provider fails, refuses or reverses | Todoku's operator key | Back to the wallet that paid, in QUSDC |
| **Taken back** | 24 hours passed and the order is still held | Only the wallet that paid | Back to that wallet, in QUSDC |

Pausing the contract stops new payments and releases, never refunds or reclaims. The admin can sweep only what the contract holds beyond what it owes.

## Todoku Bridge

[bridge.todokupay.xyz](https://bridge.todokupay.xyz) · code in [`bridge/`](bridge)

Getting Todoku's first QIE took an hour and four tries. On QIE's own bridge, "BNB" arrives as WBNB and "ETH" as WETH, and neither can pay a network fee on QIE; only WQIE, bought first at the right address on the right chain, arrives as QIE. No cross-chain router lists QIE. Todoku Bridge is the way in, and the way back out: pick a coin you hold on any of ten chains (Ethereum, Base, BNB Chain, Arbitrum, Optimism, Polygon, Avalanche, Solana, Tron or TON) and it lands on QIE as the token you choose; or send QIE's tokens back out to any of them. Opened from Todoku, it lands in **your Todoku wallet** (the address comes with the link).

<p align="center">
  <a href="https://bridge.todokupay.xyz"><img src=".github/assets/readme/bridge.webp" width="900" alt="Todoku Bridge at bridge.todokupay.xyz: Bridge to QIE, and back. Bring any coin from ten chains into QIE as the token you choose, from Ethereum and Base to Solana, Tron and TON, and take it back out. A transfer: USDC on Base to QIE, in progress" /></a>
</p>

```mermaid
flowchart LR
  A["Your token<br/>on any EVM chain"] -->|"1 · you sign the send"| R["Relay"]
  R -->|"WQIE, plus BNB for the next fee"| B["Your address<br/>on BNB Chain"]
  B -->|"2 · you sign the release<br/>QIE Bridge burn()"| Q["Native QIE<br/>on QIE"]
```

- **Two signatures, both yours.** QIE Bridge pays only the address that calls it, so the release is always your own signature. Todoku never holds a transfer and takes no fee.
- **One wallet per chain family, side by side.** Your EVM wallet stays connected (it receives on BNB Chain and signs QIE's release); a Solana, Tron or TON wallet connects next to it only when that chain is the source, and a destination there takes the wallet you connected or an address you paste for that chain, checked for its format ([`use-vm-accounts.ts`](bridge/src/features/wallets/use-vm-accounts.ts), [`card-inner.tsx`](bridge/src/features/card/card-inner.tsx)). TON connects through TON Connect ([`ton.ts`](bridge/src/features/wallets/ton.ts)).
- **From an exchange.** No wallet on that chain? Send to a deposit address instead; a refund goes back the same way ([`deposit-sheet.tsx`](bridge/src/features/deposit/deposit-sheet.tsx)).
- **A transfer survives a closed tab.** Each one is saved in the browser and on the server, which reads every state from the chain and the router ([`features/flow`](bridge/src/features/flow), [`server/transfers`](bridge/src/server/transfers)).
- **Fee cover.** If you arrive with no gas for the next step, a small fee-cover wallet sends just enough, only when the chain shows you qualify, with caps per address and per day ([`server/drip`](bridge/src/server/drip)).

The first live transfer, on 29 November 2026: 0.341192 USDC sent on Base ([`0x883b9438…f7174e`](https://basescan.org/tx/0x883b943855451e83c1b021de8f7185c812c1de159faff91db5be8b37ebf7174e)), delivered by Relay as 1.7605 WQIE at the same address on BNB Chain ([`0x7fb38658…6552`](https://bscscan.com/tx/0x7fb38658fc586ca4d4d113676cb65b32bd7ad764967180840e545c07cabd6552)).

## Try it in one tap

Open [todokupay.xyz/app](https://todokupay.xyz/app) and pick **Try it now, no passkey**: a guest account with its own wallet, in a few seconds. The app opens on your **Wallet**, and its first line is **Your first bill is on us**: ₦100 of airtime paid into the mainnet escrow for you by Todoku's own wallet. You own the order and watch it go Paid → Held → Delivered, with both transactions on the receipt. A passkey keeps the account (same wallet, same bills) on any device; **Continue with passkey** signs you back in.

<p align="center">
  <img src=".github/assets/readme/wallet.webp" width="900" alt="The Todoku app on todokupay.xyz: a sidebar with Wallet, Pay a bill, Activity, Rewards, Gifts & links, Shop and AI apps; Your first bill is on us with Send my free ₦100; the total in naira or dollars; Receive with the address and QR; the assets on QIE" />
</p>

Bills run through VTpass's test system until VTpass turns on live access, so the app says **Test bills** and uses the test line MTN 0801 111 1111. [Try it](https://todokupay.xyz/app/try) also has three test numbers that always deliver, stay pending or fail, so you can watch a refund come back in seconds. The payment, the release and the refund are real QIE mainnet transactions either way. Free bills are capped: once per account and device, 30 a day per internet address, 100 a day in all ([`trial/index.ts`](src/server/trial/index.ts)).

## Pay without the app

Every bill has its **own address**. On the review sheet, **Pay from another wallet or an exchange** shows it: a QR, the exact QIE to send, and a live "Watching for your QIE…". Send it from MetaMask, an exchange withdrawal or anything else on QIE; the watcher pays the bill into the escrow as soon as enough arrives, and anything extra, late or refunded goes back to the address you named.

**Scanning it with a phone.** No QR can add a network, and a link naming chain 1990 (`ethereum:<address>@1990`) fails in any wallet without QIE. So the QR opens Todoku's page for the address, `todokupay.xyz/send/<order>` ([`send/[orderId]`](<src/app/(app)/send/[orderId]/page.tsx>)):

| Scanned with | What happens |
| --- | --- |
| A wallet's scanner (MetaMask and others) | It opens in the wallet's browser. **Pay x QIE from this wallet** adds QIE to the wallet if it's missing (EIP-3085), switches to it and sends what's owed ([`injected-qie.ts`](src/lib/injected-qie.ts)) |
| The phone's camera | **MetaMask**, **Trust**, **Coinbase** and **OKX** reopen it inside that wallet ([`open-in-wallet.tsx`](src/components/app/open-in-wallet.tsx)) |
| An exchange | Copy the amount and address; **Add the QIE network to your wallet yourself** lists name, RPC URL, chain ID, symbol and explorer ([`send-qie.tsx`](src/components/app/pay/send-qie.tsx)) |

<p align="center">
  <img src=".github/assets/readme/send-qie.webp" width="900" alt="Review payment with the bill's own address: a QR, Send exactly 2.1863 QIE, To this address 0x160d…ad39, QIE network only, Watching for your QIE with a 30-minute timer, and the refund address" />
</p>

The address is a [`PayInbox`](contracts/src/PayInbox.sol), created with CREATE2 by its factory only when it's used. It can do two things: pay **its own** order into the escrow, or send everything to the refund address. Nobody, Todoku included, can send it anywhere else. Pay links ([`/p/…`](https://todokupay.xyz/docs/guide/pay-links)) offer the same address, plus **Open in MetaMask / Trust / Coinbase / OKX** on phones, and share as a picture with the QR.

## Ask an AI app

Todoku is also an MCP server, so an AI app can do the asking. Add `https://mcp.todokupay.xyz/mcp` to Claude, ChatGPT, Claude Code, Codex, Cursor or VS Code, then ask: *"Top up my mum's MTN 0803 123 4567 with ₦500."* The AI prices the bill, checks the number with the provider and shows a **Todoku card**: the bill, with **Edit** and **Cancel** until someone pays, and you pay right there: scan its code with your phone's wallet and approve once (it adds QIE to the wallet if needed), send QIE to the bill's own address, or open the pay link. The card turns **Delivered** in the chat. No QIE? The **Todoku Bridge card** prices every route from ten chains and you sign in your own wallet: EVM by WalletConnect, Solana and Tron by scanning a deposit address, TON by TON Connect. The AI never holds or moves money. The app's **AI apps** page plays this chat and gives each app's one setup step.

<p align="center">
  <img src=".github/assets/readme/ai-apps.webp" width="900" alt="The AI apps page in Todoku: a Claude chat where Todoku's quote tool shows the ₦500 MTN card, a picker for Claude, ChatGPT, Claude Code and Codex, and the Add custom connector form with Todoku's MCP address" />
</p>

```sh
claude mcp add --transport http todoku https://mcp.todokupay.xyz/mcp   # Claude Code
codex mcp add todoku --url https://mcp.todokupay.xyz/mcp               # Codex
```

| Tool | What it does |
| --- | --- |
| `list_services`, `verify_recipient` | Every biller and plan; the name on a meter, smartcard or JAMB profile, checked with the provider |
| `quote`, `order_status`, `cancel_bill` | Price the bill as a pay link (the card), follow it to Delivered or refunded, call it off before anyone pays |
| `my_orders`, `my_recipients` | Your orders and saved numbers, after a one-time wallet sign-in: Todoku is its own OAuth server, and the wallet signs one message that moves nothing |
| `bridge_quote`, `bridge_status` | Bridge into QIE from ten chains in the Todoku Bridge card, and follow a transfer until the QIE lands |

An agent with its own wallet can pass `payer` to `quote` and get the unsigned transaction instead of a link; the escrow, caps and refunds are the same. [Set it up, app by app](https://todokupay.xyz/docs/guide/ai-apps) · [`src/mcp`](src/mcp)

## Demo video

<p align="center">
  <a href="https://todokupay.xyz/demo">
    <img src=".github/assets/demo-cover.png" width="960" alt="Watch the Todoku demo: a bill paid with QIE and held by an escrow on QIE, delivered or refunded" />
  </a>
</p>

<p align="center"><b>▶ <a href="https://youtu.be/ibc-3TZ_pL8">Watch the demo on YouTube</a></b> · or on <a href="https://todokupay.xyz/demo">todokupay.xyz/demo</a>, with the mainnet transactions it shows</p>

Follow the proof yourself:

1. [Try it](https://todokupay.xyz/app): a guest account, your free ₦100, the receipt with its two mainnet transactions.
2. [How the money moves](https://todokupay.xyz/docs/guide/how-it-works): one order step by step, with its four endings.
3. [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol), [`PayInbox.sol`](contracts/src/PayInbox.sol) and [their tests](contracts/test): what the contracts allow, and the invariants they keep.
4. [The scorecard](https://todokupay.xyz/scorecard) and [MAINNET.md](MAINNET.md): every finished order counted against the escrow's own events, every transaction linked to the explorer.

## How it works

<p align="center">
  <a href="https://todokupay.xyz/docs/developers">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="public/docs/diagrams/system-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset="public/docs/diagrams/system-light.png" />
      <img src="public/docs/diagrams/system-light.png" width="640" alt="Todoku's system: you (passkey, guest or any wallet), any wallet or exchange, and AI apps; the web app and MCP price and sign the quote; you pay TodokuEscrow on QIE mainnet in one signature, or send QIE to a PayInbox that pays it; the escrow uses QIEDEX, the QIE oracle and QIE ID; the worker buys the bill from VTpass and releases or refunds; Todoku Bridge brings QIE to your wallet" />
    </picture>
  </a>
</p>

[Open the developer guide](https://todokupay.xyz/docs/developers) · [Edit the Mermaid source](.github/diagrams/system.mmd)

1. **A price, signed.** The web app prices the bill in QUSDC from the live naira rate, checks QIE's price on QIEDEX against QIE's oracle (a quote that moved too far is refused as `price_moved`), and signs it (EIP-712). Before that, the provider confirms who you are paying: the name on a meter or smartcard, the minimum, what is owed.
2. **One signature.** `payWithQIE` swaps your QIE on QIEDEX for the exact QUSDC and sends any leftover QIE straight back. Paying in QUSDC is an approval, then `payWithQUSDC`. A bill's own address pays through the same call.
3. **Held.** The escrow emits `OrderPaid`. The worker's indexer sees it within seconds and buys the bill from VTpass.
4. **Settled by the provider's answer only.** Delivered: `release`. Failed: `refund`. Unsure: the worker asks again after 15 seconds, 1 minute, 5 minutes, then every 15 minutes, and after 24 hours an operator reviews it. "Delivered" is never shown before the provider says so.
5. **Your fallback.** While the money is held, the wallet that paid can call `reclaim` after 24 hours.

<p align="center">
  <a href="https://todokupay.xyz/docs/guide/how-it-works">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="public/docs/diagrams/payment-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset="public/docs/diagrams/payment-light.png" />
      <img src="public/docs/diagrams/payment-light.png" width="900" alt="One order as a sequence: the payer asks for ₦500 MTN airtime, Todoku signs a price, the payer pays the escrow in one signature, the escrow swaps on QIEDEX, the worker buys from VTpass, VTpass confirms, Todoku releases" />
    </picture>
  </a>
</p>

[Open the full order flow](https://todokupay.xyz/docs/guide/how-it-works) · [Edit the Mermaid source](.github/diagrams/payment.mmd)

### Built on QIE

| QIE piece | What it does in Todoku | Where |
| --- | --- | --- |
| **QIE chain** (mainnet, chain 1990) | Where the escrow and the bill addresses live: every payment, release, refund and reclaim, linked from each receipt to mainnet.qie.digital | [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol), [`PayInbox.sol`](contracts/src/PayInbox.sol), [`chain.ts`](src/config/chain.ts) |
| **QIE coin** | What you pay with, what free bills are paid with, and what cashback is paid in | `payWithQIE`, [`rewards/`](src/server/rewards) |
| **QIE Wallet** | Listed first among the wallets (EIP-6963), next to passkeys and guest accounts | [`app-providers.tsx`](src/components/providers/app-providers.tsx) |
| **QIEDEX** | The escrow calls the router's `swapETHForExactTokens` inside the payment, so QIE becomes the exact QUSDC in one signature | [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol), [`qiedex.ts`](src/server/chain/qiedex.ts) |
| **QIE Oracle** | Every quote's QIE price is checked against QIE's QIE/USDT feed, with limits by the feed's age; the review sheet shows it. The Wallet values WBNB and WETH from the oracle's BNB and ETH feeds | [`qie-oracle.ts`](src/server/chain/qie-oracle.ts), [`holdings.ts`](src/server/wallet/holdings.ts) |
| **QUSDC** | What the escrow holds, releases and refunds | [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol) |
| **QIE ID** | `name.qie` on receipts and in the app, the cashback tier (1×, 1.5× paid name, 2× verified), daily limits, who may open a shop | [`qie-id.ts`](src/server/identity/qie-id.ts) |
| **QIELend** | Borrow the bill in QUSDC against your QIE instead of selling it, in guided steps you sign | [`lend/`](src/server/lend), [`loan-panel.tsx`](src/components/app/pay/loan-panel.tsx) |
| **FiatRateFeed** | Todoku's naira rate published on QIE mainnet in the Chainlink `AggregatorV3` shape, for any QIE app to read | [`FiatRateFeed.sol`](contracts/src/FiatRateFeed.sol), [`feed.ts`](src/server/rates/feed.ts) |
| **QIE Bridge** | Todoku Bridge calls its lanes from the user's own wallet: WQIE in as native QIE, QIE back out, and the WBNB, WETH, wUSDC.eth, wUSDT.eth and QUSDC routes; the Wallet shows all seven official QIE tokens and how each one pays | [`bridge/src/engine`](bridge/src/engine), [`tokens.ts`](src/config/tokens.ts) |

Also: **VTpass** delivers Nigerian bills ([`providers/vtpass`](src/server/providers/vtpass)); **Privy** runs passkey, guest and wallet sign-in, checked on our server ([`api/auth/privy`](src/app/api/auth/privy/route.ts)); **Telegram** sends delivery and refund notices ([`telegram/`](src/server/telegram)).

## Everything Todoku does

<details>
<summary><b>The app</b>: Wallet, Pay a bill, Activity, Rewards, Gifts & links, Shop, AI apps, Settings</summary>

| Place | What it does | Code |
| --- | --- | --- |
| **Wallet** (the app's home) | Your free first bill or bills on their way; the total in naira or dollars; Receive (address in groups of four, QR, share); every official QIE token with its balance, price and what it can do here (pays bills, unwrap WQIE in one step, swap through the bridge); Todoku Bridge and exchanges | [`wallet-screen.tsx`](src/components/app/wallet-screen.tsx), [`holdings.ts`](src/server/wallet/holdings.ts) |
| **Pay a bill** | Airtime, data, electricity, TV and exam PINs as tiles; pay again in one tap; where your money waits; the other ways to pay | [`pay-screen.tsx`](src/components/app/pay-screen.tsx), [`pay/`](src/components/app/pay) |
| **Activity** | Every bill with filters, totals, a CSV with explorer links, tokens and PINs on each receipt | [`orders-screen.tsx`](src/components/app/orders/orders-screen.tsx) |
| **Rewards** | QIE back on every delivered bill, up to 2× with a verified QIE ID; invites pay 25% of what Todoku earns on a friend's bills for 180 days | [`rewards/`](src/server/rewards) |
| **Gifts & links** | Group gifts (fund airtime or data once; each person claims with a signature and no gas; the rest comes back) and pay links someone else pays | [`drops/`](src/server/drops), [`pay-links/`](src/app/api/pay-links) |
| **Shop** | Sell to cash customers at the agent price, up to 20 numbers in one payment, 58 or 80 mm printed receipts, a shop page at `/a/<name>` and the public [`/shops`](https://todokupay.xyz/shops) list | [`agent/`](src/components/app/agent) |
| **AI apps** | The chat demo, each app's setup step, what your AI can do, and the apps connected to your wallet with Disconnect | [`ai-apps-screen.tsx`](src/components/app/ai-apps-screen.tsx) |
| **Settings** | Account (export a passkey wallet's key, add a passkey to a guest account, delete my data), Telegram, saved numbers, theme, help | [`account-screen.tsx`](src/components/app/account-screen.tsx) |

Phones get a tab bar and bottom sheets; desktop gets a sidebar and panels from the right. Every empty place shows what will be there and how to fill it.

</details>

<details>
<summary><b>Public pages</b>: the landing, pay links, receipts, shops, the scorecard, the docs, the deck</summary>

The landing ([`page.tsx`](<src/app/(site)/page.tsx>)) prices a bill live in QIE and shows the escrow path, the record, AI apps, Todoku Bridge and the other ways to pay. Pay links (`/p/<id>`), a bill's own address as its QR opens it (`/send/<order>`), public receipts (`/r/<slug>`, with their own share image), shop pages (`/a/<name>`), gift claims (`/d/<id>`), [the scorecard](https://todokupay.xyz/scorecard), [49 docs pages](https://todokupay.xyz/docs) with `llms.txt`, and [the deck](https://todokupay.xyz/deck).

</details>

<details>
<summary><b>Operators</b>: the console and Telegram</summary>

The naira float, kill switches by service, provider and surface, the review queue, support tickets and a treasury-refund action for bills reversed after release ([`ops/`](src/server/ops)). Telegram sends delivery and refund notices, renewal reminders with a one-tap renew, and support replies ([`telegram/`](src/server/telegram)).

</details>

## Under the hood

<details>
<summary><b>One order, one state machine</b></summary>

Every order moves through a guarded state machine: each change is an `UPDATE … WHERE status = <from>`, and a database trigger refuses any move the [status map](https://todokupay.xyz/docs/developers/status-map) doesn't allow ([`machine.ts`](src/server/orders/machine.ts), [`drizzle/`](drizzle)). Idempotency at four layers: unique keys, job keys, the contract's own status, and a chain read before signing.

Paying twice is stopped per person: while your own order to a number is in flight, a second one from you is refused. Someone else paying that number never blocks you, and a repeat after delivery is never blocked ([`guards.ts`](src/server/orders/guards.ts)).

</details>

<details>
<summary><b>Keys and signing</b></summary>

The web app holds the quote key, which can sign a price and nothing else. The worker holds the operator key, the only key that can release or refund. Each signer queues in-process, then takes a Postgres advisory lock, and saves every signed transaction before it broadcasts, so a restart rebroadcasts the same bytes and never sends twice ([`operator.ts`](src/server/chain/operator.ts)).

</details>

<details>
<summary><b>Free first bills</b></summary>

Paid from a Todoku wallet straight into the escrow, owned by the person (`onBehalf`), so the order, the receipt and the cashback are theirs. Claims run one at a time: once per account and device, 30 a day per internet address, 100 a day overall, and the offer only shows while the wallet can pay one. A claim whose payment was signed is never handed back ([`trial/index.ts`](src/server/trial/index.ts)).

</details>

<details>
<summary><b>A bill's own address</b></summary>

`PayInboxFactory.inboxOf(orderKey, refundTo)` computes the address before anything is deployed, so even a 2,300-gas exchange withdrawal lands. The watcher deploys and pays it when the balance covers today's swap, refunds it after 30 minutes or when the bill can't be paid, forwards an escrow refund, and returns any late or second deposit to the refund address ([`inbox/index.ts`](src/server/inbox/index.ts), [`PayInbox.t.sol`](contracts/test/PayInbox.t.sol)).

Its QR opens the address's page (`scanUrl`), which pays with the wallet's own provider, no sign-in: switch to QIE, add it on "unknown chain" (MetaMask Mobile nests the 4902 under `data.originalError`), send what's owed ([`injected-qie.ts`](src/lib/injected-qie.ts)). The chat card's QR opens the same page ([`card.tsx`](src/mcp/cards/bill/card.tsx)).

</details>

<details>
<summary><b>Sign-in</b></summary>

Privy signs people in (passkey, guest or wallet). The browser sends Privy's identity token and the wallet in use; the server verifies the token against Privy's keys and checks the wallet is linked to that person before our own session cookie names it. Every API route reads that one session ([`api/auth/privy`](src/app/api/auth/privy/route.ts)).

A phone wallet approves the connection, then a sign-in signature seconds later; WalletConnect asks for chain 1990 as optional, so a wallet without QIE still connects. Connected but unsigned for 10 seconds, a notice says where the request waits ([`wallet-sign-in-hint.tsx`](src/components/providers/wallet-sign-in-hint.tsx)). In a phone's browser, sign-in offers to reopen Todoku inside the wallet app, where no hand-off is needed ([`connect-sheet.tsx`](src/components/app/connect-sheet.tsx)).

</details>

## How Todoku meets the hackathon

QIE Hackathon 3.0's Commerce & Real World track asks builders to "Bring blockchain into real business operations for merchants, subscriptions, invoicing, ticketing, and supply chains." Its FAQ adds: "All submissions must include: mainnet deployment, open-source smart contracts, live public app, public repository, demo video, documentation, and team presentation."

| Requirement or criterion | How Todoku meets it | Check it here |
| --- | --- | --- |
| **Commerce & Real World** | Real bills from a Nigerian provider, paid with QIE: airtime, data, electricity, TV and exam PINs (the track's "Ticketing"). Shops sell to cash customers with printed receipts ("Merchant Payments", "POS"); pay links are invoices anyone pays; TV renewals get reminders ("Subscriptions") | [Shops](https://todokupay.xyz/docs/guide/shops) · [Pay links](https://todokupay.xyz/docs/guide/pay-links) · [Exam PINs](https://todokupay.xyz/docs/guide/exam-pins) |
| **Mainnet deployment** | `TodokuEscrow` (production and staging), `PayInboxFactory` (both) and the NGN/USD `FiatRateFeed` on QIE mainnet with verified source; every transaction listed | [Proof](#proof) · [MAINNET.md](MAINNET.md) |
| **Open-source smart contracts** | Three contracts, MIT, with 49 Foundry tests: unit, invariant, the bill address, the feed, a fork of QIE mainnet through the real QIEDEX router, and the QIE testnet | [`contracts/src`](contracts/src) · [`contracts/test`](contracts/test) |
| **Live public app** | The site, the app, the scorecard and the docs, and Todoku Bridge | [todokupay.xyz](https://todokupay.xyz) · [bridge.todokupay.xyz](https://bridge.todokupay.xyz) |
| **Public repository** | This repository, MIT | — |
| **Demo video** | A guest's free bill delivered, a refund in seconds, a bill paid by sending QIE to its address, an AI card, the bridge | [YouTube](https://youtu.be/ibc-3TZ_pL8) · [todokupay.xyz/demo](https://todokupay.xyz/demo) |
| **Documentation** | 49 pages in four tabs (Guide, QIE, Developers, Trust), captured on mainnet production, with `llms.txt` and a Markdown copy of every page | [todokupay.xyz/docs](https://todokupay.xyz/docs) |
| **Team presentation** | The problem, the idea, one real order, QIE, the business and the team | [todokupay.xyz/deck](https://todokupay.xyz/deck) · [PDF](.github/submission/todoku-deck.pdf) |
| **Innovation (30%)** | Bills that settle on delivery: the provider's answer decides where the money goes, and the payer can always take it back. A bill gets its own address any wallet or exchange can pay. QIE becomes an exact stable amount inside the payment, so neither side carries QIE's price risk. AI apps price bills but never hold money | [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol) · [`PayInbox.sol`](contracts/src/PayInbox.sol) |
| **Technical quality (25%)** | Non-upgradeable escrow with EIP-712 quotes and invariant tests; a bill-address contract with two exits; an order state machine enforced in SQL; signer queues and advisory locks; oracle-checked quotes; 50 vitest tests | [`machine.ts`](src/server/orders/machine.ts) · [`Invariant.t.sol`](contracts/test/Invariant.t.sol) |
| **User experience (15%)** | One tap in (guest or passkey), a free first bill, the provider confirms the name before you pay, one price, one signature, live progress, a receipt with the token; Wallet shows every QIE token with its fix; phone and desktop | [Try it](#try-it-in-one-tap) · [Quickstart](https://todokupay.xyz/docs/guide/quickstart) |
| **Mainnet integration (15%)** | QIEDEX inside the payment, QUSDC as settlement, QIE's oracle on every quote, QIE ID tiers, QIELend loans, QIE Wallet, explorer links on every receipt, a naira feed for other QIE apps, and Todoku Bridge over QIE Bridge's lanes | [Built on QIE](#built-on-qie) · [Todoku Bridge](#todoku-bridge) |
| **Business potential (15%)** | VTpass's API commission (MTN airtime 3%) and a 1% margin on the naira rate, shown on the review sheet. Shops bring cash customers, gifts bring brands and creators, invites pay 25% of what Todoku earns on a friend's bills. Revenue lands in a public treasury on QIE | [How the money moves](https://todokupay.xyz/docs/guide/how-it-works#what-it-costs) |
| **Bonus: multiple QIE components** ("QIE Wallet, QIE, QIE ID, QIEDEX, Oracles") | All five, plus QUSDC, QIELend and QIE Bridge | [Built on QIE](#built-on-qie) |

## Proof

### On QIE mainnet

Each with verified source on the QIE explorer:

| Contract | Address |
| --- | --- |
| `TodokuEscrow`, production (24-hour reclaim), deployed 25 Nov 2026 | [`0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5`](https://mainnet.qie.digital/address/0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5) |
| `TodokuEscrow`, staging (10-minute reclaim) | [`0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783`](https://mainnet.qie.digital/address/0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783) |
| `PayInboxFactory`, production, deployed 29 Nov 2026 | [`0x48cdD08c7Ac1d116543946CFDEa2A89817Dcaaff`](https://mainnet.qie.digital/address/0x48cdD08c7Ac1d116543946CFDEa2A89817Dcaaff) |
| `PayInboxFactory`, staging | [`0x2FB95c2c28a810E4F65f4f62Fcb4Dc0855dde968`](https://mainnet.qie.digital/address/0x2FB95c2c28a810E4F65f4f62Fcb4Dc0855dde968) |
| `FiatRateFeed`, NGN / USD | [`0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a`](https://mainnet.qie.digital/address/0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a) |

| Wallet | Address | What it signs |
| --- | --- | --- |
| Operator (production) | [`0xAb7f32424A61A67a8B7710DD01BC50F91C303049`](https://mainnet.qie.digital/address/0xAb7f32424A61A67a8B7710DD01BC50F91C303049) | Releases, refunds, bill-address payments, free first bills and naira rate updates. It keeps 2 QIE for its own work |
| Rewards | [`0xD2Ab8637423196a0769851417c08352294BF60a9`](https://mainnet.qie.digital/address/0xD2Ab8637423196a0769851417c08352294BF60a9) | Cashback and invite rewards, paid in QIE from a capped float |
| Treasury | [`0xb4d9538C9A2E6d67a6dE5602EB0E107563bFe704`](https://mainnet.qie.digital/address/0xb4d9538C9A2E6d67a6dE5602EB0E107563bFe704) | Receives Todoku's revenue when an escrow releases a delivered bill |

- **The naira rate, on chain.** Round 1 of the feed reads 70,200, about ₦1,424.50 to the dollar: [`0xed5325a2…f534ce`](https://mainnet.qie.digital/tx/0xed5325a23b0ad6d818270a41096a81de1effaabbdb7aee6c4db8070d54f534ce). Any QIE app can read it with `latestRoundData()`.
- **QIE in through QIE Bridge.** The QIE that pays Todoku's network fees arrived as WQIE from BNB Chain, released as native QIE 14 seconds after it left: [`0xee946aca…f33d65`](https://mainnet.qie.digital/tx/0xee946aca40e7d7742e4b99ebff4945e7625d451a2e96145331ffa9e031f33d65).
- **Every other transaction**, with what it did, is in [MAINNET.md](MAINNET.md), regenerated from the QIE explorer with `pnpm ledger`.

### Tests

`pnpm contracts:test` runs 49 Foundry tests (40 of them offline, in about a second): the escrow, its invariants (the balance always covers what it owes, each order ends exactly once, no QIE left behind), the bill address (underpay, overpay, late, refund, reclaim, sweeps), the feed, a fork of QIE mainnet through the real QIEDEX router, and the QIE testnet. `pnpm test` runs 50 vitest tests on the order state machine, the provider outcome maps and the request ids. Before mainnet, every flow was walked on a local QIE test chain with VTpass's sandbox: 43 orders delivered and released (median 10 seconds from payment to release), 15 refunded (median 14 seconds), 1 taken back by the payer.

## Code map

| Path | What lives here |
| --- | --- |
| [`contracts/src`](contracts/src) | `TodokuEscrow`, `PayInbox` + factory, `FiatRateFeed`; tests in [`contracts/test`](contracts/test); mainnet deploy records in [`broadcast`](contracts/broadcast) |
| [`src/server/orders`](src/server/orders) | Quotes (oracle check, `onBehalf`), the state machine, history, guards |
| [`src/server/chain`](src/server/chain) | The escrow indexer, the operator's signing lanes, QIEDEX, the QIE oracle |
| [`src/server/inbox`](src/server/inbox), [`src/server/trial`](src/server/trial), [`src/server/wallet`](src/server/wallet) | Bills' own addresses, free first bills, wallet holdings |
| [`src/components/app`](src/components/app) | The app: shell, Wallet, Pay a bill, Activity, Rewards, Gifts & links, Shop, AI apps, Settings, sign-in |
| [`src/app`](src/app) | Routes: the site, the app, the docs, the API, MCP and OAuth |
| [`src/mcp`](src/mcp) | The MCP server, its tools, OAuth and the card AI apps draw |
| [`src/worker`](src/worker) | The worker: jobs, the indexer loop, the bill-address watcher and the Telegram bot |
| [`bridge`](bridge) | Todoku Bridge, its own Next.js app and worker |
| [`content/docs`](content/docs), [`.github/diagrams`](.github/diagrams) | The docs and the diagrams' Mermaid sources |
| [`drizzle`](drizzle), [`scripts`](scripts), [`MAINNET.md`](MAINNET.md) | SQL migrations (with the order state guard), the ledger script, every mainnet transaction |

## Run it locally

Use **Node.js 22.12+**, **pnpm**, **Postgres** and [Foundry](https://getfoundry.sh). In a fresh clone, these need no outside account:

```sh
pnpm install
pnpm test                                  # 50 vitest tests
cd contracts && forge test --no-match-contract "ForkQie|Testnet"   # 40 Foundry tests, offline
```

To run the app, fill `.env.local` from `.env.example` (never commit real values), start a local QIE test chain and deploy:

```sh
anvil --chain-id 1983
cd contracts && forge script script/DeployTestnet.s.sol --rpc-url http://127.0.0.1:8545 --broadcast --private-key <operator key>
cd .. && pnpm dev:worker                   # migrations, then the jobs, the indexer and the bot
pnpm dev                                   # the app on http://localhost:3010
```

| Setting | What it turns on |
| --- | --- |
| `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Passkey, guest and wallet sign-in (a Privy app) |
| `NEXT_PUBLIC_REOWN_PROJECT_ID` | Phone wallets by WalletConnect |
| `VTPASS_*`, `VTPASS_ENV` | Bill delivery; `sandbox` is Test bills, `live` is real bills |
| `OPERATOR_KEY`, `QUOTE_SIGNER_KEY`, `REWARDS_KEY`, `WELCOME_KEY` | The worker's release/refund key, the web app's price key, cashback, free first bills |
| `PAY_INBOX_FACTORY` | Bills' own addresses |
| `TELEGRAM_BOT_TOKEN` | Telegram receipts and reminders |

The full list is in [Run it](https://todokupay.xyz/docs/developers/run-it). In production one Dockerfile builds `web` and `worker`, and each environment runs both with its own Postgres on Coolify.

## Honest limits

- **Bills run through VTpass's test system for now.** VTpass hasn't switched on live API access for Todoku yet (requested 25 November). Until it does, production delivers to VTpass's test numbers and says "Test bills"; the QIE, the escrow, the swaps and every release and refund are real mainnet transactions. Going live is a change of keys ([go-live runbook](https://todokupay.xyz/docs/trust/status)).
- No outside users yet: everything so far was walked by us.
- Signing in with MetaMask from a phone's own browser can stall on "Waiting for MetaMask" (Privy's hand-off to the app); reopening Todoku inside the wallet app, offered at sign-in, works.
- The contracts are not audited. Amounts are capped: 100 QUSDC an order, 2,000 a payment.
- QUSDC's own admin can burn any holder's QUSDC, the escrow's included. Holds last seconds and amounts are capped.
- Nigeria's central bank rules (§9.13) cover paying with a virtual asset; the route they name for a small team is acting as a licensee's agent. A known risk, not legal advice. [Regulation](https://todokupay.xyz/docs/trust/regulation).

## Credits and license

Bills are delivered by [VTpass](https://www.vtpass.com). Brand logos belong to their owners. Third-party code and components keep their own licences: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Made by **Abubakr Jimoh**. [MIT licensed](LICENSE).
