import { docsLlms } from "@/lib/docs/source";

/** One docs page (or one section) as Markdown: /docs/<page>.md and /docs/<section>.txt rewrite here. */
export async function GET(_req: Request, { params }: RouteContext<"/llms.mdx/[...path]">) {
  const { path } = await params;
  return (await docsLlms.serve(`/${path.join("/")}`)) ?? new Response(null, { status: 404 });
}

export async function generateStaticParams() {
  const params: { path: string[] }[] = [];
  for (const file of await docsLlms.files()) {
    if (!/^\/llms(-full)?\.txt$/.test(file)) params.push({ path: decodeURI(file).slice(1).split("/") });
  }
  return params;
}
