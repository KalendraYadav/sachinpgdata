'use client';
import { useEffect } from 'react';

/** Warn the user before closing/refreshing the tab while there is unsaved work or an upload in progress. */
export function useBeforeUnload(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [active]);
}

export function useOnlineStatus(onChange: (online: boolean) => void) {
  useEffect(() => {
    const on = () => onChange(true); const off = () => onChange(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [onChange]);
}
