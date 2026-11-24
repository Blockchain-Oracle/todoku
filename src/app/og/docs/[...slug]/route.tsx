import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";

import { pageImage, source } from "@/lib/docs/source";
import { googleFont } from "@/lib/og-fonts";

/**
 * A docs page's link preview: the page title on warm paper with the section as a mono label and the wordmark's
 * orange dot, in the landing's share-image style. Drawn at build time, one PNG per page.
 */

const SECTION: Record<string, string> = { guide: "Guide", qie: "Built on QIE", developers: "Developers", trust: "Trust" };

export async function GET(_req: Request, { params }: RouteContext<"/og/docs/[...slug]">) {
  const { slug } = await params;
  const page = source.getPage(slug.slice(0, -1));
  if (!page) notFound();

  const title = page.data.title;
  const description = page.data.description ?? "";
  const section = SECTION[page.slugs[0] ?? ""] ?? "Docs";
  const [display, body, mono] = await Promise.all([
    googleFont("Funnel Display", 600, `todoku${title}`),
    googleFont("Funnel Sans", 500, `${description}Docs`),
    googleFont("Geist Mono", 500, `${section.toUpperCase()}DOCS·`),
  ]);
  const fonts = [
    ...(display ? [{ name: "Display", data: display, weight: 600 as const, style: "normal" as const }] : []),
    ...(body ? [{ name: "Body", data: body, weight: 500 as const, style: "normal" as const }] : []),
    ...(mono ? [{ name: "Mono", data: mono, weight: 500 as const, style: "normal" as const }] : []),
  ];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#f2efe9",
          color: "#161617",
          padding: 72,
          fontFamily: body ? "Body" : "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "flex-start", fontFamily: display ? "Display" : undefined, fontSize: 52, letterSpacing: -2 }}>
            todoku
            <div style={{ width: 14, height: 14, borderRadius: 999, background: "#ff5a1f", marginLeft: 4, marginTop: 6 }} />
          </div>
          <div style={{ display: "flex", fontFamily: mono ? "Mono" : undefined, fontSize: 24, letterSpacing: 3, color: "#66635e" }}>
            {`DOCS · ${section.toUpperCase()}`}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", fontFamily: display ? "Display" : undefined, fontSize: title.length > 34 ? 72 : 88, letterSpacing: -3, lineHeight: 1.02 }}>
            {title}
          </div>
          <div style={{ display: "flex", fontSize: 32, lineHeight: 1.3, color: "#66635e", maxWidth: 980 }}>{description}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts },
  );
}

export function generateStaticParams() {
  return source.getPages().map((page) => ({ slug: pageImage(page).segments }));
}
