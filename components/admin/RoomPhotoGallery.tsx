'use client';
import { useState } from 'react';
import { Download, Expand, X } from 'lucide-react';
import { formatBytes } from '@/lib/utils';
import type { RoomMediaWithUrl } from '@/types/collection';

export function PhotoGallery({
  labelPrefix,
  emptyText,
  photos,
}: {
  labelPrefix: string;
  emptyText: string;
  photos: RoomMediaWithUrl[];
}) {
  const [activePhoto, setActivePhoto] = useState<RoomMediaWithUrl | null>(null);

  if (photos.length === 0) {
    return <p className="text-sm text-neutral-500">{emptyText}</p>;
  }

  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2">
        {photos.map((photo, idx) => (
          <li key={photo.id} className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
            <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100">
              {photo.url ? (
                <button
                  type="button"
                  onClick={() => setActivePhoto(photo)}
                  className="group relative block size-full text-left"
                  aria-label={`View ${labelPrefix} Photo ${idx + 1} full screen`}
                >
                  <img
                    src={photo.url}
                    alt={`${labelPrefix} photo ${idx + 1}: ${photo.originalFilename}`}
                    className="size-full object-cover transition-transform group-hover:scale-[1.01]"
                  />
                  <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-1 text-xs font-medium text-white">
                    <Expand className="size-3.5" aria-hidden />
                    Enlarge
                  </span>
                </button>
              ) : (
                <div className="grid size-full place-items-center text-sm text-neutral-500">Preview unavailable</div>
              )}
              <span className="absolute left-2 top-2 rounded bg-black/70 px-2 py-0.5 text-xs font-semibold text-white">
                {labelPrefix} · Photo #{idx + 1}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-700">
              <span className="truncate font-medium">
                {photo.originalFilename} · {formatBytes(photo.fileSize)}
              </span>
              <div className="flex items-center gap-2">
                {photo.url && (
                  <a
                    href={photo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-brand-700 underline"
                  >
                    Open Original
                  </a>
                )}
                <a
                  href={`/api/admin/media?path=${encodeURIComponent(photo.storagePath)}&filename=${encodeURIComponent(photo.originalFilename)}`}
                  className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 font-medium text-neutral-900 hover:bg-neutral-50"
                >
                  <Download className="size-3.5" aria-hidden />
                  Download
                </a>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {activePhoto?.url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${labelPrefix} full-size photograph`}
          onClick={() => setActivePhoto(null)}
        >
          <div className="relative max-h-[90dvh] max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setActivePhoto(null)}
              aria-label="Close full-screen preview"
              className="absolute -right-2 -top-2 grid size-10 place-items-center rounded-full bg-white text-neutral-900 shadow-lg"
            >
              <X className="size-5" />
            </button>
            <img
              src={activePhoto.url}
              alt={`${labelPrefix}: ${activePhoto.originalFilename}`}
              className="max-h-[85dvh] max-w-full rounded-lg object-contain"
            />
            <div className="mt-2 flex items-center justify-between text-sm text-white">
              <span>
                {labelPrefix} · {activePhoto.originalFilename} ({formatBytes(activePhoto.fileSize)})
              </span>
              <a
                href={`/api/admin/media?path=${encodeURIComponent(activePhoto.storagePath)}&filename=${encodeURIComponent(activePhoto.originalFilename)}`}
                className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 font-medium text-neutral-900"
              >
                <Download className="size-4" aria-hidden />
                Download Original
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function RoomPhotoGallery({
  roomNumber,
  photos,
}: {
  roomNumber: string;
  photos: RoomMediaWithUrl[];
}) {
  return (
    <PhotoGallery
      labelPrefix={`Room ${roomNumber}`}
      emptyText={`No photographs uploaded for Room ${roomNumber}.`}
      photos={photos}
    />
  );
}
