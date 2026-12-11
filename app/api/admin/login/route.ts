import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  ADMIN_COOKIE_NAME,
  adminCookieOptions,
  createAdminSessionToken,
  verifyAdminPassword,
} from '@/lib/admin-auth';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rate-limit';

const loginSchema = z.object({
  password: z.string().min(1, 'Enter the admin password'),
});

export async function POST(req: NextRequest) {
  const ip = clientIpFromRequest(req);
  const rl = checkRateLimit(`admin-login:${ip}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many login attempts. Please wait a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Enter password.' }, { status: 400 });
  }

  const verified = verifyAdminPassword(parsed.data.password);
  if (!verified.ok) {
    if (verified.reason === 'unconfigured') {
      return NextResponse.json(
        { error: 'Admin access is not configured on the server (set ADMIN_ACCESS_PASSWORD and APP_SESSION_SECRET).' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: 'Incorrect admin password.' }, { status: 401 });
  }

  const token = createAdminSessionToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE_NAME, token, adminCookieOptions());
  return res;
}
