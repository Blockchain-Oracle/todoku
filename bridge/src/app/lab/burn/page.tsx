import { notFound } from "next/navigation";

import { BurnLab } from "@/features/lab/burn-lab";

/**
 * S00 lane test, local only: burn a little WQIE on BNB Chain from your own wallet and watch QIE's bridge release
 * native QIE on QIE without anyone calling its POST /claim. Removed once the real flow (S03) replaces it.
 */
export default function BurnLabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <BurnLab />;
}
