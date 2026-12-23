"use client";
import { useState } from "react";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("failed"); // f.eks. ingen tilgang til utklippstavla. Verdien står synlig ved siden av.
    }
    setTimeout(() => setStatus("idle"), 2000);
  }
  return (
    <button type="button" onClick={copy} className="btn-ghost whitespace-nowrap" aria-live="polite">
      {status === "copied" ? "Kopiert!" : status === "failed" ? "Kunne ikke kopiere" : label}
    </button>
  );
}
