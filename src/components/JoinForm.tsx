"use client";

import { useState } from "react";

export default function JoinForm({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function accept() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/invites/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      setMsg({ ok: res.ok, text: data.message ?? (res.ok ? "Check your inbox." : "Something went wrong.") });
    } catch {
      setMsg({ ok: false, text: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <button onClick={accept} disabled={busy || msg?.ok === true}>
        {busy ? "Sending…" : "Accept & email me my sign-in link"}
      </button>
      {msg && <div className={`msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</div>}
    </div>
  );
}
