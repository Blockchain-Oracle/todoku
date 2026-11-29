import { BridgeCard } from "@/features/card/bridge-card";

/** The page is the app: one short line, then the card (Uniswap's "Swap anytime, anywhere."; context/brand/lines.md). */
export default function Home() {
  return (
    <section className="wrap flex flex-1 flex-col items-center gap-8 py-10 lg:gap-9 lg:py-12">
      <h1 className="text-center font-display text-[2.6rem] font-bold leading-[0.95] tracking-[-0.045em] sm:text-6xl">
        Bridge to QIE, <span className="text-second">and back.</span>
      </h1>
      <div className="w-full max-w-[30rem] lg:max-w-[36rem]">
        <BridgeCard />
      </div>
    </section>
  );
}
