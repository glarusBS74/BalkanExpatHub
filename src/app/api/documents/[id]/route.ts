import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const UUID_RE = /^[0-9a-f-]{36}$/i;

// GET /api/documents/:entryId → пренасочване към краткотраен signed URL на
// оригиналния документ. Правата се проверяват чрез RLS: ако потребителят не
// вижда записа, не получава и файла.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return new NextResponse('Not found', { status: 404 });

  const supabase = await createClient();
  const { data: entry } = await supabase
    .from('entries_and_documents')
    .select('file_path')
    .eq('id', id)
    .maybeSingle<{ file_path: string | null }>();
  if (!entry?.file_path) return new NextResponse('Not found', { status: 404 });

  const { data, error } = await createAdminClient().storage.from('documents').createSignedUrl(entry.file_path, 120);
  if (error || !data) {
    console.error('createSignedUrl failed', error);
    return new NextResponse('Not available', { status: 502 });
  }

  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { 'Cache-Control': 'private, no-store' } });
}
