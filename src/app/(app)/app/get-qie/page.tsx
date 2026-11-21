import type { Metadata } from "next";

import { GetQieScreen } from "@/components/app/get-qie-screen";

export const metadata: Metadata = { title: "Get QIE" };

export default function GetQiePage() {
  return <GetQieScreen />;
}
