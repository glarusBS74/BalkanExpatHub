import type { NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/proxy';

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Само там, където има сесия — началната страница и статичните файлове не минават през proxy.
  matcher: ['/app/:path*', '/api/:path*', '/auth/:path*'],
};
