Todoku: buy Nigerian airtime, data, power and TV with QIE. Delivered, or your money back.

THE PROBLEM
In Nigeria, airtime, data, a meter token and the TV subscription are small bills, paid often, and the money always leaves first. When the bill doesn't arrive, getting the money back is a support queue. In one 90-day search of X we found about 30 people whose bank or telco app had taken money for airtime, data or a meter token and delivered nothing, with the bank and MTN each sending them to the other. Paying from crypto adds a second wait: the crypto bills apps hold your deposit in an account of theirs, and their worst reviews are about money stuck in it. None of the 25 or so bill, airtime and cash-out providers we checked accepts QIE at all. Every route asks you to hand the money over before the bill arrives, and leaves the refund to someone else.

WHAT TODOKU DOES
You pay from your own QIE wallet in one signature, and the money waits in an escrow contract on QIE, not in an account of ours. The escrow swaps your QIE on QIEDEX into the exact QUSDC the bill costs, inside the same payment. When the provider (VTpass) confirms the bill, the escrow releases the payment to Todoku. If the bill fails, the escrow sends it back to you. If nobody acts at all, you take it back yourself once the reclaim delay passes. The provider confirms who you are paying before you pay: the name on a meter or smartcard, the minimum, what is owed.

One real order from our test build: ₦500 of MTN airtime, one signature sending 2.137 test QIE, swapped for exactly 0.349265 QUSDC and held; MTN delivered 8 seconds after payment, and the escrow released it 10 seconds after payment. Across the test build's 15 failed orders, the money was back in the payer's wallet in a median of 14 seconds.

WHAT YOU CAN PAY
Airtime and data on MTN, Airtel, Glo and T2; electricity on 12 DisCos; DStv, GOtv, StarTimes and Showmax; WAEC and JAMB PINs. 26 services from 22 billers. No sign-up, no bank account and no naira needed.

AROUND THE ONE PROMISE
- Shops sell to cash customers at the agent price, up to 20 numbers in one payment, with 58 or 80 mm printed receipts and their own page.
- Drops: fund airtime or data for up to 500 people in one payment; each person claims with a free signature, no gas; what's left goes back to the funder.
- Pay links: anyone, including family abroad, pays a bill from a link.
- Borrow the bill on QIELend against your QIE instead of selling it.
- QIE back on every delivered bill, up to 2x with a verified QIE ID, and invites that earn on a friend's bills.
- Telegram notices and renewal reminders.
- AI apps: Todoku is an MCP server for Claude, ChatGPT, Claude Code, Codex, Cursor and VS Code. Ask "Top up my mum's MTN with ₦500": the AI prices the bill, checks the number and shows a Todoku card in the chat (QR, Open to pay, Edit, Cancel) that turns Delivered once you pay in your wallet. A one-time wallet sign-in adds your orders and saved numbers; the AI never holds or moves money.
- History with filters and a CSV of explorer links, saved numbers with Buy again, and receipts with the token, a public share page and print.
- Get QIE: the exchanges QIE lists, or WQIE bridged in from BNB Chain or Ethereum with no account (how Todoku's own wallets were funded).
- A public scorecard: every order of the last 30 days, delivered or refunded, with the times, checked against the escrow's own events.

BUILT ON QIE
QIE chain (the escrow), the QIE coin (what you pay and earn cashback in), QIE Wallet (found first and connected inside its browser), QIEDEX (the swap inside the payment), QUSDC (what the escrow holds and refunds), QIE ID (names, cashback tiers, shop access, one drop claim per ID), QIELend (borrow-to-pay), the QIE Oracle (its feed age before you borrow), a naira rate feed Todoku publishes on QIE mainnet in the AggregatorV3 shape for other QIE apps, and QIE Bridge (the no-account way to get QIE).

HOW IT MAKES MONEY
VTpass's API commission (3% on MTN airtime) and a 1% margin on the naira rate, with a ₦0 fee line. Revenue is released to a public treasury on QIE.

ENGINEERING
A non-upgradeable escrow with EIP-712 quotes and 39 Foundry tests, including invariants and a fork of QIE mainnet that swaps through the real QIEDEX router. An order state machine enforced in SQL, idempotency at four layers, a requery ladder for unknown outcomes, and signing lanes that save each transaction before broadcasting. 45 pages of docs.

STATUS
The escrow and the naira feed are deployed on QIE mainnet with verified source (escrow 0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5, feed 0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a), and the feed has published its first round. Production opens for payments when VTpass switches on live API access, which we have requested; staging.todokupay.xyz runs the same app with VTpass's test system on its own mainnet escrow. The numbers above come from our test build (a local QIE test chain with the real contracts and VTpass's sandbox). Every mainnet transaction, each linked to the QIE explorer: https://github.com/Blockchain-Oracle/todoku/blob/main/MAINNET.md . Contract addresses: https://todokupay.xyz/docs/qie/addresses

Live app: https://todokupay.xyz
Docs: https://todokupay.xyz/docs
Code: https://github.com/Blockchain-Oracle/todoku
