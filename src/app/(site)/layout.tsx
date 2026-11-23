import { SiteFrame } from "@/components/site/site-frame";

/** Public pages: server-rendered, no wallet providers. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return <SiteFrame>{children}</SiteFrame>;
}
