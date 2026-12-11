import { NextResponse, type NextRequest } from 'next/server';
import { isStorageConfigured } from '@/lib/env';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';
import {
  ForbiddenError,
  ValidationError,
  deleteRoom,
  signSubmissionMedia,
  upsertRoom,
} from '@/lib/services/collection-storage';
import { roomInputSchema, uuidSchema } from '@/lib/validations/collection';

function readToken(req: NextRequest): string {
  return (req.headers.get('x-edit-token') ?? '').trim();
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; roomId: string }> },
) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ error: 'Storage is not configured on the server.' }, { status: 503 });
  }
  const ip = clientIpFromRequest(req);
  const rl = checkRateLimit(`save-room:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  const { id, roomId } = await params;
  if (!uuidSchema.safeParse(id).success || !uuidSchema.safeParse(roomId).success) {
    return NextResponse.json({ error: 'Invalid PG or room id.' }, { status: 400 });
  }
  const token = readToken(req);
  if (!token) {
    return NextResponse.json({ error: 'Missing resume token.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = roomInputSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    parsed.error.issues.forEach((i) => {
      fieldErrors[i.path.join('.')] = i.message;
    });
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Please check the room details.', fieldErrors },
      { status: 400 },
    );
  }

  try {
    const { submission } = await upsertRoom(id, token, roomId, parsed.data);
    const signed = await signSubmissionMedia(submission);
    return NextResponse.json({ submission: signed });
  } catch (err) {
    if (err instanceof ForbiddenError) return NextResponse.json({ error: err.message }, { status: 403 });
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    return NextResponse.json({ error: 'Could not save room.' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; roomId: string }> },
) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ error: 'Storage is not configured on the server.' }, { status: 503 });
  }
  const { id, roomId } = await params;
  if (!uuidSchema.safeParse(id).success || !uuidSchema.safeParse(roomId).success) {
    return NextResponse.json({ error: 'Invalid PG or room id.' }, { status: 400 });
  }
  const token = readToken(req);
  if (!token) {
    return NextResponse.json({ error: 'Missing resume token.' }, { status: 401 });
  }

  try {
    const updated = await deleteRoom(id, token, roomId);
    const signed = await signSubmissionMedia(updated);
    return NextResponse.json({ submission: signed });
  } catch (err) {
    if (err instanceof ForbiddenError) return NextResponse.json({ error: err.message }, { status: 403 });
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    return NextResponse.json({ error: 'Could not delete room.' }, { status: 500 });
  }
}
