import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import {
  CopyButton,
  FileDownloadLink,
  ZipDownloadButton,
} from '@/components/admin/AdminExtractionPanel';
import { AdminHeader } from '@/components/admin/AdminHeader';
import { RoomPhotoGallery } from '@/components/admin/RoomPhotoGallery';
import { Card, PageHeader } from '@/components/ui/misc';
import { requireAdminPage } from '@/lib/admin-auth';
import { ROOM_FACILITY_LABELS } from '@/lib/constants';
import { formatRoomCopyText } from '@/lib/services/collection-export';
import {
  readPgManifest,
  signSubmissionMedia,
  stripSecretFields,
} from '@/lib/services/collection-storage';
import { formatBytes } from '@/lib/utils';
import { formatRent, uuidSchema } from '@/lib/validations/collection';

export const metadata: Metadata = { title: 'Room Details · Admin' };
export const dynamic = 'force-dynamic';

export default async function AdminRoomDetailPage({
  params,
}: {
  params: Promise<{ id: string; roomId: string }>;
}) {
  await requireAdminPage();
  const { id, roomId } = await params;
  if (!uuidSchema.safeParse(id).success || !uuidSchema.safeParse(roomId).success) notFound();

  const manifest = await readPgManifest(id).catch(() => null);
  if (!manifest) notFound();

  const publicPg = stripSecretFields(manifest);
  const signedPg = await signSubmissionMedia(publicPg);
  const rawRoom = publicPg.rooms.find((r) => r.id === roomId);
  const room = signedPg.rooms.find((r) => r.id === roomId);
  if (!rawRoom || !room) notFound();

  const roomCopyText = formatRoomCopyText(rawRoom, {
    pgName: publicPg.pgName,
    buildingName: publicPg.buildingName,
  });

  return (
    <div className="min-h-dvh">
      <AdminHeader
        breadcrumbs={[
          { label: 'Admin Dashboard', href: '/admin' },
          { label: publicPg.pgName, href: `/admin/pg/${publicPg.id}` },
          { label: `Room ${room.roomNumber}` },
        ]}
      />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div>
          <Link
            href={`/admin/pg/${publicPg.id}`}
            className="inline-flex items-center gap-1 text-sm font-medium text-neutral-600 hover:text-neutral-900"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Back to {publicPg.pgName} (Room Directory)
          </Link>
        </div>

        <PageHeader
          title={`Room ${room.roomNumber}`}
          subtitle={`${publicPg.pgName} · ${publicPg.buildingName}`}
        />

        {/* Room-level Extraction Actions */}
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-neutral-900">Room Extraction Actions</h2>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={roomCopyText} label="Copy Room Info" />
            <FileDownloadLink href={`/api/admin/export/${publicPg.id}?roomId=${room.id}&format=json`}>
              Download Room JSON
            </FileDownloadLink>
            {room.photos.length > 0 && (
              <ZipDownloadButton
                target={publicPg.id}
                roomId={room.id}
                photosOnly
                label="Download All Room Photographs (ZIP)"
              />
            )}
            {room.video && (
              <FileDownloadLink
                href={`/api/admin/media?path=${encodeURIComponent(room.video.storagePath)}&filename=${encodeURIComponent(room.video.originalFilename)}`}
              >
                Download Original Video
              </FileDownloadLink>
            )}
          </div>
        </Card>

        {/* A. Basic Information & C. Rent */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="space-y-3">
            <h2 className="text-lg font-bold text-neutral-900">A. Basic Information</h2>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Building Name</dt>
                <dd className="font-medium text-neutral-900">
                  {publicPg.pgName} — {publicPg.buildingName || 'Not provided'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Room Number</dt>
                <dd className="font-semibold text-neutral-900">Room {room.roomNumber}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Occupancy</dt>
                <dd className="font-medium text-neutral-900">{room.occupancy}</dd>
              </div>
            </dl>
          </Card>

          <Card className="space-y-3">
            <h2 className="text-lg font-bold text-neutral-900">C. Monthly Rent</h2>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Rent Amount / Range</dt>
                <dd className="text-lg font-bold text-brand-700">{formatRent(room.monthlyRent)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Currency</dt>
                <dd className="font-medium text-neutral-900">{room.monthlyRent.currency}</dd>
              </div>
            </dl>
          </Card>
        </div>

        {/* B. Room Facilities */}
        <Card className="space-y-3">
          <h2 className="text-lg font-bold text-neutral-900">B. Room Facilities</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            {ROOM_FACILITY_LABELS.map(({ key, label }) => {
              const val = room.facilities[key] ?? 'Not provided';
              const positive = val === 'Yes' || val === 'Available' || val === 'AC';
              return (
                <div key={key} className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                  <dt className="text-xs font-semibold text-neutral-600">{label}</dt>
                  <dd className="mt-1">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        positive ? 'bg-green-100 text-green-800' : 'bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      {val}
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </Card>

        {/* D. Photographs */}
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-neutral-900">
              D. Room {room.roomNumber} Photographs ({room.photos.length})
            </h2>
            {room.photos.length > 0 && (
              <ZipDownloadButton
                target={publicPg.id}
                roomId={room.id}
                photosOnly
                label={`Download Room ${room.roomNumber} Photographs (ZIP)`}
              />
            )}
          </div>
          <RoomPhotoGallery roomNumber={room.roomNumber} photos={room.photos} />
        </Card>

        {/* E. Video */}
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-neutral-900">E. Room {room.roomNumber} Video</h2>
            {room.video && (
              <FileDownloadLink
                href={`/api/admin/media?path=${encodeURIComponent(room.video.storagePath)}&filename=${encodeURIComponent(room.video.originalFilename)}`}
              >
                Download Original Room {room.roomNumber} Video
              </FileDownloadLink>
            )}
          </div>

          {!room.video ? (
            <p className="text-sm text-neutral-500">No video uploaded</p>
          ) : (
            <div className="space-y-2">
              {room.video.url && (
                <video
                  src={room.video.url}
                  controls
                  preload="metadata"
                  className="max-h-96 w-full rounded-lg bg-black"
                />
              )}
              <p className="text-xs text-neutral-600">
                Room {room.roomNumber} · {room.video.originalFilename} · {formatBytes(room.video.fileSize)}
                {room.video.durationSec ? ` · ${Math.round(room.video.durationSec)}s` : ''}
              </p>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
