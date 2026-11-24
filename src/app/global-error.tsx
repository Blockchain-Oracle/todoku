"use client";

/**
 * The last resort, when the root layout itself fails: no fonts or theme are loaded here, so it carries its own few
 * styles in the Payday Paper colours.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          background: "#f2efe9",
          color: "#161617",
          font: "16px/1.55 ui-sans-serif, system-ui, sans-serif",
          padding: 24,
          textAlign: "center",
        }}
      >
        <main style={{ maxWidth: 440 }}>
          <h1 style={{ fontSize: 32, lineHeight: 1.15, letterSpacing: "-0.03em", margin: 0 }}>Todoku didn’t load</h1>
          <p style={{ color: "#454340", marginTop: 12 }}>
            Something went wrong on our side. Any payment you made is safe in the escrow on QIE.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 24, height: 48, padding: "0 24px", borderRadius: 999, border: 0, background: "#161617", color: "#f2efe9", font: "600 15px ui-sans-serif, system-ui", cursor: "pointer" }}
          >
            Try again
          </button>
          {error.digest ? <p style={{ marginTop: 20, fontSize: 13, color: "#66635e" }}>Reference for support: {error.digest}</p> : null}
        </main>
      </body>
    </html>
  );
}
