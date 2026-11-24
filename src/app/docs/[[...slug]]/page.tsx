import { DocsBody, DocsDescription, DocsPage, DocsTitle, MarkdownCopyButton, ViewOptionsPopover } from "fumadocs-ui/layouts/notebook/page";
import { createRelativeLink } from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { docsComponents } from "@/components/docs/mdx";
import { pageImage, source } from "@/lib/docs/source";

// Unknown slugs wait for the full render, so notFound() sends a real 404 (cacheComponents).
export const ensureStatic = "navigation";
// Every page is prerendered from generateStaticParams; reading params up front is intended.
export const instant = false;

export default async function DocsRoute(props: PageProps<"/docs/[[...slug]]">) {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) notFound();

  const MDX = page.data.body;
  const markdownUrl = `${page.url}.md`;
  return (
    <DocsPage toc={page.data.toc} full={page.data.full} breadcrumb={{ includeRoot: true }}>
      {/* The site-wide skip link lands here. */}
      <span id="main" tabIndex={-1} />
      <DocsTitle className="font-display tracking-[-0.03em]">{page.data.title}</DocsTitle>
      <DocsDescription className="mb-0 text-body">{page.data.description}</DocsDescription>
      <div className="flex flex-row items-center gap-2 border-b pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover markdownUrl={markdownUrl} />
      </div>
      <DocsBody>
        <MDX components={docsComponents({ a: createRelativeLink(source, page) })} />
      </DocsBody>
    </DocsPage>
  );
}

export async function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata(props: PageProps<"/docs/[[...slug]]">): Promise<Metadata> {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) notFound();
  const image = pageImage(page).url;
  return {
    title: page.data.title,
    description: page.data.description,
    openGraph: { images: image },
    twitter: { card: "summary_large_image", images: image },
    alternates: { types: { "text/markdown": `${page.url}.md` } },
  };
}
