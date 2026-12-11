export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
export const GOOGLE_MAPS_API_KEY = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '').trim();
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? '').trim() || 'http://localhost:3000';

function isValidHttpUrl(value: string): boolean {
  if (!value || value.includes('your-project-ref')) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isStorageConfigured(): boolean {
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  return isValidHttpUrl(SUPABASE_URL) && serviceKey.length > 0 && !serviceKey.startsWith('your-');
}

export function isGoogleMapsConfigured(): boolean {
  return GOOGLE_MAPS_API_KEY.length > 0 && !GOOGLE_MAPS_API_KEY.startsWith('your-');
}
