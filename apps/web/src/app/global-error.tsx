"use client";

import { useEffect } from "react";

/**
 * Self-contained root crash boundary (runs when root layout itself fails).
 * Keeps inline styling so tokens still apply even if globals.css failed to load.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[GlobalError]", {
      message: error?.message,
      digest: error?.digest,
    });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          backgroundColor: "#f8fafc",
          color: "#0f172a",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div
          style={{
            maxWidth: "440px",
            width: "100%",
            borderRadius: "16px",
            border: "1px solid #fecdd3",
            backgroundColor: "#ffffff",
            padding: "28px",
            textAlign: "center",
            boxShadow: "0 4px 16px rgba(15, 23, 42, 0.06)",
          }}
        >
          <h1 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
            Something went wrong
          </h1>
          <p
            style={{
              margin: "10px 0 0",
              fontSize: "13px",
              lineHeight: 1.5,
              color: "#64748b",
            }}
          >
            RankPulse hit an unexpected display error. Your submitted scores
            and data remain safe.
          </p>
          <div
            style={{
              marginTop: "20px",
              display: "flex",
              gap: "8px",
              justifyContent: "center",
            }}
          >
            <button
              type="button"
              onClick={reset}
              style={{
                borderRadius: "8px",
                border: "none",
                backgroundColor: "#2563eb",
                color: "#ffffff",
                padding: "8px 16px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                borderRadius: "8px",
                border: "1px solid #e2e8f0",
                backgroundColor: "#ffffff",
                color: "#0f172a",
                padding: "8px 16px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Reload
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
