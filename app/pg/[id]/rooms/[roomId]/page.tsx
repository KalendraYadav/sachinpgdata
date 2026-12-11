'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Alert, Card } from '@/components/ui/misc';
import { PublicHeader } from '@/components/collection/PublicHeader';
import { RoomForm } from '@/components/collection/RoomForm';
import { getTokenForPg } from '@/lib/client/pg-refs';
import type { PgRoomWithUrls, PublicPgWithUrls } from '@/types/collection';

export default function EditRoomPage({ params }: { params: Promise<{ id: string; roomId: string }> }) {
  const { id, roomId } = use(params);
  const [token, setToken] = useState('');
  const [room, setRoom] = useState<PgRoomWithUrls | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      await Promise.resolve();
      const t = getTokenForPg(id);
      if (!active) return;
      setToken(t);
      if (!t) {
        setError('Missing resume token for this PG.');
        setLoading(false);
        return;
      }
      try {
        const r = await fetch(`/api/submissions/${id}`, {
          headers: { 'x-edit-token': t },
          cache: 'no-store',
        });
        const d = (await r.json()) as { submission?: PublicPgWithUrls; error?: string };
        if (!r.ok || !d.submission) throw new Error(d.error ?? 'Could not load room.');
        const found = d.submission.rooms.find((x) => x.id === roomId);
        if (!found) throw new Error('Room not found.');
        if (active) setRoom(found);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Could not load room.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id, roomId]);

  const backHref = token ? `/pg/${id}?token=${encodeURIComponent(token)}` : `/pg/${id}`;

  return (
    <div className="min-h-dvh">
      <PublicHeader />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <div>
          <Link href={backHref} className="inline-flex items-center gap-1 text-sm font-medium text-neutral-600 hover:text-neutral-900">
            <ArrowLeft className="size-4" aria-hidden />
            Back to PG
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-neutral-900">
            {room ? `Edit Room ${room.roomNumber}` : 'Edit Room'}
          </h1>
        </div>

        {loading && (
          <Card className="flex items-center justify-center gap-2 p-8 text-neutral-600">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            Loading room…
          </Card>
        )}

        {!loading && error && <Alert tone="error">{error}</Alert>}

        {!loading && room && token && (
          <RoomForm pgId={id} editToken={token} initialRoom={room} backHref={backHref} />
        )}
      </main>
    </div>
  );
}
