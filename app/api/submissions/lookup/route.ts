import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { isStorageConfigured } from '@/lib/env';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';
import { readPgManifest, toCardSummary, verifyEditToken } from '@/lib/services/collection-storage';
import { uuidSchema } from '@/lib/validations/collection';

const lookupSchema = z.object({
  refs: z
    .array(
      z.object({
        pgId: uuidSchema,
        editToken: z.string().trim().min(16).max(200),
      }),
    )
    .max(30),
});

export async function POST(req: NextRequest) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ error: 'Storage is not configured on the server.' }, { status: 503 });
  }
  const ip = clientIpFromRequest(req);
  const rl = checkRateLimit(`lookup:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = lookupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid PG references.' }, { status: 400 });
  }

  const results = await Promise.all(
    parsed.data.refs.map(async ({ pgId, editToken }) => {
      const manifest = await readPgManifest(pgId).catch(() => null);
      if (!manifest || !verifyEditToken(manifest, editToken)) return null;
      return toCardSummary(manifest);
    }),
  );

  return NextResponse.json({ items: results.filter((x) => x !== null) }, { headers: { 'Cache-Control': 'no-store' } });
}
