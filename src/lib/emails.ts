import "server-only";
import type { Email } from "@/lib/resend";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function layout(title: string, bodyHtml: string, ctaUrl: string, ctaLabel: string, footer: string) {
  const url = esc(ctaUrl);
  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#14213d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;padding:32px">
<tr><td style="font-size:20px;font-weight:700;padding-bottom:16px">BalkanExpatHub</td></tr>
<tr><td style="font-size:22px;font-weight:600;padding-bottom:12px">${esc(title)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;padding-bottom:24px">${bodyHtml}</td></tr>
<tr><td style="padding-bottom:24px"><a href="${url}" style="background:#0b6e4f;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;display:inline-block">${esc(ctaLabel)}</a></td></tr>
<tr><td style="font-size:12px;color:#5c677d;line-height:1.5">If the button doesn't work, paste this link into your browser:<br><span style="word-break:break-all">${url}</span><br><br>${esc(footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

const SECURITY_NOTE =
  "This link is personal and single-use. If you didn't request it, you can ignore this email.";

export function welcomeBetaEmail(to: string, magicUrl: string): Email {
  return {
    to,
    subject: "Your BalkanExpatHub Beta access is ready",
    html: layout(
      "You're in — welcome to the Beta 30",
      `<p style="margin:0 0 12px">You secured one of the 30 free Beta seats. Your account is already on the free Beta plan.</p>
       <p style="margin:0">Click below to finish onboarding. The link expires soon; if it has, request a fresh one on the sign-in page.</p>`,
      magicUrl,
      "Complete onboarding",
      SECURITY_NOTE,
    ),
    text: `You're in — welcome to the BalkanExpatHub Beta 30.\n\nYour account is on the free Beta plan. Finish onboarding here:\n${magicUrl}\n\n${SECURITY_NOTE}`,
  };
}

export function welcomeInviteEmail(to: string, magicUrl: string): Email {
  return {
    to,
    subject: "Welcome to BalkanExpatHub — finish setting up",
    html: layout(
      "Welcome aboard",
      `<p style="margin:0 0 12px">Your invitation has been accepted and your account is ready.</p>
       <p style="margin:0">Click below to finish onboarding. The link expires soon; if it has, request a fresh one on the sign-in page.</p>`,
      magicUrl,
      "Complete onboarding",
      SECURITY_NOTE,
    ),
    text: `Welcome to BalkanExpatHub. Your invitation has been accepted. Finish onboarding here:\n${magicUrl}\n\n${SECURITY_NOTE}`,
  };
}

export function signInEmail(to: string, magicUrl: string): Email {
  return {
    to,
    subject: "Your BalkanExpatHub sign-in link",
    html: layout(
      "Sign in to BalkanExpatHub",
      `<p style="margin:0">Use the button below to sign in. No password needed.</p>`,
      magicUrl,
      "Sign in",
      SECURITY_NOTE,
    ),
    text: `Sign in to BalkanExpatHub:\n${magicUrl}\n\n${SECURITY_NOTE}`,
  };
}

export function waitlistEmail(to: string): Email {
  return {
    to,
    subject: "You're on the BalkanExpatHub waitlist",
    html: `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#14213d;padding:24px;line-height:1.6">
<h2 style="margin:0 0 12px">BalkanExpatHub</h2>
<p>All 30 free Beta seats are taken, so we've added you to the waitlist. We'll email you as soon as a seat opens up.</p></body></html>`,
    text: "All 30 free BalkanExpatHub Beta seats are taken, so we've added you to the waitlist. We'll email you as soon as a seat opens up.",
  };
}

export function partnerInviteEmail(to: string, joinUrl: string, planLabel: string, role: string): Email {
  return {
    to,
    subject: "You're invited to BalkanExpatHub",
    html: layout(
      "You've been invited",
      `<p style="margin:0 0 12px">You've been invited to BalkanExpatHub with the <strong>${esc(planLabel)}</strong> plan (role: ${esc(role)}).</p>
       <p style="margin:0">Accept the invitation and we'll send a one-time sign-in link to this address.</p>`,
      joinUrl,
      "Accept invitation",
      "This invitation is personal. If you weren't expecting it, you can ignore this email.",
    ),
    text: `You've been invited to BalkanExpatHub (${planLabel}, role: ${role}).\nAccept here: ${joinUrl}\n\nThis invitation is personal. If you weren't expecting it, ignore this email.`,
  };
}
