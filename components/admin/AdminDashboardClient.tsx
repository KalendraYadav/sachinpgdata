'use client';
import { useMemo, useState } from 'react';
import { ArrowRight, Building2, Search } from 'lucide-react';
import { LinkButton } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import { Card, EmptyState } from '@/components/ui/misc';
import { PG_CATEGORY_OPTIONS } from '@/lib/constants';
import { formatDate } from '@/lib/utils';
import { computePgProgress } from '@/lib/validations/collection';
import type { PublicPgSubmission } from '@/types/collection';

export function AdminDashboardClient({ submissions }: { submissions: PublicPgSubmission[] }) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  // Assign stable building numbers in chronological creation order so Building 01 stays identifiable
  const buildingNumberById = useMemo(() => {
    const byCreated = [...submissions].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    return new Map(byCreated.map((pg, idx) => [pg.id, idx + 1]));
  }, [submissions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = submissions.filter((pg) => {
      if (categoryFilter !== 'all' && pg.pgCategory !== categoryFilter) return false;
      if (!q) return true;
      return (
        pg.pgName.toLowerCase().includes(q) ||
        pg.buildingName.toLowerCase().includes(q) ||
        pg.address.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const ta = new Date(a.updatedAt).getTime();
      const tb = new Date(b.updatedAt).getTime();
      return sortOrder === 'newest' ? tb - ta : ta - tb;
    });
  }, [submissions, query, categoryFilter, sortOrder]);

  if (submissions.length === 0) {
    return (
      <EmptyState title="No PG buildings submitted yet">
        <p>Share the public collection link with the PG owner to begin collecting building and room data.</p>
      </EmptyState>
    );
  }

  return (
    <section className="space-y-4" aria-labelledby="buildings-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="buildings-heading" className="text-lg font-bold text-neutral-900">
          Submitted PG Buildings ({filtered.length} of {submissions.length})
        </h2>
      </div>

      {/* Search, filter, and sort controls */}
      <div className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-3.5 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-neutral-400" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search PG name or building…"
            aria-label="Search by PG name or building name"
            className="pl-9"
          />
        </div>
        <Select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by PG category"
        >
          <option value="all">All Categories (Boys / Girls / Both)</option>
          {PG_CATEGORY_OPTIONS.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </Select>
        <Select
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
          aria-label="Sort buildings"
        >
          <option value="newest">Sort: Newest Updated First</option>
          <option value="oldest">Sort: Oldest Updated First</option>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <Card className="p-6 text-center text-neutral-600">
          No buildings match your current search or category filter.
        </Card>
      ) : (
        <div className="grid gap-4">
          {filtered.map((pg) => {
            const num = String(buildingNumberById.get(pg.id) ?? 0).padStart(2, '0');
            const buildingPhotos = pg.buildingPhotos?.length ?? 0;
            const roomPhotos = pg.rooms.reduce((s, r) => s + r.photos.length, 0);
            const videos = pg.rooms.reduce((s, r) => s + (r.video ? 1 : 0), 0);
            const progress = computePgProgress(pg);

            return (
              <Card key={pg.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
                      BUILDING {num} — {pg.pgName}
                    </p>
                    <h3 className="flex items-center gap-2 text-xl font-bold text-neutral-900">
                      <Building2 className="size-5 shrink-0 text-brand-700" aria-hidden />
                      <span className="truncate">{pg.pgName}</span>
                    </h3>
                    <p className="text-sm font-medium text-neutral-700">{pg.buildingName || 'Not provided'}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800">
                      {pg.pgCategory ?? 'Not provided'}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        pg.status === 'submitted'
                          ? 'bg-green-100 text-green-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {pg.status === 'submitted' ? `Submitted (${progress}%)` : `Draft (${progress}%)`}
                    </span>
                  </div>
                </div>

                <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Address</dt>
                    <dd className="mt-0.5 text-neutral-900">
                      {pg.address || pg.location.formattedAddress || 'Not provided'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Rooms &amp; Media</dt>
                    <dd className="mt-0.5 font-semibold text-neutral-900">
                      {buildingPhotos} building photo{buildingPhotos === 1 ? '' : 's'} · {pg.rooms.length} room{pg.rooms.length === 1 ? '' : 's'} · {roomPhotos} room photo{roomPhotos === 1 ? '' : 's'} · {videos} video{videos === 1 ? '' : 's'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Dates</dt>
                    <dd className="mt-0.5 text-xs text-neutral-700">
                      <span className="block">
                        Submitted: {pg.submittedAt ? formatDate(pg.submittedAt, true) : 'Not submitted'}
                      </span>
                      <span className="block">Updated: {formatDate(pg.updatedAt, true)}</span>
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-neutral-500">Common facilities:</span>
                    {pg.commonFacilities.length > 0 ? (
                      pg.commonFacilities.map((f) => (
                        <span
                          key={f}
                          className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-xs text-neutral-800"
                        >
                          {f}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-neutral-500">Not provided</span>
                    )}
                  </div>

                  <LinkButton href={`/admin/pg/${pg.id}`} className="min-h-10 shrink-0 text-sm">
                    View Building
                    <ArrowRight className="size-4" aria-hidden />
                  </LinkButton>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
