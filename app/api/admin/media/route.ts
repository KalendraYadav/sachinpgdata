import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/admin-auth';
import { createSignedMediaDownloadUrl } from '@/lib/services/collection-storage';
import { safeName } from '@/lib/utils';

export async function GET(req: NextRequest) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const path = (req.nextUrl.searchParams.get('path') ?? '').trim();
  const filename = safeName(req.nextUrl.searchParams.get('filename') ?? 'media-file', 'media-file');
  if (!path.startsWith('media/') || path.includes('..')) {
    return NextResponse.json({ error: 'Invalid media path.' }, { status: 400 });
  }

  const url = await createSignedMediaDownloadUrl(path, filename);
  if (!url) {
    return NextResponse.json({ error: 'File unavailable.' }, { status: 404 });
  }
  return NextResponse.redirect(url);
}
