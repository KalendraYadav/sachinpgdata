'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, RotateCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/misc';
import { toast } from '@/components/ui/toaster';
import { signAndUploadBuildingPhoto } from '@/lib/client/signed-upload';
import { MAX_BUILDING_PHOTOS, MAX_IMAGE_MB } from '@/lib/constants';
import { formatBytes } from '@/lib/utils';
import { validateImageFile } from '@/lib/validations/collection';
import type { RoomMediaWithUrl } from '@/types/collection';

export interface QueuedBuildingPhoto {
  localId: string;
  file: File;
  previewUrl: string;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error';
  error?: string;
  uploaded?: RoomMediaWithUrl;
}

interface EditUploadTask {
  localId: string;
  file: File;
  previewUrl: string;
  progress: number;
  status: 'uploading' | 'error';
  error?: string;
  replaceIndex?: number;
}

export function BuildingPhotosUploader({
  mode,
  pgId,
  editToken,
  uploadedPhotos,
  queuedPhotos,
  onUploadedPhotosChange,
  onQueuedPhotosChange,
  onBusyChange,
}: {
  mode: 'create' | 'edit';
  pgId?: string;
  editToken?: string;
  uploadedPhotos: RoomMediaWithUrl[];
  queuedPhotos: QueuedBuildingPhoto[];
  onUploadedPhotosChange: (next: RoomMediaWithUrl[]) => void;
  onQueuedPhotosChange: React.Dispatch<React.SetStateAction<QueuedBuildingPhoto[]>>;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [editTasks, setEditTasks] = useState<EditUploadTask[]>([]);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetRef = useRef<{ source: 'uploaded' | 'queued'; index: number } | null>(null);

  const uploadedRef = useRef(uploadedPhotos);
  useEffect(() => {
    uploadedRef.current = uploadedPhotos;
  }, [uploadedPhotos]);

  const updateEditTasks = (updater: (prev: EditUploadTask[]) => EditUploadTask[]) => {
    setEditTasks((prev) => {
      const next = updater(prev);
      onBusyChange?.(next.some((t) => t.status === 'uploading'));
      return next;
    });
  };

  async function runEditUploadTask(task: EditUploadTask) {
    if (!pgId || !editToken) return;
    try {
      const item = await signAndUploadBuildingPhoto({
        pgId,
        editToken,
        file: task.file,
        replacing: typeof task.replaceIndex === 'number',
        onProgress: (pct) => {
          updateEditTasks((prev) => prev.map((t) => (t.localId === task.localId ? { ...t, progress: pct } : t)));
        },
      });
      const withUrl: RoomMediaWithUrl = { ...item, url: task.previewUrl };
      const cur = [...uploadedRef.current];
      if (typeof task.replaceIndex === 'number' && task.replaceIndex >= 0 && task.replaceIndex < cur.length) {
        cur[task.replaceIndex] = withUrl;
      } else if (cur.length < MAX_BUILDING_PHOTOS) {
        cur.push(withUrl);
      }
      uploadedRef.current = cur;
      onUploadedPhotosChange(cur);
      updateEditTasks((prev) => prev.filter((t) => t.localId !== task.localId));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      updateEditTasks((prev) =>
        prev.map((t) => (t.localId === task.localId ? { ...t, status: 'error', error: message } : t)),
      );
    }
  }

  function handleFiles(list: FileList | null, target?: { source: 'uploaded' | 'queued'; index: number }) {
    if (!list || list.length === 0) return;
    const files = Array.from(list);

    if (mode === 'create') {
      const replaceIdx = target?.source === 'queued' ? target.index : undefined;
      const remainingSlots =
        typeof replaceIdx === 'number' ? 1 : Math.max(0, MAX_BUILDING_PHOTOS - queuedPhotos.length);

      if (remainingSlots <= 0) {
        toast('error', `Maximum ${MAX_BUILDING_PHOTOS} main building photos allowed. Remove or replace one first.`);
        return;
      }

      const accepted = files.slice(0, remainingSlots);
      if (files.length > remainingSlots) {
        toast('error', `Only ${remainingSlots} more building photo slot(s) remaining (max ${MAX_BUILDING_PHOTOS}).`);
      }

      const nextAdded: QueuedBuildingPhoto[] = [];
      for (const file of accepted) {
        const err = validateImageFile(file);
        if (err) {
          toast('error', err);
          continue;
        }
        const isDup = queuedPhotos.some(
          (q, idx) => idx !== replaceIdx && q.file.name === file.name && q.file.size === file.size,
        );
        if (isDup) {
          toast('error', `"${file.name}" is already selected.`);
          continue;
        }
        nextAdded.push({
          localId: crypto.randomUUID(),
          file,
          previewUrl: URL.createObjectURL(file),
          progress: 0,
          status: 'queued',
        });
      }

      if (nextAdded.length > 0) {
        onQueuedPhotosChange((prev) => {
          if (typeof replaceIdx === 'number' && replaceIdx >= 0 && replaceIdx < prev.length) {
            const copy = [...prev];
            if (copy[replaceIdx]?.previewUrl) URL.revokeObjectURL(copy[replaceIdx].previewUrl);
            copy[replaceIdx] = nextAdded[0];
            return copy;
          }
          return [...prev, ...nextAdded].slice(0, MAX_BUILDING_PHOTOS);
        });
      }
    } else {
      const replaceIdx = target?.source === 'uploaded' ? target.index : undefined;
      const activeUploads = editTasks.filter((t) => t.status === 'uploading').length;
      const remainingSlots =
        typeof replaceIdx === 'number'
          ? 1
          : Math.max(0, MAX_BUILDING_PHOTOS - uploadedPhotos.length - activeUploads);

      if (remainingSlots <= 0) {
        toast('error', `Maximum ${MAX_BUILDING_PHOTOS} main building photos allowed. Remove or replace one first.`);
        return;
      }

      const accepted = files.slice(0, remainingSlots);
      if (files.length > remainingSlots) {
        toast('error', `Only ${remainingSlots} more building photo slot(s) remaining (max ${MAX_BUILDING_PHOTOS}).`);
      }

      for (const file of accepted) {
        const err = validateImageFile(file);
        if (err) {
          toast('error', err);
          continue;
        }
        const isDup = uploadedPhotos.some(
          (p, idx) => idx !== replaceIdx && p.originalFilename === file.name && p.fileSize === file.size,
        );
        if (isDup) {
          toast('error', `"${file.name}" is already uploaded for this building.`);
          continue;
        }
        const task: EditUploadTask = {
          localId: crypto.randomUUID(),
          file,
          previewUrl: URL.createObjectURL(file),
          progress: 0,
          status: 'uploading',
          replaceIndex: replaceIdx,
        };
        updateEditTasks((prev) => [...prev, task]);
        void runEditUploadTask(task);
      }
    }

    if (camRef.current) camRef.current.value = '';
    if (galRef.current) galRef.current.value = '';
    if (replaceInputRef.current) replaceInputRef.current.value = '';
  }

  function retryEditTask(localId: string) {
    const target = editTasks.find((t) => t.localId === localId);
    if (!target) return;
    const retried: EditUploadTask = { ...target, status: 'uploading', progress: 0, error: undefined };
    updateEditTasks((prev) => prev.map((t) => (t.localId === localId ? retried : t)));
    void runEditUploadTask(retried);
  }

  function removeEditTask(localId: string) {
    const target = editTasks.find((t) => t.localId === localId);
    if (target) URL.revokeObjectURL(target.previewUrl);
    updateEditTasks((prev) => prev.filter((t) => t.localId !== localId));
  }

  const currentCount = mode === 'create' ? queuedPhotos.length : uploadedPhotos.length;
  const activeCount = mode === 'edit' ? editTasks.filter((t) => t.status === 'uploading').length : 0;
  const canAddMore = currentCount + activeCount < MAX_BUILDING_PHOTOS;

  return (
    <section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-neutral-900">Upload Main Building Photos</h2>
          <p className="mt-0.5 text-sm text-neutral-700">
            (These photos will appear on your website&apos;s front page to showcase your PG building.)
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Maximum {MAX_BUILDING_PHOTOS} photographs. Original quality is preserved — no compression. JPG, PNG, or WebP up to {MAX_IMAGE_MB} MB each.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-700">
          {currentCount} / {MAX_BUILDING_PHOTOS} photos
        </span>
      </div>

      <input
        ref={camRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="sr-only"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={galRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => {
          const target = replaceTargetRef.current ?? undefined;
          replaceTargetRef.current = null;
          handleFiles(e.target.files, target);
        }}
      />

      {canAddMore && (
        <div className="flex flex-wrap gap-2.5">
          <Button type="button" variant="secondary" onClick={() => camRef.current?.click()}>
            <Camera className="size-4" aria-hidden />
            Take Building Photo
          </Button>
          <Button type="button" variant="secondary" onClick={() => galRef.current?.click()}>
            <ImagePlus className="size-4" aria-hidden />
            Choose Building Photos
          </Button>
        </div>
      )}

      {/* Create-mode queued photo cards with instant preview & upload progress on submit */}
      {mode === 'create' && queuedPhotos.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {queuedPhotos.map((item, idx) => (
            <div key={item.localId} className="space-y-2 rounded-lg border border-neutral-200 p-2">
              <div className="relative aspect-square overflow-hidden rounded-md bg-neutral-100">
                <img
                  src={item.previewUrl}
                  alt={`Main building photo ${idx + 1}: ${item.file.name}`}
                  className="size-full object-cover"
                />
                <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  Photo #{idx + 1}
                </span>
              </div>
              <p className="truncate text-xs text-neutral-600">
                {item.file.name} · {formatBytes(item.file.size)}
              </p>

              {item.status === 'uploading' && (
                <div className="space-y-1">
                  <ProgressBar percent={item.progress} label={`Uploading ${item.file.name}`} />
                  <p className="text-[11px] text-neutral-600">Uploading… {item.progress}%</p>
                </div>
              )}
              {item.status === 'done' && (
                <p className="text-[11px] font-semibold text-green-700">Uploaded</p>
              )}
              {item.status === 'error' && (
                <p role="alert" className="text-[11px] font-medium text-red-700">
                  {item.error ?? 'Upload failed'}
                </p>
              )}

              {item.status !== 'uploading' && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    className="flex-1 rounded border border-neutral-300 px-2 py-1 text-xs font-medium hover:bg-neutral-50"
                    onClick={() => {
                      replaceTargetRef.current = { source: 'queued', index: idx };
                      replaceInputRef.current?.click();
                    }}
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove building photo ${idx + 1}`}
                    className="rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                    onClick={() => {
                      onQueuedPhotosChange((prev) => {
                        const target = prev[idx];
                        if (target) URL.revokeObjectURL(target.previewUrl);
                        return prev.filter((_, i) => i !== idx);
                      });
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Edit-mode active upload tasks */}
      {mode === 'edit' && editTasks.length > 0 && (
        <div className="space-y-2">
          {editTasks.map((t) => (
            <div key={t.localId} className="flex items-center gap-3 rounded-lg border border-neutral-200 p-2.5">
              <img src={t.previewUrl} alt="" className="size-12 rounded object-cover" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-sm font-medium">{t.file.name}</p>
                {t.status === 'uploading' ? (
                  <>
                    <ProgressBar percent={t.progress} label={`Uploading ${t.file.name}`} />
                    <p className="text-xs text-neutral-500">Uploading… {t.progress}%</p>
                  </>
                ) : (
                  <p className="text-xs text-red-700">{t.error}</p>
                )}
              </div>
              {t.status === 'error' && (
                <div className="flex gap-1.5">
                  <Button type="button" variant="secondary" className="min-h-9 px-2.5 text-xs" onClick={() => retryEditTask(t.localId)}>
                    <RotateCw className="size-3.5" />
                    Retry
                  </Button>
                  <Button type="button" variant="ghost" className="min-h-9 px-2 text-xs text-red-700" onClick={() => removeEditTask(t.localId)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Edit-mode uploaded building photo cards */}
      {mode === 'edit' && uploadedPhotos.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {uploadedPhotos.map((photo, idx) => (
            <div key={photo.id} className="space-y-2 rounded-lg border border-neutral-200 p-2">
              <div className="relative aspect-square overflow-hidden rounded-md bg-neutral-100">
                {photo.url && (
                  <img
                    src={photo.url}
                    alt={`Main building photo ${idx + 1}: ${photo.originalFilename}`}
                    className="size-full object-cover"
                  />
                )}
                <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  Photo #{idx + 1}
                </span>
              </div>
              <p className="truncate text-xs text-neutral-600">
                {photo.originalFilename} · {formatBytes(photo.fileSize)}
              </p>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  className="flex-1 rounded border border-neutral-300 px-2 py-1 text-xs font-medium hover:bg-neutral-50"
                  onClick={() => {
                    replaceTargetRef.current = { source: 'uploaded', index: idx };
                    replaceInputRef.current?.click();
                  }}
                >
                  Replace
                </button>
                <button
                  type="button"
                  aria-label={`Remove main building photo ${idx + 1}`}
                  className="rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                  onClick={() => onUploadedPhotosChange(uploadedPhotos.filter((p) => p.id !== photo.id))}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
