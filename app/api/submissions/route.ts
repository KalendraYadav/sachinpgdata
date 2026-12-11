import { NextResponse, type NextRequest } from 'next/server';
import { isStorageConfigured } from '@/lib/env';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';
import { createPgManifest } from '@/lib/services/collection-storage';
import { pgDetailsSchema } from '@/lib/validations/collection';

export async function POST(req: NextRequest) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ error: 'Storage is not configured on the server.' }, { status: 503 });
  }
  const ip = clientIpFromRequest(req);
  const rl = checkRateLimit(`create-pg:${ip}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment and try again.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = pgDetailsSchema.safeParse(body);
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
    const created = await createPgManifest(parsed.data);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not save PG details.' },
      { status: 500 },
    );
  }
}
