/* eslint-disable @next/next/no-img-element -- local logos */

/** The AI apps Todoku works in, with what each one shows: the Todoku card, or the same answers as text. */
const APPS: { name: string; logo: string | null; shows: "card" | "text"; how: string }[] = [
  { name: "Claude", logo: "/logos/claude.svg", shows: "card", how: "Custom connector, on web, desktop and mobile" },
  { name: "ChatGPT", logo: "/logos/openai.svg", shows: "card", how: "Connector in developer mode" },
  { name: "Claude Code", logo: "/logos/claude.svg", shows: "text", how: "One command in the terminal" },
  { name: "Codex", logo: "/logos/openai.svg", shows: "text", how: "One command in the terminal" },
  { name: "Cursor", logo: null, shows: "text", how: "A line in mcp.json" },
  { name: "VS Code (Copilot)", logo: "/logos/github-copilot.svg", shows: "text", how: "A line in .vscode/mcp.json" },
];

export function AiAppGrid() {
  return (
    <div className="not-prose my-6 grid gap-2 sm:grid-cols-2">
      {APPS.map((app) => (
        <div key={app.name} className="flex items-center gap-3 rounded-2xl border border-fd-border bg-fd-card p-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-fd-border bg-white">
            {app.logo ? (
              <img src={app.logo} alt="" width={20} height={20} className="size-5" />
            ) : (
              <span className="text-[13px] font-bold text-black">{app.name.slice(0, 2)}</span>
            )}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-fd-foreground">{app.name}</p>
            <p className="text-[13px] text-fd-muted-foreground">{app.how}</p>
          </div>
          <span
            className={
              app.shows === "card"
                ? "ml-auto shrink-0 rounded-full bg-[#dbe7d1] px-2.5 py-1 text-[12px] font-semibold text-[#1e7a4e]"
                : "ml-auto shrink-0 rounded-full bg-fd-muted px-2.5 py-1 text-[12px] font-semibold text-fd-muted-foreground"
            }
          >
            {app.shows === "card" ? "The card" : "Text"}
          </span>
        </div>
      ))}
    </div>
  );
}
