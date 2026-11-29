<p align="center">
  <a href="https://todokupay.xyz">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.png" />
      <img src=".github/assets/banner-dark.png" width="960" alt="Todoku 届く. Buy Nigerian airtime, data, power and TV with QIE. Delivered, or your money back. An escrow on QIE holds every payment until the bill arrives." />
    </picture>
  </a>
</p>

<h1 align="center">Todoku · 届く</h1>
<p align="center"><b>Delivered, or your money back.</b><br/>Buy Nigerian airtime, data, power and TV with QIE. An escrow contract on QIE holds every payment until the bill arrives, and sends it back if it doesn't.</p>

<p align="center">
  <a href="https://todokupay.xyz/app"><b>Open the app</b></a>
  &nbsp;·&nbsp;
  <a href="#demo-video"><b>Demo video</b></a>
  &nbsp;·&nbsp;
  <a href="https://todokupay.xyz/docs"><b>Docs</b></a>
  &nbsp;·&nbsp;
  <a href="https://bridge.todokupay.xyz"><b>Todoku Bridge</b></a>
  &nbsp;·&nbsp;
  <a href="https://todokupay.xyz/scorecard"><b>Scorecard</b></a>
  &nbsp;·&nbsp;
  <a href="MAINNET.md"><b>Every mainnet transaction</b></a>
  &nbsp;·&nbsp;
  <a href="https://t.me/Todoku1_bot"><b>Telegram @Todoku1_bot</b></a>
  &nbsp;·&nbsp;
  <a href="#ask-an-ai-app"><b>Use it from Claude, ChatGPT or Codex</b></a>
</p>

Todoku lets anyone holding **QIE** pay real Nigerian bills from their own wallet: airtime and data on all four networks, electricity on 12 DisCos, DStv, GOtv, StarTimes and Showmax, and WAEC and JAMB PINs. One signature swaps QIE on **QIEDEX** into the exact **QUSDC** the bill costs, and a contract on the **QIE chain** holds it until the provider confirms the bill. Then it goes to Todoku; if the bill fails, it goes back to you. Around that one promise: shops sell to cash customers at an agent price, creators fund airtime drops that people claim without gas, family abroad pays a bill from a link, **QIE ID** sets your cashback, **QIELend** lets you borrow the bill instead of selling your QIE, and AI apps such as Claude and ChatGPT can price a bill and hand you a link to pay it.

Built for **QIE Hackathon 3.0** · track **Commerce & Real World**. Jump to [how Todoku meets the hackathon](#how-todoku-meets-the-hackathon).

**Live on QIE mainnet** (chain 1990). The [escrow](https://mainnet.qie.digital/address/0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5) and the [naira rate feed](https://mainnet.qie.digital/address/0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a) are deployed with verified source, and the feed publishes the naira rate on chain. [MAINNET.md](MAINNET.md) lists every transaction Todoku's contracts and wallets have made, generated from the QIE explorer by `pnpm ledger`.

**Todoku Bridge** ([bridge.todokupay.xyz](https://bridge.todokupay.xyz)) is the way in: any token on seven EVM chains lands as native QIE at the same address, and goes back out the same way, with no sign-in and no fee from Todoku. [More below](#todoku-bridge).

*Todoku* (届く) is Japanese for "to arrive". It is the one thing a bill has to do.

## The problem

In Nigeria, airtime, data, a meter token and the TV subscription are small bills, paid often, and the money always leaves first. When the bill doesn't arrive, getting the money back is a support queue. In one 90-day search of X we found about 30 people whose bank or telco app had taken money for airtime, data or a meter token and delivered nothing, with the bank and MTN each sending them to the other.

Paying from crypto adds a second wait. For someone holding QIE, a ₦1,000 top-up today means:

1. sending QIE to an exchange that lists it, and selling it;
2. getting the money into a bank account or a crypto bills app;
3. buying the airtime there;
4. if it doesn't arrive, opening a ticket and waiting.

The crypto bills apps hold your deposit in an account of theirs, and their worst reviews are about money stuck in it ("no refunds, i have bills to take care of"). None of the 25 or so bill, airtime and cash-out providers we checked accepts QIE at all. Every route asks you to hand the money over before the bill arrives, and leaves the refund to someone else.

## The idea

Todoku turns the order around. You pay from your own QIE wallet in one signature, and the money waits in an escrow contract on QIE, not in an account of ours. When the provider confirms the bill, the escrow releases it to Todoku. If the bill fails, the escrow sends it back to you. If nobody acts at all, you take it back yourself once the reclaim delay passes. Your job becomes: pick the bill, check the name the provider shows, sign once.

**One order, start to finish** (from the test build, a local QIE test chain with VTpass's sandbox):

- ₦500 of MTN airtime. The review sheet holds one price for 60 seconds: ₦500, our fee ₦0, the QIEDEX swap 0.31%, about 2.15 test QIE.
- One signature sent 2.137 test QIE. The escrow swapped it on the QIEDEX router for exactly 0.349265 QUSDC and held it.
- Paid at 7:55:45 Lagos time. MTN delivered at 7:55:53. The escrow released the payment at 7:55:55, and 0.0318 test QIE came back as cashback.
- Across the test build's 15 failed orders, the money was back in the payer's wallet in a median of **14 seconds**.

<p align="center">
  <img src="public/docs/shots/phone/pay-review.webp" width="250" alt="The Review payment sheet: ₦500 MTN airtime to 0803 123 4567, held for 58 more seconds, our fee ₦0, QIEDEX swap 0.31%, about 2.152 test QIE" />
  &nbsp;
  <img src="public/docs/shots/phone/order-delivered.webp" width="250" alt="A delivered ₦500 MTN airtime receipt paid with 2.137 test QIE by jun.qie, with Payment and Release links on the QIE blockchain" />
  &nbsp;
  <img src="public/docs/shots/phone/order-refunded.webp" width="250" alt="A refunded ₦99 Airtel data receipt: Airtel couldn't deliver, with Payment and Refund links on the QIE blockchain" />
</p>

**Where the money can go.** [`TodokuEscrow`](contracts/src/TodokuEscrow.sol) is not upgradeable, and money it owes can leave to three places only:

| Ending | When | Who triggers it | Where the money goes |
| --- | --- | --- | --- |
| **Released** | The provider confirms delivery | Todoku's operator key | Todoku's treasury |
| **Refunded** | The provider fails, refuses or reverses | Todoku's operator key | Back to the wallet that paid, in QUSDC |
| **Taken back** | The reclaim delay passed and the order is still held | Only the wallet that paid | Back to that wallet, in QUSDC |

Pausing the contract stops new payments and releases, never refunds or reclaims. The admin can sweep only what the contract holds beyond what it owes.

## Try it from anywhere

No Nigerian number? Open [todokupay.xyz/app/try](https://todokupay.xyz/app/try), connect a QIE wallet and tap **Gift ₦100**. It tops up the Todoku demo line, a real Nigerian SIM shown only as MTN •••• 8218, through the same price, caps and escrow as any bill. You watch it get paid into the escrow, bought from the provider and released on QIE, and you get the receipt.

To watch every ending on purpose, open [staging.todokupay.xyz/app/try](https://staging.todokupay.xyz/app/try). It runs the same app against its own [escrow on QIE mainnet](https://mainnet.qie.digital/address/0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783), with VTpass's test system as the provider, and adds three test numbers that always deliver, stay pending or fail. The payment, the release and the refund are real QIE mainnet transactions; the airtime is VTpass test airtime. [More on Try it](https://todokupay.xyz/docs/guide/try-it).

## Ask an AI app

Todoku is also an MCP server, so an AI app can do the asking. Add `https://todokupay.xyz/api/mcp` to Claude, ChatGPT, Claude Code, Codex, Cursor or VS Code, then ask: *"Top up my mum's MTN 0803 123 4567 with ₦500."* The AI prices the bill, checks the number with the provider and shows a **Todoku card**: the bill, a QR and **Open to pay**, with **Edit** and **Cancel** until someone pays. You pay in your own wallet, and the card turns **Delivered** in the chat. The AI never holds or moves money.

<p align="center">
  <img src="public/docs/shots/card/mcp-card-waiting.webp" width="420" alt="The Todoku card in an AI chat: ₦500 MTN airtime to •••• 1111, Waiting for payment, Edit and Cancel, a QR with Open to pay and Copy link" />
  &nbsp;
  <img src="public/docs/shots/card/mcp-card-delivered.webp" width="420" alt="The same Todoku card after payment: Delivered, Paid by jun.qie, View receipt" />
</p>

```sh
claude mcp add --transport http todoku https://todokupay.xyz/api/mcp   # Claude Code
codex mcp add todoku --url https://todokupay.xyz/api/mcp               # Codex
```

In Claude and ChatGPT, the same address goes in as a custom connector; chat apps draw the card (an MCP App), terminal apps get the same answers as text with the pay link.

| Tool | What it does |
| --- | --- |
| `list_services`, `verify_recipient` | Every biller and plan; the name on a meter, smartcard or JAMB profile, checked with the provider |
| `quote`, `order_status`, `cancel_bill` | Price the bill as a pay link (the card), follow it to Delivered or refunded, call it off before anyone pays |
| `my_orders`, `my_recipients` | Your orders and saved numbers, after a one-time wallet sign-in: Todoku is its own OAuth server, and the wallet signs one message that moves nothing |

An agent with its own wallet can pass `payer` to `quote` and get the unsigned transaction instead of a link; the escrow, caps and refunds are the same. [Set it up, app by app](https://todokupay.xyz/docs/guide/ai-apps) · [MCP endpoint](https://todokupay.xyz/docs/developers/mcp) · [AI app sign-in](https://todokupay.xyz/docs/developers/oauth) · [`src/server/mcp`](src/server/mcp) · [`src/widget`](src/widget)

## Demo video

<p align="center">
  <a href="https://todokupay.xyz/docs/guide/how-it-works">
    <img src=".github/assets/demo-cover.png" width="960" alt="Watch the Todoku demo: one bill delivered, one refunded in seconds, paid with QIE and held by an escrow on QIE" />
  </a>
</p>

The video walks one bill paid with QIE to its release, a refund in seconds, an electricity token, a shop's printed receipt, a drop claimed without gas, a pay link made from an AI app, and the scorecard. You can follow the proof yourself:

1. [How the money moves](https://todokupay.xyz/docs/guide/how-it-works): the order above, step by step, with the four endings.
2. [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol) and [its tests](contracts/test): what the contract allows, and the invariants it keeps.
3. [The scorecard](https://todokupay.xyz/scorecard): how every finished order is counted and checked against the escrow's own events.
4. [MAINNET.md](MAINNET.md): every transaction on QIE mainnet, each linked to the explorer, and [Addresses](https://todokupay.xyz/docs/qie/addresses) for every QIE contract Todoku calls.

## How it works

<p align="center">
  <a href="https://todokupay.xyz/docs/developers">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="public/docs/diagrams/system-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset="public/docs/diagrams/system-light.png" />
      <img src="public/docs/diagrams/system-light.png" width="960" alt="Todoku's system: the payer in QIE Wallet, shops and AI apps reach the web app and the MCP endpoint; the payer pays TodokuEscrow on QIE in one signature, which swaps on QIEDEX into QUSDC; the worker buys the bill from VTpass and releases or refunds; QIE ID, the naira feed, Fonbnk (switched off) and Telegram around them" />
    </picture>
  </a>
</p>

[Open the developer guide](https://todokupay.xyz/docs/developers) · [Edit the Mermaid source](.github/diagrams/system.mmd)

1. **A price, signed.** The web app prices the bill in QUSDC from the live naira rate and signs it (EIP-712). The price holds for 60 seconds. Before that, the provider confirms who you are paying: the name on a meter or smartcard, the minimum, what is owed.
2. **One signature.** `payWithQIE` swaps your QIE on QIEDEX for the exact QUSDC and sends any leftover QIE straight back. Paying in QUSDC is an approval, then `payWithQUSDC`.
3. **Held.** The escrow emits `OrderPaid`. The worker's indexer sees it within seconds (or sooner, from the transaction hash the app posts) and buys the bill from VTpass.
4. **Settled by the provider's answer only.** Delivered: `release`. Failed: `refund`. Unsure: the worker asks again after 15 seconds, 1 minute, 5 minutes, then every 15 minutes, and after 24 hours an operator reviews it. "Delivered" is never shown before the provider says so.
5. **Your fallback.** While the money is held, the wallet that paid can call `reclaim` after the delay set in the contract (24 hours on production, 10 minutes on staging).

<p align="center">
  <a href="https://todokupay.xyz/docs/guide/how-it-works">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="public/docs/diagrams/payment-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset="public/docs/diagrams/payment-light.png" />
      <img src="public/docs/diagrams/payment-light.png" width="960" alt="One order as a sequence: the payer asks for ₦500 MTN airtime, Todoku signs a price, the payer pays the escrow in one signature, the escrow swaps on QIEDEX, the worker buys from VTpass, VTpass confirms, Todoku releases" />
    </picture>
  </a>
</p>

[Open the full order flow](https://todokupay.xyz/docs/guide/how-it-works) · [Edit the Mermaid source](.github/diagrams/payment.mmd)

The web app holds only the quote key, which can sign a price and nothing else. The worker holds the operator key, the only key that can release or refund, and signs on one lane at a time, saving each signed transaction before it broadcasts so a restart never sends twice ([`operator.ts`](src/server/chain/operator.ts)). Every order moves through a guarded state machine: each change is an `UPDATE … WHERE status = <from>` and a database trigger refuses any move the [status map](https://todokupay.xyz/docs/developers/status-map) doesn't allow ([`machine.ts`](src/server/orders/machine.ts), [`drizzle/`](drizzle)).

### Built on QIE

| QIE piece | What it does in Todoku | Where |
| --- | --- | --- |
| **QIE chain** (mainnet, chain 1990) | Where the escrow lives: every payment, release, refund and reclaim, linked from each receipt to mainnet.qie.digital | [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol), [`chain.ts`](src/config/chain.ts) |
| **QIE coin** | What you pay with, and what cashback is paid in | `payWithQIE`, [`rewards/`](src/server/rewards) |
| **QIE Wallet** | Found first (EIP-6963 `me.qiewallet`) and connected on its own inside its browser | [`wagmi.ts`](src/lib/wagmi.ts) |
| **QIEDEX** | The escrow calls the router's `swapETHForExactTokens` inside the payment, so QIE becomes the exact QUSDC in one signature; the review sheet shows the swap cost | [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol), [`qiedex.ts`](src/server/chain/qiedex.ts) |
| **QUSDC** | What the escrow holds, releases and refunds | [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol) |
| **QIE ID** | `name.qie` on receipts, the cashback tier (1×, 1.5× paid name, 2× verified), who may open a shop, one drop claim per ID, invite codes | [`qie-id.ts`](src/server/identity/qie-id.ts) |
| **QIELend** | Borrow the bill in QUSDC against your QIE instead of selling it, in guided steps you sign | [`lend/`](src/server/lend), [`loan-panel.tsx`](src/components/app/pay/loan-panel.tsx) |
| **QIE Oracle** | The age of QIE's QIE/USDT feed, shown before you borrow | [`lend/index.ts`](src/server/lend/index.ts) |
| **FiatRateFeed** | Todoku's naira rate published on QIE mainnet in the Chainlink `AggregatorV3` shape, for any QIE app to read | [`FiatRateFeed.sol`](contracts/src/FiatRateFeed.sol), [`feed.ts`](src/server/rates/feed.ts) |
| **QIE Bridge** | Todoku Bridge calls all of its lanes from the user's own wallet: WQIE in from BNB Chain or Ethereum as native QIE, QIE back out, and the WBNB, WETH, wUSDC.eth, wUSDT.eth and QUSDC routes. It is also how Todoku's own wallets were funded | [`bridge/src/engine`](bridge/src/engine), [MAINNET.md](MAINNET.md) |

Also: **VTpass** delivers Nigerian bills ([`providers/vtpass`](src/server/providers/vtpass)); **Fonbnk** delivers Kenya and Ghana airtime, switched off until Fonbnk enables orders ([`providers/fonbnk`](src/server/providers/fonbnk)); **Telegram** sends delivery and refund notices ([`telegram/`](src/server/telegram)); **MCP** lets AI apps price bills and make pay links at `todokupay.xyz/api/mcp` ([`mcp/`](src/server/mcp)).

## Todoku Bridge

[bridge.todokupay.xyz](https://bridge.todokupay.xyz) · code in [`bridge/`](bridge)

Getting Todoku's first QIE took an hour and four tries. On QIE's own bridge, "BNB" arrives as WBNB and "ETH" as WETH, and neither can pay a network fee on QIE; only WQIE, bought first at the right address on the right chain, arrives as QIE. No cross-chain router lists QIE. Todoku Bridge is the way in we wanted for everyone who pays a bill with Todoku: connect any EVM wallet, pick a token you hold on Ethereum, BNB Chain, Base, Arbitrum, Optimism, Polygon or Avalanche, and it lands as native QIE at the same address. It goes the other way too.

```mermaid
flowchart LR
  A["Your token<br/>on any EVM chain"] -->|"1 · you sign the send"| R["Relay"]
  R -->|"WQIE, plus BNB for the next fee"| B["Your address<br/>on BNB Chain"]
  B -->|"2 · you sign the release<br/>QIE Bridge burn()"| Q["Native QIE<br/>at your address on QIE"]
```

- **Two signatures, both yours.** QIE Bridge pays only the address that calls it, so the release is always your own signature. Todoku never holds a transfer, and takes no fee.
- **Every QIE Bridge route, both ways.** The QIE side lists only QIE Bridge's official tokens (QIE, WQIE, QUSDC, WBNB, WETH, wUSDC.eth, wUSDT.eth); prices show before you connect, and routes are ranked by what you keep ([`engine/pairs.ts`](bridge/src/engine/pairs.ts), [`server/quote`](bridge/src/server/quote)).
- **A transfer survives a closed tab.** Each one is saved in the browser and on the server, which reads every state from the chain and the router; the card becomes the tracker, and Activity picks up any transfer that is waiting for you ([`features/flow`](bridge/src/features/flow), [`server/transfers`](bridge/src/server/transfers)).
- **Fee cover.** If you arrive with no gas for the next step, a small fee-cover wallet sends just enough, only when the chain shows you qualify, with caps per address and per day ([`server/drip`](bridge/src/server/drip), its QIE side in [MAINNET.md](MAINNET.md)).
- **Inside Todoku.** "Not enough QIE" on a payment, the balance card and Get QIE open the bridge with the gap already typed in dollars.

The first live transfer, walked by us on 29 November 2026: 0.341192 USDC sent on Base ([`0x883b9438…f7174e`](https://basescan.org/tx/0x883b943855451e83c1b021de8f7185c812c1de159faff91db5be8b37ebf7174e)), delivered by Relay as 1.7605 WQIE at the same address on BNB Chain ([`0x7fb38658…6552`](https://bscscan.com/tx/0x7fb38658fc586ca4d4d113676cb65b32bd7ad764967180840e545c07cabd6552)).

The bridge is its own Next.js app with a worker, deployed next to Todoku. `pnpm -C bridge test` runs 12 unit tests on route ranking and the wallet guard.

## How Todoku meets the hackathon

QIE Hackathon 3.0's Commerce & Real World track asks builders to "Bring blockchain into real business operations for merchants, subscriptions, invoicing, ticketing, and supply chains." Its FAQ adds: "All submissions must include: mainnet deployment, open-source smart contracts, live public app, public repository, demo video, documentation, and team presentation."

| Requirement or criterion | How Todoku meets it | Check it here |
| --- | --- | --- |
| **Commerce & Real World** | Real bills from a real Nigerian provider, paid with QIE: airtime, data, electricity, TV and exam PINs (exam PINs are the track's "Ticketing"). Shops sell to cash customers with printed receipts ("Merchant Payments", "POS"); TV renewals get due-date reminders ("Subscriptions") | [Shops](https://todokupay.xyz/docs/guide/shops) · [Exam PINs](https://todokupay.xyz/docs/guide/exam-pins) · [Telegram](https://todokupay.xyz/docs/guide/telegram) |
| **Mainnet deployment** | Two `TodokuEscrow`s (production and staging) and the NGN/USD `FiatRateFeed` are deployed on QIE mainnet with verified source; the worker publishes the naira rate on chain. Every transaction is listed with its explorer link. The deploy script refuses any chain but 1990 | [Escrow](https://mainnet.qie.digital/address/0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5) · [Feed](https://mainnet.qie.digital/address/0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a) · [MAINNET.md](MAINNET.md) · [Proof](#proof) |
| **Open-source smart contracts** | Both contracts, MIT, with 39 Foundry tests: 25 unit, 4 invariant, 4 for the feed, 2 on a fork of QIE mainnet that swap through the real QIEDEX router, 4 on the QIE testnet | [`contracts/src`](contracts/src) · [`contracts/test`](contracts/test) |
| **Live public app** | The site, the app, the scorecard and the docs, on Coolify | [todokupay.xyz](https://todokupay.xyz) |
| **Public repository** | This repository, MIT | — |
| **Demo video** | One bill released, one refunded in seconds, an electricity token, a shop print, a gasless drop claim, an AI pay link, the scorecard | [Demo video](#demo-video) |
| **Documentation** | 45 pages in four tabs (Guide, QIE, Developers, Trust), with diagrams in light and dark, `llms.txt` and a Markdown copy of every page | [todokupay.xyz/docs](https://todokupay.xyz/docs) |
| **Team presentation** | Twelve slides: the problem, the idea, one real order, QIE, the business and the team | [todokupay.xyz/deck](https://todokupay.xyz/deck) · [PDF](.github/submission/todoku-deck.pdf) |
| **Innovation (30%)** | Bills that settle on delivery: the provider's answer, not a support agent, decides where the money goes, and the payer can always take it back themselves. QIE is swapped into an exact stable amount inside the same payment, so neither side carries QIE's price risk. AI apps can price a bill and hand back a pay link, but never hold or move money | [`TodokuEscrow.sol`](contracts/src/TodokuEscrow.sol) · [AI apps](https://todokupay.xyz/docs/guide/ai-apps) |
| **Technical quality (25%)** | A non-upgradeable escrow with EIP-712 quotes and invariant tests; an order state machine enforced in SQL; idempotency at four layers (unique keys, job keys, the contract's status, a chain read before signing); a requery ladder for unknown outcomes; 50 vitest tests on the state machine, provider outcomes and request ids | [`machine.ts`](src/server/orders/machine.ts) · [`Invariant.t.sol`](contracts/test/Invariant.t.sol) · [Status map](https://todokupay.xyz/docs/developers/status-map) |
| **User experience (15%)** | Opens inside QIE Wallet and connects itself. The provider confirms the name before you pay. One price, one signature, live progress, a receipt with the token, share and print. No account, no deposit, nothing to freeze | [Quickstart](https://todokupay.xyz/docs/guide/quickstart) · [Your order](https://todokupay.xyz/docs/guide/your-order) |
| **Mainnet integration (15%)** | Contracts live on QIE mainnet; QIEDEX's router inside the payment, QUSDC as the settlement asset, QIE ID names and tiers, QIELend loans, QIE's oracle, explorer links on every receipt, a naira feed for other QIE apps, and Todoku Bridge, which brings any EVM token into native QIE through QIE Bridge's own lanes | [Built on QIE](#built-on-qie) · [Todoku Bridge](#todoku-bridge) · [MAINNET.md](MAINNET.md) · [QIE tab](https://todokupay.xyz/docs/qie) |
| **Business potential (15%)** | Todoku earns VTpass's API commission (MTN airtime 3%) and a 1% margin on the naira rate, with a ₦0 fee line. Shops bring cash customers at the agent price, drops bring brands and creators, and invites pay 25% of what Todoku earns on a friend's bills for 180 days. Revenue lands in a public treasury on QIE | [How the money moves](https://todokupay.xyz/docs/guide/how-it-works#what-it-costs) · [Rewards](https://todokupay.xyz/docs/guide/rewards) |
| **Bonus: multiple QIE components** ("QIE Wallet, QIE, QIE ID, QIEDEX, Oracles") | All five, plus QUSDC and QIELend | [Built on QIE](#built-on-qie) |

## Proof

### On QIE mainnet

Deployed on 25 November 2026 by Todoku's operator wallet, each with verified source on the QIE explorer:

| Contract | Address | Deployed in |
| --- | --- | --- |
| `TodokuEscrow`, production (24-hour reclaim) | [`0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5`](https://mainnet.qie.digital/address/0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5) | [`0xeb7ea2f6…252583`](https://mainnet.qie.digital/tx/0xeb7ea2f686b78da92fb6d8c6bc2775995d1be0abd508022217c6fec541252583) |
| `TodokuEscrow`, staging (10-minute reclaim) | [`0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783`](https://mainnet.qie.digital/address/0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783) | [`0x5151a146…5c9c86`](https://mainnet.qie.digital/tx/0x5151a14645a0f28657895951f5b8a9c360c3780d4dace7275f4516c91e5c9c86) |
| `FiatRateFeed`, NGN / USD | [`0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a`](https://mainnet.qie.digital/address/0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a) | [`0xd4a67640…6a0841`](https://mainnet.qie.digital/tx/0xd4a676403d81b52937c3137aef78e2b336fdb6ac8d2fd80f96b0e1254d6a0841) |

| Wallet | Address | What it signs |
| --- | --- | --- |
| Operator (production) | [`0xAb7f32424A61A67a8B7710DD01BC50F91C303049`](https://mainnet.qie.digital/address/0xAb7f32424A61A67a8B7710DD01BC50F91C303049) | Releases, refunds, drop claims and naira rate updates. It never holds customer money |
| Operator (staging) | [`0x3A39BE2C629F37b069BB2fD2602F9D3f4b040336`](https://mainnet.qie.digital/address/0x3A39BE2C629F37b069BB2fD2602F9D3f4b040336) | The same, for the staging escrow |
| Rewards | [`0xD2Ab8637423196a0769851417c08352294BF60a9`](https://mainnet.qie.digital/address/0xD2Ab8637423196a0769851417c08352294BF60a9) | Cashback and invite rewards, paid in QIE from a capped float |
| Treasury | [`0xb4d9538C9A2E6d67a6dE5602EB0E107563bFe704`](https://mainnet.qie.digital/address/0xb4d9538C9A2E6d67a6dE5602EB0E107563bFe704) | Receives Todoku's revenue when an escrow releases a delivered bill |

Moments worth opening on the explorer:

- **The naira rate, on chain.** Round 1 of the feed reads 70,200, about ₦1,424.50 to the dollar, published by the worker minutes after the deploy: [`0xed5325a2…f534ce`](https://mainnet.qie.digital/tx/0xed5325a23b0ad6d818270a41096a81de1effaabbdb7aee6c4db8070d54f534ce). Any QIE app can read it with `latestRoundData()`.
- **QIE in through QIE Bridge.** The QIE that pays Todoku's network fees arrived as WQIE from BNB Chain, released as native QIE by QIE Bridge 14 seconds after it left: [`0xee946aca…f33d65`](https://mainnet.qie.digital/tx/0xee946aca40e7d7742e4b99ebff4945e7625d451a2e96145331ffa9e031f33d65). The [Get QIE](https://todokupay.xyz/docs/guide/get-qie) page now shows users the same route.
- **Every other transaction**, with what it did, is in [MAINNET.md](MAINNET.md). Run `pnpm ledger` to regenerate it from the QIE explorer as payments, releases, refunds and rate updates land.

### Tests and the test build

**Tests.** `pnpm contracts:test` runs 39 Foundry tests, including the invariants: the escrow's balance always covers what it owes, what it owes equals the held orders plus the drop pots, each order ends exactly once, and no QIE is left behind after a payment. `pnpm test` runs 50 vitest tests on the order state machine, the provider outcome maps and the request ids.

**The test build's record.** Before mainnet, every flow in the docs was walked on a local QIE test chain with the same contracts and VTpass's sandbox: 43 orders delivered and released (a median of 10 seconds from payment to release), 15 refunded (a median of 14 seconds), and 1 taken back by the payer after the reclaim delay. QIELend borrow-to-pay was walked on a fork of QIE mainnet.

## More than one bill

| Surface | What it does | Guide |
| --- | --- | --- |
| **Shops** | Sell to cash customers at the agent price (face value minus half of Todoku's commission), up to 20 numbers in one payment, 58 or 80 mm printed receipts, a CSV sales report and a shop page at `/a/<name>` | [Sell for others](https://todokupay.xyz/docs/guide/shops) |
| **Drops** | Fund airtime or data for up to 500 people in one payment; each claims with a signature that costs nothing, one per number and wallet (or per verified QIE ID); what's left goes back to the funder | [Airtime drops](https://todokupay.xyz/docs/guide/drops) |
| **Pay links** | Make a link for a bill without a wallet; anyone pays it with QIE within 72 hours, family abroad included | [Ask someone to pay](https://todokupay.xyz/docs/guide/pay-links) |
| **Borrow** | Borrow the bill in QUSDC against your QIE on QIELend, aiming for a loan health of 2 | [Borrow, don't sell](https://todokupay.xyz/docs/guide/borrow) |
| **QIE back and invites** | Cashback in QIE on every delivered bill, up to 2× with a verified QIE ID; 25% of what Todoku earns on a friend's bills for 180 days | [QIE back](https://todokupay.xyz/docs/guide/rewards) |
| **Telegram** | Delivery and refund notices, renewal reminders with a one-tap renew, support replies | [Telegram](https://todokupay.xyz/docs/guide/telegram) |
| **AI apps** | An MCP server for Claude, ChatGPT, Claude Code, Codex, Cursor and VS Code: price a bill, check a meter, make a pay link, edit or cancel it, and show a card that turns Delivered ([above](#ask-an-ai-app)) | [AI apps](https://todokupay.xyz/docs/guide/ai-apps) |
| **History and saved numbers** | Every order with filters and a CSV with explorer links; numbers saved from delivered orders with a label, and Buy again | [History](https://todokupay.xyz/docs/guide/history) |
| **Receipts** | A private receipt with the token or PIN, a public receipt page with its own share image, and 58 or 80 mm printing in shops | [Your order](https://todokupay.xyz/docs/guide/your-order) |
| **Scorecard** | Every order of the last 30 days, delivered or refunded, with the times, checked against the escrow's events | [The scorecard](https://todokupay.xyz/docs/trust/scorecard) |
| **Operator console** | The naira float, kill switches by service, provider and surface, the review queue and support tickets | [Operator console](https://todokupay.xyz/docs/trust/operator-console) |
| **Get QIE** | Todoku Bridge first (any token on seven EVM chains), then QIE's own list of exchanges, QIE Bridge with WQIE, and a one-tap QUSDC to QIE swap on QIEDEX | [Get QIE](https://todokupay.xyz/docs/guide/get-qie) |

## Run it locally

Use **Node.js 22.12+**, **pnpm**, **Postgres** and [Foundry](https://getfoundry.sh).

```sh
pnpm install
cp .env.example .env.local            # fill in keys; never commit real values
anvil --chain-id 1983                 # a local QIE test chain on :8545
cd contracts && forge script script/DeployTestnet.s.sol --rpc-url http://127.0.0.1:8545 --broadcast --private-key <operator key>
cd ..                                 # put the printed addresses in .env.local
pnpm dev:worker                       # runs the migrations, then the jobs, the indexer and the bot
pnpm dev                              # the app on http://localhost:3010
```

`DeployTestnet.s.sol` deploys the real `TodokuEscrow` (with a 10-minute reclaim), a test QUSDC, a test QIEDEX router priced from mainnet, and the naira feed. Set `VTPASS_ENV=sandbox` with VTpass sandbox keys to get real sandbox deliveries.

```sh
pnpm test                 # vitest
pnpm contracts:test       # Foundry, including the QIE mainnet fork tests
pnpm lint && npx tsc --noEmit
```

In production, one Dockerfile builds two targets, `web` and `worker`, and each environment runs both with its own Postgres on Coolify. The full list of settings is in [Run it](https://todokupay.xyz/docs/developers/run-it).

## Repository layout

| Path | What lives here |
| --- | --- |
| [`src/app`](src/app) | Routes: the site, the app, the docs, the API, MCP and OAuth |
| [`src/server`](src/server) | Orders and their state machine, delivery, providers, chain (escrow, QIEDEX, indexer, operator), rates, rewards, drops, shops, MCP, Telegram |
| [`src/worker`](src/worker) | The worker: jobs, the indexer loop and the Telegram bot |
| [`src/config`](src/config) | Every constant, the QIE chain and addresses, the services, the settings schema |
| [`contracts`](contracts) | `TodokuEscrow`, `FiatRateFeed`, their tests and deploy scripts; [`broadcast/…/1990`](contracts/broadcast/Deploy.s.sol/1990) holds Foundry's records of the mainnet deploys |
| [`bridge`](bridge) | Todoku Bridge, its own Next.js app and worker: the route engine, the quote server, transfer records and the fee cover |
| [`MAINNET.md`](MAINNET.md), [`scripts`](scripts) | Every mainnet transaction, and the script that regenerates the list from the QIE explorer |
| [`drizzle`](drizzle) | SQL migrations, including the order state guard |
| [`content/docs`](content/docs) | The docs at [todokupay.xyz/docs](https://todokupay.xyz/docs) |
| [`.github/diagrams`](.github/diagrams) | The diagrams' Mermaid sources and themes |

## Honest limits

- **Production can't sell yet.** The escrow and the feed are on QIE mainnet, but VTpass hasn't switched on live API access for Todoku (requested 25 November). Until it does, production answers "Payments aren't open yet", including the ₦100 gift in Try it. [Staging](https://staging.todokupay.xyz) runs the same app with VTpass's test system on its own mainnet escrow: the payment and its release or refund are real, the airtime isn't. The screenshots and the worked example above come from the test build, where balances read "test QIE"; mainnet activity is in [MAINNET.md](MAINNET.md) and on the [scorecard](https://todokupay.xyz/scorecard).
- No real users yet: everything so far was walked by us, on the test build.
- The contracts are not audited. Amounts are capped: 100 QUSDC an order, 2,000 a payment.
- QUSDC's own admin can burn any holder's QUSDC, the escrow's included. Holds last seconds and amounts are capped, but the watcher that would pause Todoku when that role changes hands is not built yet.
- If a provider reverses a bill after Todoku released the payment, there is no refund path yet.
- Todoku Bridge starts from EVM chains; Solana, Tron, TON and Bitcoin are next. Routes out of QIE are built and priced live but haven't carried real money yet.
- Kenya and Ghana airtime through Fonbnk is built and switched off until Fonbnk enables orders.
- Nigeria's central bank rules (§9.13) cover paying with a virtual asset; the route they name for a small team is acting as a licensee's agent. This is a known risk, not legal advice. [Regulation](https://todokupay.xyz/docs/trust/regulation).

## Credits and license

Bills are delivered by [VTpass](https://www.vtpass.com). Brand logos belong to their owners. Third-party code and components keep their own licences: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Made by **Abubakr Jimoh**. [MIT licensed](LICENSE).
