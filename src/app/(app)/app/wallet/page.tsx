import { redirect } from "next/navigation";

/** The wallet is the app's home now; old links land there. */
export default function WalletPage() {
  redirect("/app");
}
