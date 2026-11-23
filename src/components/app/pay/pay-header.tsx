"use client";

import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

/** Back and the screen's title, shared by every pay screen; `aside` holds a link like "Find a token". */
export function PayHeader({ title, onBack, aside }: { title: string; onBack: () => void; aside?: ReactNode }) {
  return (
    <header className="flex items-center gap-2 pt-1">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        className="-ml-2 grid size-10 place-items-center rounded-full transition-colors hover:bg-muted"
      >
        <ArrowLeft className="size-5" />
      </button>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">{title}</h1>
      {aside ? <div className="ml-auto">{aside}</div> : null}
    </header>
  );
}
