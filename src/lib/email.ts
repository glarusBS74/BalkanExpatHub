import { Resend } from 'resend';
import { serverEnv } from '@/lib/env';
import type { Locale } from '@/i18n/config';
import { dictionaryFor } from '@/i18n/server';

export type AuthEmailKind = 'confirm_signup' | 'magic_link';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// Имейлите са на езика, който потребителят е избрал в приложението.
export async function sendAuthEmail(to: string, link: string, kind: AuthEmailKind, locale: Locale): Promise<void> {
  const t = dictionaryFor(locale).email;
  const copy = t[kind];
  const safeLink = escapeHtml(link);
  const resend = new Resend(serverEnv.resendApiKey());

  const { error } = await resend.emails.send({
    from: serverEnv.resendFrom(),
    to,
    subject: copy.subject,
    text: `${copy.heading}\n\n${copy.body}\n\n${link}\n\n${t.footer}`,
    html: `<!doctype html><html lang="${locale}"><body style="font-family:Arial,sans-serif;background:#f6f7f9;padding:24px">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:32px">
    <h1 style="font-size:20px;margin:0 0 12px;color:#111">${escapeHtml(copy.heading)}</h1>
    <p style="color:#444;line-height:1.5">${escapeHtml(copy.body)}</p>
    <p style="margin:28px 0"><a href="${safeLink}" style="background:#0f766e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${escapeHtml(copy.button)}</a></p>
    <p style="color:#888;font-size:12px">${escapeHtml(t.footer)}</p>
  </div></body></html>`,
  });

  if (error) throw new Error(`Resend error: ${error.message}`);
}
