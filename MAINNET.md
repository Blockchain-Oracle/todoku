# Todoku on QIE mainnet

Every QIE mainnet transaction that touches Todoku's contracts and wallets, read from the [QIE explorer](https://mainnet.qie.digital).
Generated 2026-11-25 12:06 UTC by `pnpm ledger` ([scripts/mainnet-ledger.mjs](scripts/mainnet-ledger.mjs)); run it again to add new activity.
QIE mainnet is chain 1990.

## Contracts

| Contract | Address | Source |
| --- | --- | --- |
| Production escrow (`TodokuEscrow`) | [`0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5`](https://mainnet.qie.digital/address/0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5) | Verified on the explorer |
| Staging escrow (`TodokuEscrow`) | [`0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783`](https://mainnet.qie.digital/address/0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783) | Verified on the explorer |
| NGN/USD rate feed (`FiatRateFeed`) | [`0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a`](https://mainnet.qie.digital/address/0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a) | Verified on the explorer |

## Wallets

| Role | Address | QIE now |
| --- | --- | --- |
| Operator (production) | [`0xAb7f32424A61A67a8B7710DD01BC50F91C303049`](https://mainnet.qie.digital/address/0xAb7f32424A61A67a8B7710DD01BC50F91C303049) | 6.9914 |
| Operator (staging) | [`0x3A39BE2C629F37b069BB2fD2602F9D3f4b040336`](https://mainnet.qie.digital/address/0x3A39BE2C629F37b069BB2fD2602F9D3f4b040336) | 1 |
| Rewards (cashback and invites) | [`0xD2Ab8637423196a0769851417c08352294BF60a9`](https://mainnet.qie.digital/address/0xD2Ab8637423196a0769851417c08352294BF60a9) | 1 |
| Treasury (revenue) | [`0xb4d9538C9A2E6d67a6dE5602EB0E107563bFe704`](https://mainnet.qie.digital/address/0xb4d9538C9A2E6d67a6dE5602EB0E107563bFe704) | 0 |

The operators sign releases, refunds, drop claims and rate updates; they never hold customer money. Customer money only ever sits in an escrow, and the escrow can only send it to the treasury after delivery, back to the payer, or back to a drop's funder.

## Summary

- **Rate:** 1
- **Deploy:** 3
- **Funding:** 5
- **Network fees paid, all transactions above:** 0.008841 QIE

## Every transaction

| Time (UTC) | Kind | What happened | Transaction |
| --- | --- | --- | --- |
| 2026-11-25 11:20:37 | Funding | 12.449 QIE bridged in from BNB Chain (WQIE burned on BSC, native QIE released by QIE Bridge) to the funding wallet | [`0xee946aca…f33d65`](https://mainnet.qie.digital/tx/0xee946aca40e7d7742e4b99ebff4945e7625d451a2e96145331ffa9e031f33d65) |
| 2026-11-25 11:25:59 | Funding | 2 QIE sent to Operator (production) for network fees | [`0x86531f65…2a8d40`](https://mainnet.qie.digital/tx/0x86531f65c484dfcf8f0293cdc8b6d9c7b9f1972e1cc1812361bf37433d2a8d40) |
| 2026-11-25 11:26:35 | Funding | 5 QIE sent to Operator (production) for network fees | [`0xd634bac9…5150bf`](https://mainnet.qie.digital/tx/0xd634bac9359cba28fa12d5387e21ef2e0d4d04c48296af51d5c6d76c0f5150bf) |
| 2026-11-25 11:29:39 | Deploy | Deployed TodokuEscrow: Production escrow | [`0xeb7ea2f6…252583`](https://mainnet.qie.digital/tx/0xeb7ea2f686b78da92fb6d8c6bc2775995d1be0abd508022217c6fec541252583) |
| 2026-11-25 11:31:03 | Deploy | Deployed FiatRateFeed: NGN/USD rate feed | [`0xd4a67640…6a0841`](https://mainnet.qie.digital/tx/0xd4a676403d81b52937c3137aef78e2b336fdb6ac8d2fd80f96b0e1254d6a0841) |
| 2026-11-25 11:33:31 | Deploy | Deployed TodokuEscrow: Staging escrow | [`0x5151a146…5c9c86`](https://mainnet.qie.digital/tx/0x5151a14645a0f28657895951f5b8a9c360c3780d4dace7275f4516c91e5c9c86) |
| 2026-11-25 11:34:25 | Rate | Naira rate published on chain: ₦1,424.5 per US dollar (answer 70200) | [`0xed5325a2…f534ce`](https://mainnet.qie.digital/tx/0xed5325a23b0ad6d818270a41096a81de1effaabbdb7aee6c4db8070d54f534ce) |
| 2026-11-25 11:58:33 | Funding | 1 QIE sent to Operator (staging) for network fees | [`0xf7586af7…a9ee9b`](https://mainnet.qie.digital/tx/0xf7586af7147e3239bbb6f365dc112887888c091556c42289774d5322c3a9ee9b) |
| 2026-11-25 11:59:17 | Funding | 1 QIE sent to Rewards (cashback and invites) as its cashback and invite float | [`0x3f217427…32eb7d`](https://mainnet.qie.digital/tx/0x3f2174272b362710d2ef6de988a7f768eed22f8e6876d0d78942eaae8532eb7d) |
