'use client';
import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BedDouble, Check, Copy, Film, Image as ImageIcon, Loader2, Pencil, PlusCircle, Trash2 } from 'lucide-react';
import { Button, LinkButton } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Alert, Card } from '@/components/ui/misc';
import { toast } from '@/components/ui/toaster';
import { PublicHeader } from '@/components/collection/PublicHeader';
import { PgForm } from '@/components/collection/PgForm';
import { getTokenForPg } from '@/lib/client/pg-refs';
import { formatRent } from '@/lib/validations/collection';
import type { PgRoomWithUrls, PublicPgWithUrls } from '@/types/collection';

export default function PgDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [token, setToken] = useState('');
  const [pg, setPg] = useState<PublicPgWithUrls | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [roomToDelete, setRoomToDelete] = useState<PgRoomWithUrls | null>(null);

  const loadPg = useCallback(async (pgId: string, tok: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/submissions/${pgId}`, {
        headers: { 'x-edit-token': tok },
        cache: 'no-store',
      });
      const data = (await res.json()) as { submission?: PublicPgWithUrls; error?: string };
      if (!res.ok || !data.submission) {
        setError(data.error ?? 'Could not load this PG submission.');
        setPg(null);
        return;
      }
      setPg(data.submission);
    } catch {
      setError('Could not reach the server. Check your internet connection.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      const t = getTokenForPg(id);
      if (!active) return;
      setToken(t);
      if (!t) {
        setError('Missing resume link for this PG. Please open the full link saved when the PG was created.');
        setLoading(false);
        return;
      }
      await loadPg(id, t);
    }
    void init();
    return () => {
      active = false;
    };
  }, [id, loadPg]);

  async function copyResumeLink() {
    if (!pg || !token) return;
    const url = `${window.location.origin}/pg/${pg.id}?token=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      toast('success', 'Resume link copied. You can bookmark or open it anytime to continue editing.');
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast('error', 'Could not copy resume link.');
    }
  }

  async function confirmDeleteRoom() {
    if (!pg || !roomToDelete) return;
    const res = await fetch(`/api/submissions/${pg.id}/rooms/${roomToDelete.id}`, {
      method: 'DELETE',
      headers: { 'x-edit-token': token },
    });
    const data = (await res.json()) as { submission?: PublicPgWithUrls; error?: string };
    if (res.ok && data.submission) {
      setPg(data.submission);
      toast('success', `Room ${roomToDelete.roomNumber} deleted.`);
    } else {
      toast('error', data.error ?? 'Could not delete room.');
    }
    setRoomToDelete(null);
  }

  return (
    <div className="min-h-dvh">
      <PublicHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-neutral-600 hover:text-neutral-900">
            <ArrowLeft className="size-4" aria-hidden />
            All saved PGs
          </Link>
          {pg && (
            <Button type="button" variant="secondary" onClick={() => void copyResumeLink()}>
              {copiedLink ? <Check className="size-4 text-green-700" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              Copy Resume Link
            </Button>
          )}
        </div>

        {loading && (
          <Card className="flex items-center justify-center gap-2 p-8 text-neutral-600">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            Loading PG details…
          </Card>
        )}

        {!loading && error && (
          <Alert tone="error" title="Unable to open PG">
            {error}
          </Alert>
        )}

        {!loading && pg && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold text-neutral-900">{pg.pgName}</h1>
                  {pg.pgCategory && (
                    <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
                      {pg.pgCategory}
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      pg.status === 'submitted'
                        ? 'bg-green-100 text-green-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {pg.status === 'submitted' ? 'Submitted' : 'Draft'}
                  </span>
                </div>
                <p className="text-neutral-600">{pg.buildingName}</p>
              </div>
              <LinkButton href={`/pg/${pg.id}/rooms/new?token=${encodeURIComponent(token)}`} className="min-h-12">
                <PlusCircle className="size-5" aria-hidden />
                Add New Room
              </LinkButton>
            </div>

            {/* Rooms section */}
            <section className="space-y-3" aria-labelledby="rooms-heading">
              <div className="flex items-center justify-between">
                <h2 id="rooms-heading" className="text-lg font-bold text-neutral-900">
                  Rooms ({pg.rooms.length})
                </h2>
              </div>

              {pg.rooms.length === 0 ? (
                <Card className="space-y-3 border-dashed text-center">
                  <p className="text-base font-semibold text-neutral-800">No rooms added yet</p>
                  <p className="text-sm text-neutral-600">
                    Add each room in this PG building with its occupancy, facilities, rent, photos, and optional video.
                  </p>
                  <div className="flex justify-center">
                    <LinkButton href={`/pg/${pg.id}/rooms/new?token=${encodeURIComponent(token)}`}>
                      <PlusCircle className="size-4" aria-hidden />
                      Add New Room
                    </LinkButton>
                  </div>
                </Card>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {pg.rooms.map((room) => (
                    <Card key={room.id} className="flex flex-col justify-between gap-3">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="flex items-center gap-1.5 text-lg font-bold text-neutral-900">
                              <BedDouble className="size-4 text-brand-700" aria-hidden />
                              Room {room.roomNumber}
                            </h3>
                            <p className="text-sm font-medium text-neutral-700">
                              {room.occupancy} · {formatRent(room.monthlyRent)}
                            </p>
                          </div>
                        </div>

                        <p className="text-xs text-neutral-600">
                          Washroom: {room.facilities.attachedWashroom} · {room.facilities.ac ?? 'No AC'} · Bed: {room.facilities.bed} · Almirah: {room.facilities.almirah} · Table/Chair: {room.facilities.tableAndChair} · Cooler: {room.facilities.cooler} · Fan: {room.facilities.fan}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-neutral-700">
                          <span className="inline-flex items-center gap-1">
                            <ImageIcon className="size-3.5 text-brand-700" aria-hidden />
                            {room.photos.length}/4 photos
                          </span>
                          {room.video && (
                            <span className="inline-flex items-center gap-1">
                              <Film className="size-3.5 text-brand-700" aria-hidden />
                              Video attached
                            </span>
                          )}
                        </div>

                        {room.photos.length > 0 && (
                          <div className="grid grid-cols-4 gap-1.5 pt-1">
                            {room.photos.map((photo) => (
                              <div key={photo.id} className="aspect-square overflow-hidden rounded bg-neutral-100">
                                {photo.url && (
                                  <img
                                    src={photo.url}
                                    alt={photo.originalFilename}
                                    className="size-full object-cover"
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 border-t border-neutral-100 pt-3">
                        <LinkButton
                          variant="secondary"
                          className="min-h-10 flex-1 text-sm"
                          href={`/pg/${pg.id}/rooms/${room.id}?token=${encodeURIComponent(token)}`}
                        >
                          <Pencil className="size-4" aria-hidden />
                          Edit Room
                        </LinkButton>
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-h-10 px-3 text-red-700"
                          aria-label={`Delete Room ${room.roomNumber}`}
                          onClick={() => setRoomToDelete(room)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </section>

            {/* Editable PG details & Common Facilities */}
            <section className="space-y-3 pt-2" aria-labelledby="pg-info-edit-heading">
              <h2 id="pg-info-edit-heading" className="text-lg font-bold text-neutral-900">
                PG Details, Building Photos &amp; Common Facilities
              </h2>
              <PgForm mode="edit" initialPg={pg} editToken={token} onSaved={setPg} />
            </section>
          </>
        )}

        <ConfirmDialog
          open={!!roomToDelete}
          title={`Delete Room ${roomToDelete?.roomNumber ?? ''}?`}
          description="This room and its uploaded photos/video will be permanently removed."
          confirmLabel="Delete Room"
          onConfirm={confirmDeleteRoom}
          onClose={() => setRoomToDelete(null)}
        />
      </main>
    </div>
  );
}
