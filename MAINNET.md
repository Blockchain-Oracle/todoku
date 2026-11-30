# Todoku on QIE mainnet

Every QIE mainnet transaction that touches Todoku's contracts and wallets, read from the [QIE explorer](https://mainnet.qie.digital).
Generated 2026-11-30 22:30 UTC by `pnpm ledger` ([scripts/mainnet-ledger.mjs](scripts/mainnet-ledger.mjs)); run it again to add new activity.
QIE mainnet is chain 1990.

## Contracts

| Contract | Address | Source |
| --- | --- | --- |
| Production escrow (`TodokuEscrow`) | [`0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5`](https://mainnet.qie.digital/address/0x2a2fD1193f51Bca1ABF85012316F3e835E6eE2a5) | Verified on the explorer |
| Staging escrow (`TodokuEscrow`) | [`0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783`](https://mainnet.qie.digital/address/0xff54634a5f27D7770Cd4C63dff46D3b0dce6a783) | Verified on the explorer |
| NGN/USD rate feed (`FiatRateFeed`) | [`0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a`](https://mainnet.qie.digital/address/0xd97837d5f7E0aAD0648E262FA0d374Ef9756934a) | Verified on the explorer |
| Bill addresses (production) (`PayInboxFactory`) | [`0x48cdD08c7Ac1d116543946CFDEa2A89817Dcaaff`](https://mainnet.qie.digital/address/0x48cdD08c7Ac1d116543946CFDEa2A89817Dcaaff) | Verified on the explorer |
| Bill addresses (staging) (`PayInboxFactory`) | [`0x2FB95c2c28a810E4F65f4f62Fcb4Dc0855dde968`](https://mainnet.qie.digital/address/0x2FB95c2c28a810E4F65f4f62Fcb4Dc0855dde968) | Verified on the explorer |

## Wallets

| Role | Address | QIE now |
| --- | --- | --- |
| Operator (production) | [`0xAb7f32424A61A67a8B7710DD01BC50F91C303049`](https://mainnet.qie.digital/address/0xAb7f32424A61A67a8B7710DD01BC50F91C303049) | 5.7279 |
| Operator (staging) | [`0x3A39BE2C629F37b069BB2fD2602F9D3f4b040336`](https://mainnet.qie.digital/address/0x3A39BE2C629F37b069BB2fD2602F9D3f4b040336) | 1 |
| Rewards (cashback and invites) | [`0xD2Ab8637423196a0769851417c08352294BF60a9`](https://mainnet.qie.digital/address/0xD2Ab8637423196a0769851417c08352294BF60a9) | 0.9906 |
| Treasury (revenue) | [`0xb4d9538C9A2E6d67a6dE5602EB0E107563bFe704`](https://mainnet.qie.digital/address/0xb4d9538C9A2E6d67a6dE5602EB0E107563bFe704) | 0 |
| Todoku Bridge fee cover | [`0xdA5e9DD839F057E3AA68c0B15dACC681Be32B8c1`](https://mainnet.qie.digital/address/0xdA5e9DD839F057E3AA68c0B15dACC681Be32B8c1) | 2 |

The operators sign releases, refunds, drop claims and rate updates; they never hold customer money. The bridge's fee cover only ever sends a small network fee to someone who just bridged in (on QIE, BNB Chain or Ethereum); it never holds a transfer. Customer money only ever sits in an escrow, and the escrow can only send it to the treasury after delivery, back to the payer, or back to a drop's funder.

## Summary

- **Payment:** 3
- **Release:** 3
- **Reward:** 3
- **Rate:** 25
- **Deploy:** 5
- **Funding:** 6
- **Todoku Bridge transfers:** 3 (2 done, 1 partial)
- **Network fees paid, all QIE transactions below:** 0.0142 QIE

## Todoku Bridge transfers

Transfers through [Todoku Bridge](https://bridge.todokupay.xyz), read from its public API (`/api/transfers`). Every step is signed in the person's own wallets; Todoku never holds a transfer. **Partial** means the coins reached QIE's bridge lane but the person hasn't signed the release yet.

| Time (UTC) | Transfer | State | Sent | Received | Wallet | Transactions |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-11-29 10:35:41 | `t_5m511p0a006b5m0l` | Partial | 0.341192 USDC on Base | 1.760463 WQIE on BNB Chain, not released to QIE yet | `0x4812…3210` | [Send (Base)](https://basescan.org/tx/0x883b943855451e83c1b021de8f7185c812c1de159faff91db5be8b37ebf7174e) · [Relay fill (BNB Chain)](https://bscscan.com/tx/0x7fb38658fc586ca4d4d113676cb65b32bd7ad764967180840e545c07cabd6552) |
| 2026-11-30 21:07:58 | `t_1k3g210v6j6q5327` | Done | 1 USDC on Base | 5.38302 QIE on QIE | `0x18fb…6b78` | [Send (Base)](https://basescan.org/tx/0x41484fea3a9e950ed11448466e96b30eb41d6c26cf2dfe94f36cd8498bcafa07) · [Relay fill (BNB Chain)](https://bscscan.com/tx/0x6e737267f24d409360cf6ea11246043db1cac966159a9fa2701e90264eaa57fb) · [Burn on QIE Bridge (BNB Chain)](https://bscscan.com/tx/0xecb6dcac2e526f472886d4701ccf23877145f4f2fc0151a9e7909458b7bf6b89) · [Release (QIE)](https://mainnet.qie.digital/tx/0xd17f84ac8a44f504d9b488b49f706fe68a82b7a5265879d10eac9179a22971d7) |
| 2026-11-30 22:23:44 | `t_6o2q4z2z3b50565u` | Done | 2.83 WQIE on BNB Chain | 2.83 QIE on QIE | `0x18fb…6b78` | [Send WQIE through QIE's bridge (BNB Chain)](https://bscscan.com/tx/0xb7109faf0c4a50808e84278660e1b5da681da2e2845691d471207a48454a5068) |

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
| 2026-11-25 13:45:26 | Rate | Naira rate published on chain: ₦1,431.78 per US dollar (answer 69843) | [`0xe1f81e98…f68735`](https://mainnet.qie.digital/tx/0xe1f81e98356b326208395d2596f11b48ffe43b0426601f2ccf13902292f68735) |
| 2026-11-25 19:45:29 | Rate | Naira rate published on chain: ₦1,435.63 per US dollar (answer 69656) | [`0x58c7a30d…c960aa`](https://mainnet.qie.digital/tx/0x58c7a30dad40d5b5dfef381a535ef9881b298c352495784931a6fd8308c960aa) |
| 2026-11-25 20:50:31 | Rate | Naira rate published on chain: ₦1,428.41 per US dollar (answer 70008) | [`0xf1679041…1e4ae6`](https://mainnet.qie.digital/tx/0xf16790416edbd96fb9cc15b1f2aeaadaf72a5718bf4c6842bbfb60e57e1e4ae6) |
| 2026-11-26 02:55:27 | Rate | Naira rate published on chain: ₦1,431.21 per US dollar (answer 69871) | [`0x6b16ab4e…da58d5`](https://mainnet.qie.digital/tx/0x6b16ab4e90e0f72d91db2907624a2a5beebf2ad1e6d3b142ffe3353210da58d5) |
| 2026-11-26 08:55:27 | Rate | Naira rate published on chain: ₦1,431.35 per US dollar (answer 69864) | [`0x6c7f4064…937364`](https://mainnet.qie.digital/tx/0x6c7f4064d3b05c5a95996f48794a47f49f11b06b783f928593bb17b1bf937364) |
| 2026-11-26 14:50:07 | Rate | Naira rate published on chain: ₦1,423.99 per US dollar (answer 70225) | [`0xb35e6469…ed2f01`](https://mainnet.qie.digital/tx/0xb35e6469055a6d4d0df2fc4ebfb646fbc6152caa583f9aeaf5e4588e1fed2f01) |
| 2026-11-26 17:35:07 | Rate | Naira rate published on chain: ₦1,432.36 per US dollar (answer 69815) | [`0xa99835ff…9f7074`](https://mainnet.qie.digital/tx/0xa99835ff3a7177f0c331b20fe8bc7bb85a227a4737931a14b388b453ec9f7074) |
| 2026-11-26 23:35:08 | Rate | Naira rate published on chain: ₦1,431.21 per US dollar (answer 69871) | [`0x6b95f0a1…440c4e`](https://mainnet.qie.digital/tx/0x6b95f0a1740b282dc253e11f7bb32edda24217ca67f9fea24882faae73440c4e) |
| 2026-11-27 05:35:09 | Rate | Naira rate published on chain: ₦1,431.21 per US dollar (answer 69871) | [`0x80adfcf4…58f1aa`](https://mainnet.qie.digital/tx/0x80adfcf4df03370bd58712ac7fd3ee4f94ef1d19f60c3ac0f39bd6d0f258f1aa) |
| 2026-11-27 11:35:11 | Rate | Naira rate published on chain: ₦1,425.11 per US dollar (answer 70170) | [`0x586d5498…77d2e8`](https://mainnet.qie.digital/tx/0x586d54984b77d1b54b039cc70aecd3cbc4c38d760b769f593af2aeb16877d2e8) |
| 2026-11-27 14:45:08 | Rate | Naira rate published on chain: ₦1,432.36 per US dollar (answer 69815) | [`0x8b138fb7…f53477`](https://mainnet.qie.digital/tx/0x8b138fb75d9d5b4fb9c989e3313d20915ac40770e98bd178d6c4692162f53477) |
| 2026-11-27 20:45:11 | Rate | Naira rate published on chain: ₦1,430.21 per US dollar (answer 69920) | [`0x7c4b924a…9d0a18`](https://mainnet.qie.digital/tx/0x7c4b924a3f82f5e3362c65ecd10c5e44c1bb1387c1f532a8c2f002c5629d0a18) |
| 2026-11-28 02:45:17 | Rate | Naira rate published on chain: ₦1,430.21 per US dollar (answer 69920) | [`0x8ba965c2…0e2d3f`](https://mainnet.qie.digital/tx/0x8ba965c22905e335aa1ac7229f19695913a41fda31453def2cdbf82b480e2d3f) |
| 2026-11-28 08:45:16 | Rate | Naira rate published on chain: ₦1,430.06 per US dollar (answer 69927) | [`0x3affbaf5…4d023b`](https://mainnet.qie.digital/tx/0x3affbaf520aa37b2e59fb3e480dec4e94a7dc6e51aaf8cb70847117f0c4d023b) |
| 2026-11-28 14:45:18 | Rate | Naira rate published on chain: ₦1,431.93 per US dollar (answer 69836) | [`0x5e1f35eb…ef9938`](https://mainnet.qie.digital/tx/0x5e1f35eb79ccf6358b74b8d57be332065641535423b07f55dae4624d99ef9938) |
| 2026-11-28 20:45:19 | Rate | Naira rate published on chain: ₦1,432.07 per US dollar (answer 69829) | [`0x83966b16…ae8a7a`](https://mainnet.qie.digital/tx/0x83966b16c6a86f427f059fe5d344b225eea59e9b20c102e6c51e150b28ae8a7a) |
| 2026-11-29 02:45:20 | Rate | Naira rate published on chain: ₦1,431.93 per US dollar (answer 69836) | [`0x388e36ff…6faba2`](https://mainnet.qie.digital/tx/0x388e36ffb8658b7fc7a81f9e6a8c99e8ca1f440631f1e5c0778403c5bc6faba2) |
| 2026-11-29 08:45:20 | Rate | Naira rate published on chain: ₦1,432.42 per US dollar (answer 69812) | [`0x2d9d59f2…c82b71`](https://mainnet.qie.digital/tx/0x2d9d59f216504ae6fcc864de29e8885c1308ca1249b269ff2b1abdb529c82b71) |
| 2026-11-29 09:38:36 | Funding | 2 QIE sent to Todoku Bridge fee cover so the bridge can cover the next step's network fee for people who arrive with none | [`0xd413137f…ca4ee4`](https://mainnet.qie.digital/tx/0xd413137fa30192f65d2e35e6d8fd06be9b2db5f6cbb1c4b24e8a2b90cfca4ee4) |
| 2026-11-29 14:45:20 | Rate | Naira rate published on chain: ₦1,433.57 per US dollar (answer 69756) | [`0xfee7200f…9aaa32`](https://mainnet.qie.digital/tx/0xfee7200ffffde4861a1981c943bc74420c1b97a2c4c51d15719063a8419aaa32) |
| 2026-11-29 16:00:35 | Deploy | Deployed PayInboxFactory: Bill addresses (production) | [`0x6eaaf4f1…036669`](https://mainnet.qie.digital/tx/0x6eaaf4f1ff13152b1a5d65673e5abfa923d7792226be68522080bc777d036669) |
| 2026-11-29 16:01:00 | Deploy | Deployed PayInboxFactory: Bill addresses (staging) | [`0xabd99ae7…8c3dd7`](https://mainnet.qie.digital/tx/0xabd99ae7078902d14179ee0dc6262a95c44fb59970f603dfccab9cb6d28c3dd7) |
| 2026-11-29 20:45:25 | Rate | Naira rate published on chain: ₦1,433.42 per US dollar (answer 69763) | [`0xc8eba3cb…e37ddb`](https://mainnet.qie.digital/tx/0xc8eba3cb68a00075596cf20f4a4200a376c7a5c2648d1927ce38b1eb04e37ddb) |
| 2026-11-30 02:45:28 | Rate | Naira rate published on chain: ₦1,433.42 per US dollar (answer 69763) | [`0xfc2dd694…accebb`](https://mainnet.qie.digital/tx/0xfc2dd694b187f13bd24bd653c0a66706c83c43744aa5012e9ead8bc3dcaccebb) |
| 2026-11-30 08:45:29 | Rate | Naira rate published on chain: ₦1,433.42 per US dollar (answer 69763) | [`0xc1535e4a…471654`](https://mainnet.qie.digital/tx/0xc1535e4a1b1f8379892de81489a6fb3cefbfcecedc712091dd0ed60f4d471654) |
| 2026-11-30 14:45:30 | Rate | Naira rate published on chain: ₦1,442.92 per US dollar (answer 69304) | [`0x0600fed0…c483c0`](https://mainnet.qie.digital/tx/0x0600fed0133059e2017e96eb83ccde5814d5b08c1c9f61c609620fe3c9c483c0) |
| 2026-11-30 19:42:17 | Payment | Bill paid in QIE, swapped on QIEDEX and held in the production escrow (0.070199 QUSDC) | [`0x64f7a7d0…5fe610`](https://mainnet.qie.digital/tx/0x64f7a7d0a602fb2e18db04a1c0e1efeeb416eb3796f805d308634104615fe610) |
| 2026-11-30 19:42:28 | Release | Bill delivered: released to the treasury from the production escrow (0.070199 QUSDC) | [`0x61472b13…b9f21f`](https://mainnet.qie.digital/tx/0x61472b13a1edde1b27b611933231aafaafe8d3d638a8ff6aa27c82602cb9f21f) |
| 2026-11-30 19:42:31 | Reward | Cashback or invite reward paid: 0.003115 QIE to `0x089f…a68e` | [`0x0166ff63…e9dc2f`](https://mainnet.qie.digital/tx/0x0166ff63c8b0663fb3de009e04532c3d0db4e0f30900e490b823915a48e9dc2f) |
| 2026-11-30 20:50:05 | Rate | Naira rate published on chain: ₦1,439.06 per US dollar (answer 69490) | [`0x8faa6352…f9b2ca`](https://mainnet.qie.digital/tx/0x8faa6352400e3d46c9b38a2a54d77faa26f9eb68ae49dbc94293b8d0e1f9b2ca) |
| 2026-11-30 20:58:35 | Payment | Bill paid in QIE, swapped on QIEDEX and held in the production escrow (0.070192 QUSDC) | [`0x7072cef6…7caba3`](https://mainnet.qie.digital/tx/0x7072cef601bb106ded7ea1c6ce622fb81d8b4b99d5f69da4c1a9ba717c7caba3) |
| 2026-11-30 20:58:46 | Release | Bill delivered: released to the treasury from the production escrow (0.070192 QUSDC) | [`0x12785ea9…bc54d6`](https://mainnet.qie.digital/tx/0x12785ea99e3d83637bac26bb65f81c7ed338d76eb9ea0587d549ce6307bc54d6) |
| 2026-11-30 20:58:53 | Reward | Cashback or invite reward paid: 0.003115 QIE to `0xBcDd…9B81` | [`0x4bb5d8e4…346880`](https://mainnet.qie.digital/tx/0x4bb5d8e45fed014bec9b089be5cefd1c77b0e0dee85477756815a3b5b5346880) |
| 2026-11-30 22:18:19 | Payment | Bill paid in QIE, swapped on QIEDEX and held in the production escrow (0.070192 QUSDC) | [`0x6e82acc3…69a050`](https://mainnet.qie.digital/tx/0x6e82acc36692c0edbe051fcfaf83f1890f480b90a42239497cb25c5fee69a050) |
| 2026-11-30 22:18:30 | Release | Bill delivered: released to the treasury from the production escrow (0.070192 QUSDC) | [`0x5ec15f23…96cc44`](https://mainnet.qie.digital/tx/0x5ec15f23ba21d6fe79fdfc2f014899a8a1dcba5f464874b3a34890a5ba96cc44) |
| 2026-11-30 22:18:34 | Reward | Cashback or invite reward paid: 0.003115 QIE to `0x18fb…6b78` | [`0x558cce64…3584fd`](https://mainnet.qie.digital/tx/0x558cce648184af57b50c87669706570583d0247ad0002807b2293a3d463584fd) |
