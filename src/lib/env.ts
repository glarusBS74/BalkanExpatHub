// Централизиран достъп до environment променливите с ясни грешки.

function required(name: string, value: string | undefined): string {
  if (!value || value.trim() === '') {
    throw new Error(`Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`);
  }
  return value;
}

// NEXT_PUBLIC_* трябва да се четат буквално, за да ги вгради Next.js в браузъра.
export const publicEnv = {
  supabaseUrl: () => required('NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseKey: () =>
    required('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  siteUrl: () =>
    required('NEXT_PUBLIC_SITE_URL', process.env.NEXT_PUBLIC_SITE_URL).replace(/\/+$/, ''),
};

export const serverEnv = {
  supabaseSecretKey: () => required('SUPABASE_SECRET_KEY', process.env.SUPABASE_SECRET_KEY),
  resendApiKey: () => required('RESEND_API_KEY', process.env.RESEND_API_KEY),
  resendFrom: () => required('RESEND_FROM', process.env.RESEND_FROM),
  guestLinkSecret: () => {
    const secret = required('GUEST_LINK_SECRET', process.env.GUEST_LINK_SECRET);
    if (secret.length < 32) throw new Error('GUEST_LINK_SECRET must be at least 32 characters.');
    return secret;
  },
};
