import { docsLlms } from "@/lib/docs/source";

/** An index of every docs page, for AI readers. */
export async function GET() {
  return (await docsLlms.serve("/llms.txt"))!;
}
