/* eslint-disable @next/next/no-img-element -- local logos */
import { aiApps } from "@/mcp/apps";
import { mcpEndpoint } from "@/mcp/url";

/** The AI apps Todoku works in (src/mcp/apps.ts, shared with the MCP home), with what each one shows. */
export function AiAppGrid() {
  const APPS = aiApps(mcpEndpoint());
  return (
    <div className="not-prose my-6 grid gap-2 sm:grid-cols-2">
      {APPS.map((app) => (
        <div key={app.name} className="flex items-center gap-3 rounded-2xl border border-fd-border bg-fd-card p-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-fd-border bg-white">
            <img src={app.logo} alt="" width={20} height={20} className="size-5" />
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
            {app.shows === "card" ? "Cards" : "Text"}
          </span>
        </div>
      ))}
    </div>
  );
}
