import { docsLlms } from "@/lib/docs/source";

/** Every docs page in one text file, for AI readers. */
export async function GET() {
  return (await docsLlms.serve("/llms-full.txt"))!;
}
