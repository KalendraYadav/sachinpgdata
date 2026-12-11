'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import JSZip from 'jszip';
import { Check, Copy, Download, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast('success', `${label} copied.`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('error', 'Could not copy to clipboard.');
    }
  }

  return (
    <Button type="button" variant="secondary" onClick={() => void copy()}>
      {copied ? <Check className="size-4 text-green-700" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {label}
    </Button>
  );
}

export function ZipDownloadButton({
  target,
  roomId,
  scope,
  photosOnly = false,
  label,
}: {
  target: string;
  roomId?: string;
  scope?: 'building';
  photosOnly?: boolean;
  label: string;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function downloadZip() {
    setBusy(true);
    setStatus('Preparing files…');
    try {
      const qs = new URLSearchParams();
      if (roomId) qs.set('roomId', roomId);
      if (scope) qs.set('scope', scope);
      if (photosOnly) qs.set('photosOnly', '1');
      const query = qs.toString() ? `?${qs.toString()}` : '';
      const res = await fetch(`/api/admin/zip-manifest/${encodeURIComponent(target)}${query}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(res.status === 401 ? 'Session expired — sign in again.' : err.error ?? 'Could not prepare ZIP.');
      }

      const manifest = (await res.json()) as {
        zipFilename: string;
        textFiles: { path: string; content: string }[];
        media: { path: string; url: string; size: number }[];
        missing: string[];
      };

      const zip = new JSZip();
      manifest.textFiles.forEach((t) => zip.file(t.path, t.content));

      let done = 0;
      const failed: string[] = [];
      const queue = [...manifest.media];
      await Promise.all(
        Array.from({ length: 3 }, async () => {
          for (let item = queue.shift(); item; item = queue.shift()) {
            try {
              const r = await fetch(item.url);
              if (!r.ok) throw new Error(String(r.status));
              zip.file(item.path, await r.blob(), { binary: true });
            } catch {
              failed.push(item.path);
            }
            done++;
            setStatus(`Downloading media ${done}/${manifest.media.length}…`);
          }
        }),
      );

      if (failed.length || manifest.missing.length) {
        zip.file(
          'DOWNLOAD-PROBLEMS.txt',
          `Some media files could not be fetched:\n${[...failed, ...manifest.missing].join('\n')}\n`,
        );
      }

      setStatus('Building ZIP…');
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = manifest.zipFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);

      toast(
        failed.length || manifest.missing.length ? 'error' : 'success',
        failed.length || manifest.missing.length
          ? 'ZIP saved, but some files were missing — check DOWNLOAD-PROBLEMS.txt.'
          : 'ZIP downloaded.',
      );
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'ZIP download failed.');
    } finally {
      setBusy(false);
      setStatus('');
    }
  }

  return (
    <Button type="button" variant="secondary" loading={busy} onClick={() => void downloadZip()}>
      <Download className="size-4" aria-hidden />
      {busy ? status : label}
    </Button>
  );
}

export function AdminLogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
      router.push('/admin/login');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="ghost" loading={busy} onClick={() => void logout()}>
      <LogOut className="size-4" aria-hidden />
      Log out
    </Button>
  );
}

export function FileDownloadLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-50"
    >
      <Download className="size-4" aria-hidden />
      {children}
    </a>
  );
}
