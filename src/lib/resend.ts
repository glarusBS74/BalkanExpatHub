import "server-only";
import { env } from "@/lib/env";

export type Email = { to: string; subject: string; html: string; text: string };

/** Sends one transactional email through the Resend REST API. Throws on failure. */
export async function sendEmail(email: Email): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.resendFrom,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    // Log status only — the body can echo the recipient address.
    throw new Error(`Resend responded ${res.status}`);
  }
}
