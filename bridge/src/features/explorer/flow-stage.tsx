import { LogoImage } from "@/components/ui/token-logo";
import { findChain } from "@/engine/chains";
import { cn } from "@/lib/utils";

/**
 * Many chains, one QIE: every chain the bridge serves on the left, a line from each into QIE, a dot riding each line
 * that has carried a transfer (and a dashed line back out for each that QIE paid out to). Chains nobody used yet stay
 * dim. Lines and dots are SVG; logos and labels are HTML placed on the same grid, so the text stays readable.
 */

interface StageChain {
  chainId: number;
  into: number;
  out: number;
}

interface Layout {
  w: number;
  h: number;
  /** Centre of the chain column and of the QIE hub, in viewBox units. */
  chainX: number;
  hubX: number;
  pad: number;
}

const DESKTOP: Layout = { w: 960, h: 320, chainX: 60, hubX: 790, pad: 30 };
const PHONE: Layout = { w: 360, h: 380, chainX: 34, hubX: 270, pad: 30 };

function rowsY(n: number, l: Layout): number[] {
  const step = n > 1 ? (l.h - l.pad * 2) / (n - 1) : 0;
  return Array.from({ length: n }, (_, i) => (n > 1 ? l.pad + i * step : l.h / 2));
}

function lane(x1: number, y1: number, x2: number, y2: number): string {
  const dx = (x2 - x1) * 0.55;
  return `M${x1} ${y1}C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`;
}

function Lanes({ chains, l, id }: { chains: StageChain[]; l: Layout; id: string }) {
  const ys = rowsY(chains.length, l);
  const hubY = l.h / 2;
  return (
    <svg viewBox={`0 0 ${l.w} ${l.h}`} className="absolute inset-0 size-full" aria-hidden>
      {chains.map((c, i) => {
        const used = c.into + c.out > 0;
        const inPath = lane(l.chainX, ys[i], l.hubX, hubY);
        const outPath = lane(l.hubX, hubY + 7, l.chainX, ys[i] + 7);
        return (
          <g key={c.chainId}>
            <path id={`${id}-in-${i}`} d={inPath} fill="none" stroke={used ? "var(--live)" : "#f2efe9"} strokeOpacity={used ? 0.75 : 0.1} strokeWidth={used ? 2.5 : 1.5} />
            {c.out ? <path id={`${id}-out-${i}`} d={outPath} fill="none" stroke="#f2efe9" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round" /> : null}
            {c.into
              ? Array.from({ length: Math.min(3, c.into) }, (_, k) => (
                  <circle key={k} r="4.5" fill="#f2efe9" opacity="0">
                    <set attributeName="opacity" to={k ? ".55" : "1"} begin={`${i * 0.35 + k * 1.1}s`} />
                    <animateMotion dur="3.3s" begin={`${i * 0.35 + k * 1.1}s`} repeatCount="indefinite">
                      <mpath href={`#${id}-in-${i}`} />
                    </animateMotion>
                  </circle>
                ))
              : null}
            {c.out ? (
              <circle r="3.5" fill="#ff9a6b" opacity="0">
                <set attributeName="opacity" to="1" begin={`${0.6 + i * 0.35}s`} />
                <animateMotion dur="3.8s" begin={`${0.6 + i * 0.35}s`} repeatCount="indefinite">
                  <mpath href={`#${id}-out-${i}`} />
                </animateMotion>
              </circle>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function Stage({ chains, l, id, names, landed }: { chains: StageChain[]; l: Layout; id: string; names: boolean; landed: string }) {
  const ys = rowsY(chains.length, l);
  return (
    <div className="relative w-full" style={{ aspectRatio: `${l.w} / ${l.h}` }}>
      <Lanes chains={chains} l={l} id={id} />
      {chains.map((c, i) => {
        const chain = findChain(c.chainId);
        const used = c.into + c.out > 0;
        return (
          <span
            key={c.chainId}
            title={`${chain?.name}: ${c.into} in, ${c.out} out`}
            className={cn(
              "absolute flex -translate-y-1/2 items-center gap-2 rounded-full bg-[#232321] py-1 pl-1 text-sm ring-1 ring-white/10 transition-opacity",
              names ? "-translate-x-[18px] pr-3" : "-translate-x-1/2 pr-1",
              !used && "opacity-45",
            )}
            style={{ left: `${(l.chainX / l.w) * 100}%`, top: `${(ys[i] / l.h) * 100}%` }}
          >
            <LogoImage src={chain?.logo} symbol={chain?.name ?? "?"} size={names ? 28 : 26} className="rounded-full" />
            {names ? <span className="whitespace-nowrap font-medium text-white/85">{chain?.name}</span> : null}
            <span className={cn("rounded-full px-1.5 font-mono text-xs tabular-nums", used ? "bg-[var(--live)] text-white" : "bg-white/10 text-white/50")}>{c.into + c.out}</span>
          </span>
        );
      })}
      {/* The hub: QIE itself, breathing. */}
      <span className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2" style={{ left: `${(l.hubX / l.w) * 100}%`, top: "50%" }}>
        <span className="relative grid place-items-center">
          <span aria-hidden className="absolute size-[140%] animate-ping rounded-full bg-[var(--live)]/15 [animation-duration:2.8s]" />
          <span aria-hidden className="absolute size-[175%] rounded-full bg-[radial-gradient(closest-side,rgb(255_90_31/0.35),transparent)]" />
          <LogoImage src="/tokens/qie.webp" symbol="QIE" size={names ? 76 : 56} className="relative ring-4 ring-[#161617]" />
        </span>
        <span className="text-center">
          <span className="block font-display text-lg font-bold leading-none tracking-[-0.03em]">QIE</span>
          <span className="mt-1 block whitespace-nowrap font-mono text-[11px] text-white/50">{landed}</span>
        </span>
      </span>
    </div>
  );
}

export function FlowStage({ chains, landed }: { chains: StageChain[]; landed: string }) {
  return (
    <div className="relative isolate overflow-hidden rounded-[2rem] bg-[#161617] px-4 py-6 text-white shadow-[0_32px_64px_-40px_rgba(22,22,23,0.5)] ring-1 ring-white/8 sm:px-8 sm:py-8">
      <div aria-hidden className="absolute -right-24 top-1/2 -z-10 size-[30rem] -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_90_31/0.22),transparent)] blur-2xl" />
      <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em] text-white/45">
        <span>{chains.length} chains → QIE</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded-full bg-[var(--live)]" /> In
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-0 w-4 border-t-2 border-dotted border-white/50" /> Out
          </span>
        </span>
      </div>
      <div className="hidden md:block">
        <Stage chains={chains} l={DESKTOP} id="stage-d" names landed={landed} />
      </div>
      <div className="md:hidden">
        <Stage chains={chains} l={PHONE} id="stage-p" names={false} landed={landed} />
      </div>
    </div>
  );
}
