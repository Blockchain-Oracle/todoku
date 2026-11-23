import type { Metadata } from "next";

import { NewDrop } from "@/components/app/drops/new-drop";

export const metadata: Metadata = { title: "New drop" };

export default function NewDropPage() {
  return <NewDrop />;
}
