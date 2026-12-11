'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Alert } from '@/components/ui/misc';

export function AdminLoginForm({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('Enter the admin password.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Could not sign in.');
        return;
      }
      router.push('/admin');
      router.refresh();
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {!configured && (
        <Alert tone="warn" title="Admin credentials not configured">
          Set <code>ADMIN_ACCESS_PASSWORD</code> and <code>APP_SESSION_SECRET</code> (at least 32 characters) in <code>.env.local</code> on the server, then restart.
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Admin Password" htmlFor="admin-password" required>
        <Input
          id="admin-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={!configured}
        />
      </Field>
      <Button type="submit" loading={busy} disabled={!configured} className="w-full">
        <Lock className="size-4" aria-hidden />
        Open Admin Panel
      </Button>
    </form>
  );
}
