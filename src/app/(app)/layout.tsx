import { AppShell } from "@/components/app/app-shell";
import { AppProviders } from "@/components/providers/app-providers";

/** Wallet-aware routes: providers and the app frame. Public pages stay outside this group, with no wallet code. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <AppProviders>
      <AppShell>{children}</AppShell>
    </AppProviders>
  );
}
