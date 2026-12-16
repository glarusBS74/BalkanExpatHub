import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Опреснява Supabase сесията (cookies) при всяка заявка.
// Гост сесия НЕ се създава тук, а в браузъра (GuestBootstrap), за да не
// създават ботове и link preview-та анонимни потребители.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Не слагай код между createServerClient и getClaims(). getClaims() опреснява
  // изтекъл токен и проверява подписа локално (без заявка към Auth при всеки клик).
  await supabase.auth.getClaims();

  return response;
}
