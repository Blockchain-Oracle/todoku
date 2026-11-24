# Third-party notices

## AbaPay (MIT)

The Nigerian mobile-prefix table in `src/config/services.ts` comes from AbaPay's `src/lib/phoneNetwork.ts`
(https://github.com/investorphem/AbaPay, commit d6632ce), MIT License, Copyright (c) the AbaPay authors.

## OpenZeppelin Contracts (MIT)

`contracts/` builds on OpenZeppelin Contracts 5.6.1, MIT License, Copyright (c) 2016-2026 Zeppelin Group Ltd.

## forge-std (MIT / Apache-2.0)

`contracts/lib/forge-std` is vendored from https://github.com/foundry-rs/forge-std.

## UI components

These components were adapted into `src/components`; each keeps its author's licence.

| Component | Author and source | Where |
| --- | --- | --- |
| shadcn/ui primitives (button, dialog, drawer, tabs, …) | shadcn, MIT | `src/components/ui/*` |
| Payments hero section | clevision, 21st.dev | `src/components/ui/pay-hero.tsx` |
| Animated Beam | Magic UI, MIT | `src/components/ui/animated-beam.tsx` |
| Stepper | Origin UI, MIT | `src/components/ui/stepper.tsx` |
| Gauge | designali, 21st.dev | `src/components/ui/gauge.tsx` |
| QR code | kevingirelli, 21st.dev | `src/components/ui/qr-code.tsx` |
| Ticket confirmation card | ravikatiyar162, 21st.dev | `src/components/app/order/receipt-ticket.tsx` |
| Bottom nav bar | arunachalam, 21st.dev | `src/components/app/app-shell.tsx` |
| Share link input group | sean0205, 21st.dev | `src/components/app/share-link.tsx` |
| Integration card, QR scan login | olewandowski1 and dhxwhy, 21st.dev | `src/components/app/telegram-card.tsx` |
| OAuth consent card | Supabase UI, MIT | `src/components/app/oauth/connect-screen.tsx` |

## Fonts

Funnel Display, Funnel Sans and Geist Mono, SIL Open Font License 1.1, served through `next/font`.

## Logos

Network, DisCo, TV, exam-board, QIE, Telegram, Claude and OpenAI marks belong to their owners and are used only to name the service they stand for.
