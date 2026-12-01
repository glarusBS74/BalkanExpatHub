import { Resend } from 'resend';
import { serverEnv } from '@/lib/env';

export type AuthEmailKind = 'confirm_signup' | 'magic_link';

const COPY: Record<AuthEmailKind, { subject: string; heading: string; body: string; button: string }> = {
  confirm_signup: {
    subject: 'Потвърди акаунта си в BalkanExpatHub',
    heading: 'Още една стъпка',
    body: 'Натисни бутона, за да потвърдиш имейла си. Всички данни от пробния период ще бъдат запазени в акаунта ти.',
    button: 'Потвърди акаунта',
  },
  magic_link: {
    subject: 'Твоят линк за вход в BalkanExpatHub',
    heading: 'Вход с Magic Link',
    body: 'Натисни бутона, за да влезеш. Данните от пробния период ще бъдат прехвърлени в акаунта ти.',
    button: 'Влез в BalkanExpatHub',
  },
};

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export async function sendAuthEmail(to: string, link: string, kind: AuthEmailKind): Promise<void> {
  const copy = COPY[kind];
  const safeLink = escapeHtml(link);
  const resend = new Resend(serverEnv.resendApiKey());

  const { error } = await resend.emails.send({
    from: serverEnv.resendFrom(),
    to,
    subject: copy.subject,
    text: `${copy.heading}\n\n${copy.body}\n\n${link}\n\nАко не си заявявал(а) това, игнорирай имейла.`,
    html: `<!doctype html><html lang="bg"><body style="font-family:Arial,sans-serif;background:#f6f7f9;padding:24px">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:32px">
    <h1 style="font-size:20px;margin:0 0 12px;color:#111">${copy.heading}</h1>
    <p style="color:#444;line-height:1.5">${copy.body}</p>
    <p style="margin:28px 0"><a href="${safeLink}" style="background:#0f766e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${copy.button}</a></p>
    <p style="color:#888;font-size:12px">Линкът е еднократен. Ако не си заявявал(а) това, игнорирай имейла.</p>
  </div></body></html>`,
  });

  if (error) throw new Error(`Resend error: ${error.message}`);
}
