import { ServiceGrid } from "./service-grid";

/**
 * Pay-for-me (C16): pick the bill, fill it in as if paying, and get a link someone else pays. No wallet needed;
 * every pay screen opened from here runs in ask mode (`?ask=1`).
 */
export function AskScreen() {
  return (
    <div className="space-y-5 pb-6 pt-1">
      <header>
        <h1 className="font-display text-[2.1rem] font-semibold leading-none tracking-[-0.045em]">Ask someone to pay</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">Make a link for a bill. Anyone can pay it with QIE.</p>
      </header>
      <ServiceGrid heading={false} query="ask=1" />
    </div>
  );
}
