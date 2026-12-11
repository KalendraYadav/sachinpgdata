'use client';
import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpDown, BedDouble, Film, Image as ImageIcon } from 'lucide-react';
import { Button, LinkButton } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { formatRent } from '@/lib/validations/collection';
import type { PgRoom } from '@/types/collection';

export function AdminRoomDirectory({ pgId, rooms }: { pgId: string; rooms: PgRoom[] }) {
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');

  const sorted = useMemo(() => {
    const copy = [...rooms];
    copy.sort((a, b) => {
      const cmp = a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true, sensitivity: 'base' });
      return dir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [rooms, dir]);

  return (
    <section className="space-y-4" aria-labelledby="room-directory-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="room-directory-heading" className="text-lg font-bold text-neutral-900">
            Room Directory ({rooms.length})
          </h2>
          <p className="text-sm text-neutral-600">
            Select a room to inspect its facilities, high-resolution photographs, video, and downloads.
          </p>
        </div>
        {rooms.length > 1 && (
          <Button
            type="button"
            variant="secondary"
            className="min-h-10 text-sm"
            onClick={() => setDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          >
            <ArrowUpDown className="size-4" aria-hidden />
            Room Number ({dir === 'asc' ? 'A → Z / Low → High' : 'Z → A / High → Low'})
          </Button>
        )}
      </div>

      {rooms.length === 0 ? (
        <Card>
          <p className="text-neutral-600">No rooms have been added to this building yet.</p>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {sorted.map((room) => (
            <Card key={room.id} className="flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
                      ROOM {room.roomNumber}
                    </p>
                    <h3 className="flex items-center gap-1.5 text-lg font-bold text-neutral-900">
                      <BedDouble className="size-4 text-brand-700" aria-hidden />
                      Room {room.roomNumber}
                    </h3>
                  </div>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-800">
                    {room.occupancy}
                  </span>
                </div>

                <p className="text-base font-semibold text-brand-700">{formatRent(room.monthlyRent)}</p>

                <dl className="grid grid-cols-2 gap-2 text-xs text-neutral-700">
                  <div>
                    <dt className="text-neutral-500">Washroom &amp; AC</dt>
                    <dd className="font-semibold text-neutral-900">
                      Washroom: {room.facilities.attachedWashroom} · {room.facilities.ac ?? 'Not provided'}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-neutral-500">Media</dt>
                    <dd className="flex flex-wrap items-center gap-2 font-semibold text-neutral-900">
                      <span className="inline-flex items-center gap-1">
                        <ImageIcon className="size-3.5 text-brand-700" aria-hidden />
                        {room.photos.length} photo{room.photos.length === 1 ? '' : 's'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Film className="size-3.5 text-brand-700" aria-hidden />
                        {room.video ? 'Video: Yes' : 'No video'}
                      </span>
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="border-t border-neutral-100 pt-3">
                <LinkButton href={`/admin/pg/${pgId}/rooms/${room.id}`} className="min-h-10 w-full text-sm">
                  View Room Details
                  <ArrowRight className="size-4" aria-hidden />
                </LinkButton>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
