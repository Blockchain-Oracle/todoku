"use client";

import { useCreateWallet, useLogin, useLoginWithPasskey, usePrivy, useSignupWithPasskey, useWallets } from "@privy-io/react-auth";
import { Fingerprint, Loader2, Wallet } from "lucide-react";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { useConnection } from "@/hooks/use-connection";
import { sessionQuery } from "@/hooks/session-query";

import { ResponsiveSheet } from "./responsive-sheet";

/**
 * The one sign-in sheet (S1, NEAR Business's order): a passkey first, which creates a Todoku wallet for the person
 * with Face ID / Touch ID, then any wallet they already have (QIE Wallet, MetaMask, a phone wallet by QR, through
 * Privy's wallet list, which signs them in as it connects). Any screen opens it with `useConnectSheet().open()`;
 * `open(then)` runs `then` once the person is signed in, so the action they were taking carries on.
 */

const ConnectSheetContext = createContext<{ open: (then?: unknown) => void; close: () => void } | null>(null);

export function useConnectSheet() {
  const ctx = useContext(ConnectSheetContext);
  if (!ctx) throw new Error("useConnectSheet must be used inside ConnectSheetProvider");
  return ctx;
}

const NOTHING_SIGNED = "Nothing was signed. Try again when you’re ready.";

export function ConnectSheetProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const after = useRef<(() => void) | null>(null);
  const { authenticated } = usePrivy();
  const { address } = useConnection();
  const session = useQuery(sessionQuery());
  // Signed in = Privy says so AND our cookie names the same wallet (private screens call our API next).
  const signedIn = authenticated && Boolean(address) && session.data?.address?.toLowerCase() === address?.toLowerCase();

  // Buttons pass `open` straight to onClick, so a click event can arrive here: only a function is "carry on with".
  const open = useCallback((then?: unknown) => {
    after.current = typeof then === "function" ? (then as () => void) : null;
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo(() => ({ open, close }), [open, close]);

  // Signed in: close the sheet and carry on with what the person was doing.
  useEffect(() => {
    if (!signedIn) return;
    const then = after.current;
    after.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- closing in answer to the sign-in finishing
    setOpen(false);
    then?.();
  }, [signedIn]);

  return (
    <ConnectSheetContext.Provider value={value}>
      {children}
      <ResponsiveSheet
        open={isOpen && !(authenticated && address)}
        onOpenChange={setOpen}
        title="Sign in to Todoku"
        description="Use a passkey for the easiest start, or connect a wallet you already have."
      >
        <SignInOptions onWallet={close} />
      </ResponsiveSheet>
    </ConnectSheetContext.Provider>
  );
}

function SignInOptions({ onWallet }: { onWallet: () => void }) {
  const { wallets } = useWallets();
  const { createWallet } = useCreateWallet();
  const { signupWithPasskey, state: signupState } = useSignupWithPasskey();
  const { loginWithPasskey, state: loginState } = useLoginWithPasskey();
  const { login } = useLogin();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"signup" | "login" | null>(null);

  const passkeyBusy = busy !== null || signupState.status === "submitting-response" || loginState.status === "submitting-response";

  /** A passkey account needs its wallet: made right after sign-up (Privy's modal isn't used, so it isn't automatic). */
  const ensureWallet = useCallback(async () => {
    if (wallets.some((w) => w.walletClientType === "privy")) return;
    await createWallet().catch(() => undefined);
  }, [wallets, createWallet]);

  const passkey = async (mode: "signup" | "login") => {
    setError(null);
    setBusy(mode);
    try {
      if (mode === "signup") await signupWithPasskey();
      else await loginWithPasskey();
      await ensureWallet();
    } catch {
      setError(NOTHING_SIGNED);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4 pb-2">
      <section className="space-y-3 rounded-3xl border border-border bg-card p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-wash">
            <Fingerprint className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold">Passkey</p>
            <p className="text-sm text-muted-foreground">Face ID, Touch ID or your phone. A Todoku wallet is made for you.</p>
          </div>
        </div>
        <Button className="w-full" size="lg" onClick={() => passkey("signup")} loading={busy === "signup"} disabled={passkeyBusy}>
          Create an account
        </Button>
        <button
          type="button"
          onClick={() => passkey("login")}
          disabled={passkeyBusy}
          className="flex min-h-11 w-full items-center justify-center gap-2 text-sm font-semibold underline-offset-4 hover:underline disabled:opacity-60"
        >
          {busy === "login" ? <Loader2 className="size-4 animate-spin" /> : null}
          I already have a passkey
        </button>
      </section>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>

      <button
        type="button"
        onClick={() => {
          setError(null);
          // Privy's wallet list takes over (QIE Wallet first, MetaMask, a QR for phone wallets) and signs in as it connects.
          onWallet();
          login({ loginMethods: ["wallet"] });
        }}
        className="flex w-full items-center gap-3 rounded-3xl border border-border bg-card p-4 text-left transition-colors hover:bg-muted"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-wash">
          <Wallet className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Connect a wallet</span>
          <span className="block text-sm text-muted-foreground">QIE Wallet, MetaMask, or a phone wallet by QR</span>
        </span>
        <span className="flex -space-x-2">
          {["/logos/qie-wallet.png", "/logos/metamask.png", "/logos/walletconnect.png"].map((src) => (
            // eslint-disable-next-line @next/next/no-img-element -- local wallet marks
            <img key={src} src={src} alt="" width={28} height={28} className="size-7 rounded-full border-2 border-card bg-white object-contain" />
          ))}
        </span>
      </button>

      {error ? <FormError className="text-center">{error}</FormError> : null}
    </div>
  );
}
