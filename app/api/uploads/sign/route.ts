import { NextResponse, type NextRequest } from 'next/server';
import { isStorageConfigured } from '@/lib/env';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';
import {
  ForbiddenError,
  ValidationError,
  createSignedUploadForBuilding,
  createSignedUploadForRoom,
} from '@/lib/services/collection-storage';
import { signUploadSchema } from '@/lib/validations/collection';

export async function POST(req: NextRequest) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ error: 'Storage is not configured on the server.' }, { status: 503 });
  }
  const ip = clientIpFromRequest(req);
  const rl = checkRateLimit(`sign-upload:${ip}`, 60, 5 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many upload requests. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = signUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid file metadata.' },
      { status: 400 },
    );
  }

  try {
    const signed =
      parsed.data.scope === 'building'
        ? await createSignedUploadForBuilding({
            pgId: parsed.data.pgId,
            editToken: parsed.data.editToken,
            filename: parsed.data.filename,
            mimeType: parsed.data.mimeType,
            fileSize: parsed.data.fileSize,
            replacing: parsed.data.replacing,
          })
        : await createSignedUploadForRoom({
            pgId: parsed.data.pgId,
            editToken: parsed.data.editToken,
            roomId: parsed.data.roomId!,
            kind: parsed.data.kind,
            filename: parsed.data.filename,
            mimeType: parsed.data.mimeType,
            fileSize: parsed.data.fileSize,
            durationSec: parsed.data.durationSec,
            replacing: parsed.data.replacing,
          });
    return NextResponse.json(signed, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (err instanceof ForbiddenError) return NextResponse.json({ error: err.message }, { status: 403 });
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not prepare upload.' },
      { status: 500 },
    );
  }
}
