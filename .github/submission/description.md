Todoku: pay Nigerian bills with QIE, and bridge to QIE from ten chains.

Todoku is two products on QIE mainnet, made for each other.

BILLS. Pay airtime and data on all four Nigerian networks, electricity on 12 DisCos, DStv, GOtv, StarTimes and Showmax, and WAEC and JAMB PINs with QIE or QUSDC. You sign once: QIEDEX swaps your QIE into the exact QUSDC the bill costs, the price is checked against QIE's own oracle, and an escrow contract on QIE mainnet holds the money until the provider confirms the bill. Delivered: it goes to Todoku. Failed: it comes back to you by itself. Still held after 24 hours: you take it back yourself. Todoku never holds your money.

BRIDGE. Todoku Bridge (bridge.todokupay.xyz) moves money into QIE and back out, from ten chains: Ethereum, Base, BNB Chain, Arbitrum, Optimism, Polygon, Avalanche, Solana, Tron and TON, each with its own wallet, or from an exchange through a deposit address. It lands as the QIE token you choose, through QIE Bridge's own lanes. No sign-in, no fee from Todoku. Opened from the bills app, it lands QIE straight in your Todoku wallet.

THE PROBLEM. In Nigeria, airtime, data, a meter token and the TV subscription are small bills paid often, and the money always leaves first. When a bill doesn't arrive, the refund is a support queue. For someone holding QIE it's worse: sell on an exchange, move the money to a bank or a crypto bills app, buy the bill there, and hope. None of the 25 or so bill and cash-out providers we checked accepts QIE, and every one asks for the money before the bill arrives. And getting QIE in the first place took us an hour and four tries: no cross-chain router lists it.

TRY IT IN ONE TAP. Open todokupay.xyz/app and pick "Try it now, no passkey": a guest account with its own wallet in a few seconds. The first line of your Wallet is "Your first bill is on us": ₦100 of airtime paid into the mainnet escrow for you by Todoku's own wallet. You own the order and watch it go Paid, Held, Delivered, with both transactions on the receipt. A passkey (Face ID or Touch ID) keeps the account on any device; QIE Wallet, MetaMask and phone wallets connect too.

WAYS TO PAY.
- In the app, one signature, with a review sheet that shows every cost: Todoku's fee (₦0, the rate carries 1%), the QIEDEX swap, QIE's oracle price.
- Without the app: every bill has its own address. Send QIE from any wallet or an exchange; a small contract (PayInbox) can only pay that bill into the escrow or send everything back to you.
- A pay link someone else pays, shared as a picture with its QR.
- From an AI app: Claude, ChatGPT, Claude Code and Codex price the bill through Todoku's MCP server and show a card you pay in your own wallet. The AI never touches the money.

AROUND THE SAME ESCROW. A Wallet that shows every official QIE token and how each one pays; shops that sell bills to cash customers with printed receipts; group gifts people claim without gas; QIE back on every delivered bill, higher with a verified QIE ID; QIELend loans instead of selling QIE; Telegram receipts; a public scorecard of every bill.

BUILT ON QIE. The QIE chain (TodokuEscrow, PayInboxFactory and a naira rate feed, all with verified source), the QIE coin, QIE Wallet, QIEDEX, QUSDC, QIE ID, QIE's oracle, QIELend and QIE Bridge.

BILLS TODAY. VTpass, our bill provider, hasn't switched on live access for Todoku yet, so production delivers through VTpass's test system and says "Test bills". The QIE, the escrow, the swaps and every release and refund are real QIE mainnet transactions. Going live is a change of keys.

PROOF. Contracts on QIE mainnet with verified source; every transaction listed in MAINNET.md; 49 Foundry tests (including invariants and a QIE mainnet fork through the real QIEDEX router) and 50 vitest tests; documentation at todokupay.xyz/docs, with every page as Markdown at todokupay.xyz/llms-full.txt.

Live: todokupay.xyz · Bridge: bridge.todokupay.xyz · Docs: todokupay.xyz/docs · Deck: todokupay.xyz/deck
