import { createFromSource } from "fumadocs-core/search/server";

import { source } from "@/lib/docs/source";

/** Docs search (⌘K on /docs). */
export const { GET } = createFromSource(source);
