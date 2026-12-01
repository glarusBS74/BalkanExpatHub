"use client";

import { useState } from "react";

type Result = { kind: "ok" | "info" | "err"; text: string } | null;

/**
 * Landing-page email capture for the Beta 30.
 * If your landing page lives elsewhere, POST the same JSON ({ email }) to
 * /api/beta/signup and add that site's origin to ALLOWED_ORIGINS.
 */
export default function BetaSignupForm() {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/beta/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, website }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === "granted") setResult({ kind: "ok", text: data.message });
      else if (res.ok && data.status === "waitlisted") setResult({ kind: "info", text: data.message });
      else setResult({ kind: "err", text: data.message ?? "Something went wrong. Please try again." });
    } catch {
      setResult({ kind: "err", text: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="stack" noValidate>
      <div>
        <label htmlFor="beta-email">Email address</label>
        <input
          id="beta-email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      {/* honeypot — hidden from people and assistive tech */}
      <div className="hp" aria-hidden="true">
        <label htmlFor="beta-website">Website</label>
        <input id="beta-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <button type="submit" disabled={busy || email.length === 0}>
        {busy ? "Reserving your seat…" : "Claim my free Beta seat"}
      </button>
      {result && (
        <div className={`msg ${result.kind}`} role="status">
          {result.text}
        </div>
      )}
    </form>
  );
}
