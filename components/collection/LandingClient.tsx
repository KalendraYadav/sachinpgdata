'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, ChevronRight, PlusCircle } from 'lucide-react';
import { LinkButton } from '@/components/ui/button';
import { Card, ProgressBar } from '@/components/ui/misc';
import { loadPgRefs } from '@/lib/client/pg-refs';
import { formatDate } from '@/lib/utils';
import type { PgCardSummary } from '@/types/collection';

export function LandingClient() {
  const [items, setItems] = useState<PgCardSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      const refs = loadPgRefs();
      if (refs.length === 0) {
        await Promise.resolve();
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await fetch('/api/submissions/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refs }),
          cache: 'no-store',
        });
        const data = (res.ok ? await res.json() : { items: [] }) as { items?: PgCardSummary[] };
        if (active) setItems(data.items ?? []);
      } catch {
        if (active) setItems([]);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <Card className="space-y-4 border-brand-200 bg-white p-5 sm:p-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">
            Maa Jagdamba PG Information Portal
          </h1>
          <p className="text-base text-neutral-700">
            Welcome to Maa Jagdamba PG Information Portal.
          </p>
          <p className="text-base text-neutral-700">
            Please submit the details of each PG building and its rooms, including available facilities, rent information and original photographs. This information will help us prepare the official PG website.
          </p>
        </div>

        <ol className="grid gap-2 rounded-lg bg-neutral-50 p-3.5 text-sm text-neutral-700 sm:grid-cols-3">
          <li>
            <span className="font-semibold text-neutral-900">1. Add each PG separately:</span> Enter PG name, building/location, address, and common facilities.
          </li>
          <li>
            <span className="font-semibold text-neutral-900">2. Add every room:</span> Enter room number, occupancy, room facilities, rent, photos (max 4), and optional video.
          </li>
          <li>
            <span className="font-semibold text-neutral-900">3. Save anytime:</span> Your drafts save automatically, so you can continue later using your resume link.
          </li>
        </ol>

        <div>
          <LinkButton href="/pg/new" className="min-h-12 w-full px-6 text-base sm:w-auto">
            <PlusCircle className="size-5" aria-hidden />
            Add New PG
          </LinkButton>
        </div>
      </Card>

      {!loading && items.length > 0 && (
        <section className="space-y-3" aria-labelledby="saved-pgs-heading">
          <h2 id="saved-pgs-heading" className="text-lg font-bold text-neutral-900">
            Your Saved PGs ({items.length})
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {items.map((pg) => (
              <Link key={pg.id} href={`/pg/${pg.id}`} className="block">
                <Card className="h-full space-y-3 transition-colors hover:border-brand-600">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-lg font-bold text-neutral-900">
                        <Building2 className="size-4 shrink-0 text-brand-700" aria-hidden />
                        <span className="truncate">{pg.pgName}</span>
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-neutral-700">{pg.buildingName}</p>
                        {pg.pgCategory && (
                          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800">
                            {pg.pgCategory}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-sm text-neutral-500">{pg.address}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        pg.status === 'submitted'
                          ? 'bg-green-100 text-green-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {pg.status === 'submitted' ? 'Submitted' : 'Draft'}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-neutral-600">
                      <span>
                        {pg.buildingPhotoCount > 0 ? `${pg.buildingPhotoCount} building photo${pg.buildingPhotoCount === 1 ? '' : 's'} · ` : ''}
                        {pg.roomCount} room{pg.roomCount === 1 ? '' : 's'} · {pg.photoCount} room photo{pg.photoCount === 1 ? '' : 's'}
                        {pg.videoCount > 0 ? ` · ${pg.videoCount} video${pg.videoCount === 1 ? '' : 's'}` : ''}
                      </span>
                      <span className="font-semibold">{pg.progressPercent}%</span>
                    </div>
                    <ProgressBar percent={pg.progressPercent} label={`Progress for ${pg.pgName}`} />
                  </div>

                  <div className="flex items-center justify-between text-xs text-neutral-500">
                    <span>Updated {formatDate(pg.updatedAt, true)}</span>
                    <span className="inline-flex items-center gap-0.5 font-semibold text-brand-700">
                      Open <ChevronRight className="size-4" aria-hidden />
                    </span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
