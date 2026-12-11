import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';

export const ADMIN_COOKIE_NAME = 'mj_admin_session';
const SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours

function getAuthSecrets(): { password: string; secret: string } | null {
  const password = (process.env.ADMIN_ACCESS_PASSWORD ?? '').trim();
  const secret = (process.env.APP_SESSION_SECRET ?? '').trim();
  if (!password || secret.length < 32) return null;
  return { password, secret };
}

export function isAdminAuthConfigured(): boolean {
  return getAuthSecrets() !== null;
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

export function verifyAdminPassword(candidate: string): { ok: true } | { ok: false; reason: 'unconfigured' | 'invalid' } {
  const cfg = getAuthSecrets();
  if (!cfg) return { ok: false, reason: 'unconfigured' };
  const a = sha256Buffer(candidate);
  const b = sha256Buffer(cfg.password);
  return crypto.timingSafeEqual(a, b) ? { ok: true } : { ok: false, reason: 'invalid' };
}

export function createAdminSessionToken(nowSec = Math.floor(Date.now() / 1000)): string {
  const cfg = getAuthSecrets();
  if (!cfg) throw new Error('Admin authentication secrets are not configured.');
  const payload = Buffer.from(JSON.stringify({ sub: 'admin', iat: nowSec, exp: nowSec + SESSION_TTL_SEC })).toString('base64url');
  const sig = crypto.createHmac('sha256', cfg.secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined | null, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!token) return false;
  const cfg = getAuthSecrets();
  if (!cfg) return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return false;

  const expected = crypto.createHmac('sha256', cfg.secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string; exp?: number };
    return parsed.sub === 'admin' && typeof parsed.exp === 'number' && parsed.exp > nowSec;
  } catch {
    return false;
  }
}

export function adminCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SEC,
  };
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token);
}

export async function requireAdminPage(): Promise<void> {
  if (!(await isAdminAuthenticated())) {
    redirect('/admin/login');
  }
}

export async function requireAdminApi(): Promise<NextResponse | null> {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }
  return null;
}
