import { NextResponse, type NextRequest } from 'next/server';
import { isStorageConfigured } from '@/lib/env';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';
import {
  ConflictError,
  ForbiddenError,
  ValidationError,
  readPgManifest,
  signSubmissionMedia,
  stripSecretFields,
  updatePgDetails,
  verifyEditToken,
} from '@/lib/services/collection-storage';
import { pgDraftPatchSchema, uuidSchema } from '@/lib/validations/collection';

function readToken(req: NextRequest): string {
  return (req.headers.get('x-edit-token') ?? req.nextUrl.searchParams.get('token') ?? '').trim();
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ error: 'Storage is not configured on the server.' }, { status: 503 });
  }
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid PG id.' }, { status: 400 });
  }
  const token = readToken(req);
  if (!token) {
    return NextResponse.json({ error: 'Missing resume token for this PG.' }, { status: 401 });
  }

  const manifest = await readPgManifest(id).catch(() => null);
  if (!manifest) return NextResponse.json({ error: 'PG submission not found.' }, { status: 404 });
  if (!verifyEditToken(manifest, token)) return NextResponse.json({ error: 'Invalid resume token.' }, { status: 403 });

  const signed = await signSubmissionMedia(stripSecretFields(manifest));
  return NextResponse.json({ submission: signed }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ error: 'Storage is not configured on the server.' }, { status: 503 });
  }
  const ip = clientIpFromRequest(req);
  const rl = checkRateLimit(`patch-pg:${ip}`, 90, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many save requests. Slow down slightly.' }, { status: 429 });
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid PG id.' }, { status: 400 });
  }
  const token = readToken(req);
  if (!token) {
    return NextResponse.json({ error: 'Missing resume token for this PG.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = pgDraftPatchSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    parsed.error.issues.forEach((i) => {
      fieldErrors[i.path.join('.')] = i.message;
    });
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Please check the highlighted fields.', fieldErrors },
      { status: 400 },
    );
  }

  try {
    const updated = await updatePgDetails(id, token, parsed.data);
    const signed = await signSubmissionMedia(updated);
    return NextResponse.json({ submission: signed });
  } catch (err) {
    if (err instanceof ForbiddenError) return NextResponse.json({ error: err.message }, { status: 403 });
    if (err instanceof ConflictError) return NextResponse.json({ error: err.message }, { status: 409 });
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    return NextResponse.json({ error: 'Could not update PG details.' }, { status: 500 });
  }
}
