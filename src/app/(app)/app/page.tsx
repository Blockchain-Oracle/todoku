import type { Metadata } from "next";

import { HomeScreen } from "@/components/app/home-screen";

export const metadata: Metadata = { title: "Home" };

export default function AppHomePage() {
  return <HomeScreen />;
}
