import { createGetUrl, llms, loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";

/**
 * The docs at /docs (content/docs): four sections shown as tabs (Guide, QIE, Developers, Trust). Pages keep their
 * processed Markdown so every page is also served as plain text for AI readers (/docs/<page>.md, /llms.txt).
 * Only the web app imports this; the worker, the card widget and vitest never do.
 */
const docs = defineDocs({
  dir: "content/docs",
  docs: { schema: pageSchema, postprocess: { includeProcessedMarkdown: true } },
  meta: { schema: metaSchema },
});

export const source = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
  plugins: [lucideIconsPlugin()],
});

// "processed", never "raw": the standalone server has no content/ folder to read from.
export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${page.url})\n\n${page.data.description ?? ""}\n\n${await page.data.getText("processed")}`,
});

const imageUrl = createGetUrl("/og/docs");

/** The link preview of a docs page, drawn at build time. */
export function pageImage(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, "image.png"];
  return { segments, url: imageUrl(segments, page.locale) };
}
