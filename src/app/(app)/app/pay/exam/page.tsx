import type { Metadata } from "next";

import { ExamFlow } from "@/components/app/pay/exam-flow";

export const metadata: Metadata = { title: "Buy exam PINs" };

export default function Page() {
  return <ExamFlow />;
}
