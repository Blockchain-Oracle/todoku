import { DocsLayout } from "fumadocs-ui/layouts/notebook";
import { RootProvider } from "fumadocs-ui/provider/next";

import { docsOptions } from "@/lib/docs/layout";
import { source } from "@/lib/docs/source";

/**
 * The docs shell: Fumadocs' Notebook layout with the four sections as tabs in the top bar. The app's own theme
 * provider stays in charge (theme enabled: false), so light and dark follow the rest of Todoku.
 */
export default function DocsShell({ children }: LayoutProps<"/docs">) {
  const { nav, ...base } = docsOptions();
  return (
    <RootProvider theme={{ enabled: false }}>
      <DocsLayout
        {...base}
        nav={{ ...nav, mode: "top" }}
        tabMode="navbar"
        tabs={{
          transform: (tab) => ({
            ...tab,
            title: (
              <span className="inline-flex items-center gap-1.5 [&_svg]:size-4">
                {tab.icon}
                {tab.title}
              </span>
            ),
          }),
        }}
        tree={source.getPageTree()}
      >
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
