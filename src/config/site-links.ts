import { BRIDGE_URL } from "@/lib/bridge";

/**
 * The one set of links every surface's header shows (the landing hero, the site bar, the docs): paying bills, the
 * Bridge, AI apps, the public record and the docs. Every surface is one click from the others.
 */
export const SITE_LINKS = [
  { href: "/#pay", label: "Pay bills" },
  { href: BRIDGE_URL, label: "Bridge" },
  { href: "/#ai", label: "AI apps" },
  { href: "/scorecard", label: "Scorecard" },
  { href: "/demo", label: "Demo" },
  { href: "/docs", label: "Docs" },
] as const;

/** Todoku's source, linked with the GitHub mark from the landing hero, the site bar, the footer and the docs. */
export const GITHUB_URL = "https://github.com/Blockchain-Oracle/todoku";

/**
 * The demo video's YouTube id (the part after `watch?v=`), shown on /demo. Null until it's published: the page then
 * says the video is on its way and walks through the same proof live.
 */
export const DEMO_VIDEO_ID: string | null = null;
