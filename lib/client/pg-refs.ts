'use client';

export interface StoredPgRef {
  pgId: string;
  editToken: string;
}

const STORAGE_KEY = 'maa_jagdamba_pg_refs_v1';

export function loadPgRefs(): StoredPgRef[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredPgRef =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as StoredPgRef).pgId === 'string' &&
        typeof (item as StoredPgRef).editToken === 'string',
    );
  } catch {
    return [];
  }
}

export function upsertPgRef(pgId: string, editToken: string) {
  if (typeof window === 'undefined' || !pgId || !editToken) return;
  const current = loadPgRefs().filter((r) => r.pgId !== pgId);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify([{ pgId, editToken }, ...current].slice(0, 30)));
}

export function getTokenForPg(pgId: string): string {
  if (typeof window === 'undefined') return '';
  const fromQuery = new URLSearchParams(window.location.search).get('token')?.trim();
  if (fromQuery) {
    upsertPgRef(pgId, fromQuery);
    return fromQuery;
  }
  return loadPgRefs().find((r) => r.pgId === pgId)?.editToken ?? '';
}

export function removePgRef(pgId: string) {
  if (typeof window === 'undefined') return;
  const next = loadPgRefs().filter((r) => r.pgId !== pgId);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}
