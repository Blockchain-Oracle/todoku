import { SiteFooter } from "@/components/site/site-footer";
import { LandingNav } from "@/features/landing/nav";

/** The landing page: a floating pill nav (no wallet code loads here), the page, the same footer as the app. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <LandingNav />
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
