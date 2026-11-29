import { redirect } from "next/navigation";

/** Get QIE lives in the Wallet now (S2): your holdings, Receive, and every way QIE gets here. */
export default function GetQiePage() {
  redirect("/app/wallet");
}
