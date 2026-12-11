'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera, Film, ImagePlus, RotateCw, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/misc';
import { toast } from '@/components/ui/toaster';
import {
  MAX_IMAGE_MB,
  MAX_ROOM_PHOTOS,
  MAX_VIDEO_DURATION_SEC,
  MAX_VIDEO_MB,
} from '@/lib/constants';
import { formatBytes } from '@/lib/utils';
import { validateImageFile, validateVideoFile } from '@/lib/validations/collection';
import type { RoomMediaWithUrl } from '@/types/collection';

interface UploadTask {
  localId: string;
  kind: 'photo' | 'video';
  file: File;
  previewUrl: string;
  progress: number;
  status: 'uploading' | 'error';
  error?: string;
  durationSec?: number | null;
  replaceIndex?: number;
}

function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    const cleanup = () => URL.revokeObjectURL(url);
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : null;
      cleanup();
      resolve(dur);
    };
    video.onerror = () => {
      cleanup();
      resolve(null);
    };
    video.src = url;
  });
}

function uploadViaSignedUrl(
  signedUrl: string,
  file: File,
  onProgress: (pct: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUrl);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Upload failed (${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload. Check your connection and tap Retry.'));
    const formData = new FormData();
    formData.append('cacheControl', '3600');
    formData.append('', file);
    xhr.send(formData);
  });
}

export function RoomMediaUploader({
  pgId,
  editToken,
  roomId,
  photos,
  video,
  onPhotosChange,
  onVideoChange,
  onBusyChange,
}: {
  pgId: string;
  editToken: string;
  roomId: string;
  photos: RoomMediaWithUrl[];
  video: RoomMediaWithUrl | null;
  onPhotosChange: (next: RoomMediaWithUrl[]) => void;
  onVideoChange: (next: RoomMediaWithUrl | null) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const replaceIdxRef = useRef<number | null>(null);
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  const updateTasks = (updater: (prev: UploadTask[]) => UploadTask[]) => {
    setTasks((prev) => {
      const next = updater(prev);
      onBusyChange?.(next.some((t) => t.status === 'uploading'));
      return next;
    });
  };

  async function runUploadTask(task: UploadTask) {
    try {
      const signRes = await fetch('/api/uploads/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pgId,
          editToken,
          roomId,
          kind: task.kind,
          filename: task.file.name,
          mimeType: task.file.type,
          fileSize: task.file.size,
          durationSec: task.durationSec ?? null,
        }),
      });
      const signData = (await signRes.json()) as {
        signedUrl?: string;
        path?: string;
        mediaId?: string;
        error?: string;
      };
      if (!signRes.ok || !signData.signedUrl || !signData.path || !signData.mediaId) {
        throw new Error(signData.error ?? 'Could not prepare upload.');
      }

      await uploadViaSignedUrl(signData.signedUrl, task.file, (pct) => {
        updateTasks((prev) => prev.map((t) => (t.localId === task.localId ? { ...t, progress: pct } : t)));
      });

      const uploadedItem: RoomMediaWithUrl = {
        id: signData.mediaId,
        kind: task.kind,
        storagePath: signData.path,
        originalFilename: task.file.name,
        mimeType: task.file.type,
        fileSize: task.file.size,
        durationSec: task.durationSec ?? null,
        uploadedAt: new Date().toISOString(),
        url: task.previewUrl,
      };

      if (task.kind === 'photo') {
        const cur = [...photosRef.current];
        if (typeof task.replaceIndex === 'number' && task.replaceIndex >= 0 && task.replaceIndex < cur.length) {
          cur[task.replaceIndex] = uploadedItem;
        } else if (cur.length < MAX_ROOM_PHOTOS) {
          cur.push(uploadedItem);
        }
        photosRef.current = cur;
        onPhotosChange(cur);
      } else {
        onVideoChange(uploadedItem);
      }

      updateTasks((prev) => prev.filter((t) => t.localId !== task.localId));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      updateTasks((prev) =>
        prev.map((t) => (t.localId === task.localId ? { ...t, status: 'error', error: message } : t)),
      );
    }
  }

  function handlePhotoFiles(list: FileList | null, replaceIndex?: number) {
    if (!list || list.length === 0) return;
    const files = Array.from(list);
    const activePhotoUploads = tasks.filter((t) => t.kind === 'photo' && t.status === 'uploading').length;
    const remainingSlots =
      typeof replaceIndex === 'number' ? 1 : Math.max(0, MAX_ROOM_PHOTOS - photos.length - activePhotoUploads);

    if (remainingSlots <= 0) {
      toast('error', `Maximum ${MAX_ROOM_PHOTOS} photos allowed per room. Remove or replace an existing photo.`);
      return;
    }

    const accepted = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      toast('error', `Only ${remainingSlots} more photo slot(s) remaining (max ${MAX_ROOM_PHOTOS} per room).`);
    }

    for (const file of accepted) {
      const err = validateImageFile(file);
      if (err) {
        toast('error', err);
        continue;
      }
      const isDuplicate = photos.some(
        (p, idx) => idx !== replaceIndex && p.originalFilename === file.name && p.fileSize === file.size,
      );
      if (isDuplicate) {
        toast('error', `"${file.name}" is already uploaded for this room.`);
        continue;
      }

      const task: UploadTask = {
        localId: crypto.randomUUID(),
        kind: 'photo',
        file,
        previewUrl: URL.createObjectURL(file),
        progress: 0,
        status: 'uploading',
        replaceIndex,
      };
      updateTasks((prev) => [...prev, task]);
      void runUploadTask(task);
    }

    if (camRef.current) camRef.current.value = '';
    if (galRef.current) galRef.current.value = '';
    if (replaceInputRef.current) replaceInputRef.current.value = '';
  }

  async function handleVideoFile(list: FileList | null) {
    const file = list?.[0];
    if (!file) return;
    if (videoInputRef.current) videoInputRef.current.value = '';

    const durationSec = await readVideoDuration(file);
    const err = validateVideoFile(file, durationSec);
    if (err) {
      toast('error', err);
      return;
    }

    const task: UploadTask = {
      localId: crypto.randomUUID(),
      kind: 'video',
      file,
      previewUrl: URL.createObjectURL(file),
      progress: 0,
      status: 'uploading',
      durationSec: durationSec !== null ? Math.round(durationSec) : null,
    };
    updateTasks((prev) => [...prev.filter((t) => t.kind !== 'video'), task]);
    void runUploadTask(task);
  }

  function retryTask(localId: string) {
    const target = tasks.find((t) => t.localId === localId);
    if (!target) return;
    const retried: UploadTask = { ...target, status: 'uploading', progress: 0, error: undefined };
    updateTasks((prev) => prev.map((t) => (t.localId === localId ? retried : t)));
    void runUploadTask(retried);
  }

  function removeTask(localId: string) {
    const target = tasks.find((t) => t.localId === localId);
    if (target) URL.revokeObjectURL(target.previewUrl);
    updateTasks((prev) => prev.filter((t) => t.localId !== localId));
  }

  const photoTasks = tasks.filter((t) => t.kind === 'photo');
  const videoTasks = tasks.filter((t) => t.kind === 'video');
  const canAddMorePhotos = photos.length + photoTasks.filter((t) => t.status === 'uploading').length < MAX_ROOM_PHOTOS;

  return (
    <div className="space-y-6">
      {/* PHOTOS SECTION */}
      <section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-neutral-900">
              Upload Room Photos (Maximum {MAX_ROOM_PHOTOS})
            </h3>
            <p className="text-sm text-neutral-600">
              Original quality is preserved — no compression. JPG, PNG, or WebP up to {MAX_IMAGE_MB} MB each.
            </p>
          </div>
          <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-700">
            {photos.length} / {MAX_ROOM_PHOTOS} uploaded
          </span>
        </div>

        <input
          ref={camRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="sr-only"
          onChange={(e) => handlePhotoFiles(e.target.files)}
        />
        <input
          ref={galRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          onChange={(e) => handlePhotoFiles(e.target.files)}
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            const idx = replaceIdxRef.current;
            replaceIdxRef.current = null;
            if (idx !== null) handlePhotoFiles(e.target.files, idx);
          }}
        />

        {canAddMorePhotos && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Button type="button" onClick={() => camRef.current?.click()} className="min-h-12">
              <Camera className="size-5" aria-hidden />
              Take a Photo
            </Button>
            <Button type="button" variant="secondary" onClick={() => galRef.current?.click()} className="min-h-12">
              <ImagePlus className="size-5" aria-hidden />
              Choose from Gallery
            </Button>
          </div>
        )}

        {(photos.length > 0 || photoTasks.length > 0) && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {photos.map((photo, idx) => (
              <li key={photo.id} className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 p-2">
                <div className="relative aspect-square overflow-hidden rounded-md bg-neutral-200">
                  {photo.url ? (
                    <img src={photo.url} alt={photo.originalFilename} className="size-full object-cover" />
                  ) : (
                    <div className="grid size-full place-items-center text-xs text-neutral-500">Preview unavailable</div>
                  )}
                  <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-xs font-semibold text-white">
                    #{idx + 1}
                  </span>
                </div>
                <p className="truncate text-xs text-neutral-600">
                  {photo.originalFilename} · {formatBytes(photo.fileSize)}
                </p>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-9 flex-1 px-2 py-1 text-xs"
                    onClick={() => {
                      replaceIdxRef.current = idx;
                      replaceInputRef.current?.click();
                    }}
                  >
                    Replace
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-9 px-2 text-red-700"
                    aria-label={`Remove ${photo.originalFilename}`}
                    onClick={() => onPhotosChange(photos.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </li>
            ))}

            {photoTasks.map((task) => (
              <li key={task.localId} className="space-y-2 rounded-lg border border-neutral-200 bg-white p-2">
                <div className="relative aspect-square overflow-hidden rounded-md bg-neutral-100">
                  <img src={task.previewUrl} alt={task.file.name} className="size-full object-cover opacity-80" />
                </div>
                <p className="truncate text-xs text-neutral-600">
                  {task.file.name} · {formatBytes(task.file.size)}
                </p>
                {task.status === 'uploading' ? (
                  <div className="space-y-1">
                    <ProgressBar percent={task.progress} label={`Uploading ${task.file.name}`} />
                    <p className="text-xs font-medium text-neutral-700">{task.progress}% uploading…</p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-red-700">{task.error}</p>
                    <div className="flex gap-1.5">
                      <Button type="button" variant="secondary" className="min-h-9 flex-1 px-2 py-1 text-xs" onClick={() => retryTask(task.localId)}>
                        <RotateCw className="size-3.5" aria-hidden />
                        Retry
                      </Button>
                      <Button type="button" variant="ghost" className="min-h-9 px-2 text-red-700" onClick={() => removeTask(task.localId)} aria-label="Dismiss failed upload">
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* OPTIONAL VIDEO SECTION */}
      <section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div>
          <h3 className="text-base font-bold text-neutral-900">
            Upload Room Video (Optional — Maximum 1 Minute)
          </h3>
          <p className="text-sm text-neutral-600">
            Original video file is preserved. MP4, MOV, or WebM · max {MAX_VIDEO_DURATION_SEC} seconds · max {MAX_VIDEO_MB} MB.
          </p>
        </div>

        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          className="sr-only"
          onChange={(e) => void handleVideoFile(e.target.files)}
        />

        {!video && videoTasks.length === 0 && (
          <Button type="button" variant="secondary" onClick={() => videoInputRef.current?.click()} className="min-h-12 w-full sm:w-auto">
            <Film className="size-5" aria-hidden />
            Choose Room Video (Optional)
          </Button>
        )}

        {videoTasks.map((task) => (
          <div key={task.localId} className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-medium">
                {task.file.name} ({formatBytes(task.file.size)}
                {task.durationSec ? ` · ${task.durationSec}s` : ''})
              </span>
            </div>
            {task.status === 'uploading' ? (
              <div className="space-y-1">
                <ProgressBar percent={task.progress} label="Uploading room video" />
                <p className="text-xs font-medium text-neutral-700">{task.progress}% uploading video…</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs font-medium text-red-700">{task.error}</p>
                <div className="flex gap-2">
                  <Button type="button" variant="secondary" className="min-h-9 px-3 py-1 text-sm" onClick={() => retryTask(task.localId)}>
                    <RotateCw className="size-4" aria-hidden />
                    Retry Upload
                  </Button>
                  <Button type="button" variant="ghost" className="min-h-9 px-3 py-1 text-sm text-red-700" onClick={() => removeTask(task.localId)}>
                    Remove
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}

        {video && videoTasks.length === 0 && (
          <div className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
            {video.url && (
              <video src={video.url} controls preload="metadata" className="max-h-64 w-full rounded-lg bg-black" />
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-neutral-700">
                {video.originalFilename} · {formatBytes(video.fileSize)}
                {video.durationSec ? ` · ${video.durationSec}s` : ''}
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" className="min-h-9 px-3 py-1 text-sm" onClick={() => videoInputRef.current?.click()}>
                  <Upload className="size-4" aria-hidden />
                  Replace Video
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-9 px-3 py-1 text-sm text-red-700"
                  onClick={() => onVideoChange(null)}
                >
                  <Trash2 className="size-4" aria-hidden />
                  Remove
                </Button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
