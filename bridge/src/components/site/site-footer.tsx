import { clientEnv } from "@/config/env";

/** Built on QIE, and plain about who runs what: the lanes are QIE's own bridge; Todoku holds no funds. */
export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border">
      <div className="wrap flex flex-col gap-3 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>
          Lands through QIE&apos;s own bridge. Todoku never holds your money and takes no fee.
        </p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
          <a className="hover:text-foreground" href={clientEnv.NEXT_PUBLIC_TODOKU_URL}>
            Todoku
          </a>
          <a className="hover:text-foreground" href={`${clientEnv.NEXT_PUBLIC_TODOKU_URL}/docs`}>
            Docs
          </a>
          <a className="hover:text-foreground" href="https://github.com/Blockchain-Oracle/todoku">
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
