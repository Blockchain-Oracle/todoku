import type { Metadata } from "next";

import { TryScreen } from "@/components/app/try-screen";

export const metadata: Metadata = {
  title: "Try it from anywhere",
  description: "Gift ₦100 of airtime to the Todoku demo line with QIE and watch it arrive, from anywhere.",
};

export default function TryPage() {
  return <TryScreen />;
}
