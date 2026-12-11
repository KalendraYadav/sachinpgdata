import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, MapPin } from 'lucide-react';
import {
  CopyButton,
  FileDownloadLink,
  ZipDownloadButton,
} from '@/components/admin/AdminExtractionPanel';
import { DeleteBuildingButton } from '@/components/admin/DeleteBuildingButton';
import { AdminHeader } from '@/components/admin/AdminHeader';
import { AdminRoomDirectory } from '@/components/admin/AdminRoomDirectory';
import { PhotoGallery } from '@/components/admin/RoomPhotoGallery';
import { Card, PageHeader } from '@/components/ui/misc';
import { requireAdminPage } from '@/lib/admin-auth';
import {
  formatAllRoomsCopyText,
  formatBuildingPhotosCopyText,
  formatFullSummaryText,
  formatPgCopyText,
} from '@/lib/services/collection-export';
import { readPgManifest, signSubmissionMedia, stripSecretFields } from '@/lib/services/collection-storage';
import { formatDate } from '@/lib/utils';
import { uuidSchema } from '@/lib/validations/collection';

export const metadata: Metadata = { title: 'Building Details · Admin' };
export const dynamic = 'force-dynamic';

export default async function AdminPgDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();

  const manifest = await readPgManifest(id).catch(() => null);
  if (!manifest) notFound();

  const pg = await signSubmissionMedia(stripSecretFields(manifest));

  const mapsLink =
    pg.location.googleMapsUrl ||
    (pg.location.latitude !== null && pg.location.longitude !== null
      ? `https://www.google.com/maps/search/?api=1&query=${pg.location.latitude},${pg.location.longitude}`
      : '');

  const buildingCopyText = formatPgCopyText(pg);
  const buildingPhotosCopyText = formatBuildingPhotosCopyText(pg);
  const allRoomsCopyText = formatAllRoomsCopyText(pg);
  const fullSummaryText = formatFullSummaryText(pg);
  const displayAddress = pg.address || pg.location.formattedAddress || 'Not provided';

  return (
    <div className="min-h-dvh">
      <AdminHeader
        breadcrumbs={[
          { label: 'Admin Dashboard', href: '/admin' },
          { label: pg.pgName },
        ]}
      />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div>
          <Link href="/admin" className="inline-flex items-center gap-1 text-sm font-medium text-neutral-600 hover:text-neutral-900">
            <ArrowLeft className="size-4" aria-hidden />
            Back to Admin Dashboard
          </Link>
        </div>

        <PageHeader
          title={pg.pgName}
          subtitle={
            <span className="flex flex-wrap items-center gap-2">
              <span>{pg.buildingName || 'Not provided'}</span>
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
                {pg.pgCategory ?? 'Not provided'}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  pg.status === 'submitted' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {pg.status === 'submitted' ? 'Submitted' : 'Draft'}
              </span>
            </span>
          }
          actions={
            <DeleteBuildingButton
              pgId={pg.id}
              pgName={pg.pgName}
              buildingName={pg.buildingName}
            />
          }
        />

        {/* SECTION 1 — BUILDING OVERVIEW */}
        <Card className="space-y-4">
          <div className="border-b border-neutral-100 pb-3">
            <h2 className="text-lg font-bold text-neutral-900">Building Overview</h2>
          </div>

          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">1. PG Name</dt>
              <dd className="mt-0.5 font-medium text-neutral-900">{pg.pgName || 'Not provided'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">2. Building / Location Name</dt>
              <dd className="mt-0.5 font-medium text-neutral-900">{pg.buildingName || 'Not provided'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">3. PG Category</dt>
              <dd className="mt-0.5 font-medium text-neutral-900">{pg.pgCategory ?? 'Not provided'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">4. Complete Address</dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-neutral-900">{displayAddress}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">5. Google Maps Location</dt>
              <dd className="mt-0.5">
                {mapsLink ? (
                  <a
                    href={mapsLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-brand-700 underline"
                  >
                    <MapPin className="size-4" aria-hidden />
                    Open in Google Maps
                  </a>
                ) : (
                  <span className="text-neutral-500">Not provided</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">6 &amp; 7. Latitude / Longitude</dt>
              <dd className="mt-0.5 font-mono text-neutral-900">
                {pg.location.latitude !== null && pg.location.longitude !== null
                  ? `${pg.location.latitude}, ${pg.location.longitude}`
                  : 'Not provided'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">8. Location Selection Method</dt>
              <dd className="mt-0.5 text-neutral-900">
                {pg.location.method === 'gps'
                  ? 'GPS (Current Device Location)'
                  : pg.location.method === 'manual'
                    ? 'Manual'
                    : 'Not provided'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">9. GPS Accuracy</dt>
              <dd className="mt-0.5 text-neutral-900">
                {pg.location.accuracyMeters !== null && pg.location.accuracyMeters !== undefined
                  ? `±${Math.round(pg.location.accuracyMeters)} m`
                  : 'Not provided'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">10. Common Facilities (Whole Building)</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {pg.commonFacilities.length > 0 ? (
                  pg.commonFacilities.map((f) => (
                    <span
                      key={f}
                      className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-800"
                    >
                      {f}
                    </span>
                  ))
                ) : (
                  <span className="text-neutral-500">Not provided</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">11. Date Created</dt>
              <dd className="mt-0.5 text-neutral-900">{formatDate(pg.createdAt, true)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">12. Last Updated</dt>
              <dd className="mt-0.5 text-neutral-900">{formatDate(pg.updatedAt, true)}</dd>
            </div>
          </dl>

          <div className="space-y-3 border-t border-neutral-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Building Extraction Actions</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={buildingCopyText} label="Copy Building Info" />
              <CopyButton text={displayAddress} label="Copy Address" />
              <CopyButton text={allRoomsCopyText} label="Copy All Room Details" />
              <CopyButton text={fullSummaryText} label="Copy Complete Summary" />
              {mapsLink && (
                <a
                  href={mapsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-50"
                >
                  <MapPin className="size-4 text-brand-700" aria-hidden />
                  Open Location in Google Maps
                </a>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <FileDownloadLink href={`/api/admin/export/${pg.id}?format=json`}>
                Download Building JSON
              </FileDownloadLink>
              <FileDownloadLink href={`/api/admin/export/${pg.id}?format=csv&table=pg`}>
                Export Building CSV
              </FileDownloadLink>
              <FileDownloadLink href={`/api/admin/export/${pg.id}?format=csv&table=rooms`}>
                Export Rooms CSV
              </FileDownloadLink>
              <ZipDownloadButton target={pg.id} label="Download All Building Media (ZIP)" />
            </div>
          </div>
        </Card>

        {/* SECTION 2 — MAIN BUILDING PHOTOGRAPHS */}
        <Card className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-100 pb-3">
            <div>
              <h2 className="text-lg font-bold text-neutral-900">Main Building Photographs</h2>
              <p className="text-sm text-neutral-600">
                Front-page building photos stored separately from room photographs.
              </p>
            </div>
            <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-700">
              {pg.buildingPhotos.length} / 4 photos
            </span>
          </div>

          <PhotoGallery
            labelPrefix="Main Building"
            emptyText="No main building photographs uploaded for this PG."
            photos={pg.buildingPhotos}
          />

          {pg.buildingPhotos.length > 0 && (
            <div className="flex flex-wrap gap-2 border-t border-neutral-100 pt-3">
              <CopyButton text={buildingPhotosCopyText} label="Copy Building Photo Details" />
              <ZipDownloadButton
                target={pg.id}
                scope="building"
                label="Download All Building Photos (ZIP)"
              />
            </div>
          )}
        </Card>

        {/* SECTION 3 — ROOM DIRECTORY */}
        <AdminRoomDirectory pgId={pg.id} rooms={pg.rooms} />
      </main>
    </div>
  );
}
