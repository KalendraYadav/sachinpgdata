'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Alert } from '@/components/ui/misc';
import { PublicHeader } from '@/components/collection/PublicHeader';
import { RoomForm } from '@/components/collection/RoomForm';
import { getTokenForPg } from '@/lib/client/pg-refs';

export default function NewRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setToken(getTokenForPg(id));
    });
    return () => {
      active = false;
    };
  }, [id]);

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
          <h1 className="mt-2 text-2xl font-bold text-neutral-900">Add New Room</h1>
        </div>

        {token === '' && (
          <Alert tone="error" title="Missing resume token">
            Open this PG using its saved resume link before adding rooms.
          </Alert>
        )}

        {token && <RoomForm pgId={id} editToken={token} backHref={backHref} />}
      </main>
    </div>
  );
}
