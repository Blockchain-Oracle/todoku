import { BridgeCard } from "@/features/card/bridge-card";

/** One column, the card in the middle (the Uniswap interface's layout); the bridges' live state is the card's status dot. */
export default function Home() {
  return (
    <section className="wrap flex flex-1 flex-col items-center gap-8 py-10 lg:gap-10 lg:py-16">
      <div className="flex max-w-2xl flex-col items-center gap-3 text-center">
        <h1 className="font-display text-[2.6rem] font-bold leading-[0.95] tracking-[-0.045em] text-balance sm:text-6xl">
          Into QIE from any chain. <span className="text-second">Back out to any token.</span>
        </h1>
        <p className="max-w-xl text-lg text-balance text-muted-foreground">Relay and QIE&apos;s own bridge carry it, and native QIE lands ready to pay gas. No sign-in, no fee from us.</p>
      </div>
      <div className="w-full max-w-[30rem]">
        <BridgeCard />
      </div>
    </section>
  );
}
