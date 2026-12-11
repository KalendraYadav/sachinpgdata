'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CheckCircle2, CloudOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Alert } from '@/components/ui/misc';
import { toast } from '@/components/ui/toaster';
import {
  BuildingPhotosUploader,
  type QueuedBuildingPhoto,
} from '@/components/collection/BuildingPhotosUploader';
import { CommonFacilitiesPicker } from '@/components/collection/CommonFacilitiesPicker';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { useBeforeUnload } from '@/components/shared/hooks';
import { upsertPgRef } from '@/lib/client/pg-refs';
import { signAndUploadBuildingPhoto } from '@/lib/client/signed-upload';
import { PG_CATEGORY_OPTIONS } from '@/lib/constants';
import { formatDate } from '@/lib/utils';
import type { PgCategory, PgLocation, PublicPgWithUrls, RoomMediaItem, RoomMediaWithUrl } from '@/types/collection';

const EMPTY_LOCATION: PgLocation = {
  latitude: null,
  longitude: null,
  formattedAddress: '',
  placeId: '',
  googleMapsUrl: '',
  method: null,
  accuracyMeters: null,
};

export function PgForm({
  mode,
  initialPg,
  editToken,
  onSaved,
}: {
  mode: 'create' | 'edit';
  initialPg?: PublicPgWithUrls;
  editToken?: string;
  onSaved?: (updated: PublicPgWithUrls) => void;
}) {
  const router = useRouter();
  const [pgName, setPgName] = useState(initialPg?.pgName ?? '');
  const [pgCategory, setPgCategory] = useState<PgCategory | ''>(initialPg?.pgCategory ?? '');
  const [buildingName, setBuildingName] = useState(initialPg?.buildingName ?? '');
  const [address, setAddress] = useState(initialPg?.address ?? '');
  const [location, setLocation] = useState<PgLocation>(initialPg?.location ?? EMPTY_LOCATION);
  const [commonFacilities, setCommonFacilities] = useState<string[]>(initialPg?.commonFacilities ?? []);
  const [uploadedPhotos, setUploadedPhotos] = useState<RoomMediaWithUrl[]>(initialPg?.buildingPhotos ?? []);
  const [queuedPhotos, setQueuedPhotos] = useState<QueuedBuildingPhoto[]>([]);
  const [buildingUploading, setBuildingUploading] = useState(false);
  const [hasPendingLocation, setHasPendingLocation] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(initialPg?.version ?? 1);
  const [updatedAt, setUpdatedAt] = useState(initialPg?.updatedAt ?? '');
  const [status, setStatus] = useState<'draft' | 'submitted'>(initialPg?.status ?? 'draft');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error' | 'conflict'>('idle');
  const [dirty, setDirty] = useState(false);

  const versionRef = useRef(version);
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const createdDraftRef = useRef<{ pgId: string; editToken: string; version: number } | null>(null);

  useBeforeUnload(dirty || hasPendingLocation || buildingUploading);

  const hasConfirmedCoords =
    location.latitude !== null && location.longitude !== null && location.method !== null;

  function validateLocal(): boolean {
    const next: Record<string, string> = {};
    if (!pgName.trim()) next.pgName = 'Enter the PG name';
    if (!pgCategory) next.pgCategory = 'Select who can stay at this PG';
    if (!buildingName.trim()) next.buildingName = 'Enter the building or location name';
    if (!hasConfirmedCoords && !address.trim()) {
      next.address = 'Confirm the GPS/map location or enter the building address.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  const persistEdit = useCallback(
    async (explicit: boolean, targetStatus?: 'draft' | 'submitted') => {
      if (mode !== 'edit' || !initialPg || !editToken) return;
      if (buildingUploading) {
        if (explicit) {
          toast('error', 'Please wait for main building photo uploads to finish.');
        }
        return;
      }
      if (savingRef.current) {
        pendingRef.current = true;
        return;
      }
      if (explicit && hasPendingLocation) {
        toast('error', 'Please click "Confirm This Location" on the map pin before saving.');
        return;
      }
      if (!pgName.trim() || !pgCategory || !buildingName.trim() || (!hasConfirmedCoords && !address.trim())) {
        if (explicit) {
          validateLocal();
          toast('error', 'Please fill in PG Name, PG Category, Building / Location Name, and building location.');
        }
        return;
      }

      savingRef.current = true;
      setSaveState('saving');
      try {
        const buildingPhotosPayload: RoomMediaItem[] = uploadedPhotos.map(({ url: _u, ...rest }) => {
          void _u;
          return rest;
        });
        const res = await fetch(`/api/submissions/${initialPg.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-edit-token': editToken,
          },
          body: JSON.stringify({
            pgName: pgName.trim(),
            pgCategory,
            buildingName: buildingName.trim(),
            address: address.trim(),
            location,
            commonFacilities,
            buildingPhotos: buildingPhotosPayload,
            expectedVersion: versionRef.current,
            ...(targetStatus ? { status: targetStatus } : {}),
          }),
        });
        const data = (await res.json()) as {
          submission?: PublicPgWithUrls;
          error?: string;
          fieldErrors?: Record<string, string>;
        };
        if (res.status === 409) {
          setSaveState('conflict');
          toast('error', data.error ?? 'Newer changes exist. Please reload.');
          return;
        }
        if (!res.ok || !data.submission) {
          setSaveState('error');
          if (data.fieldErrors) setErrors(data.fieldErrors);
          if (explicit) toast('error', data.error ?? 'Could not save PG details.');
          return;
        }

        versionRef.current = data.submission.version;
        setVersion(data.submission.version);
        setUpdatedAt(data.submission.updatedAt);
        setStatus(data.submission.status);
        setUploadedPhotos(data.submission.buildingPhotos);
        setDirty(false);
        setSaveState('saved');
        onSaved?.(data.submission);
        if (explicit) {
          toast('success', targetStatus === 'submitted' ? 'PG marked as submitted.' : 'Draft saved.');
        }
      } catch {
        setSaveState('error');
        if (explicit) toast('error', 'Connection error. Changes are still on this screen.');
      } finally {
        savingRef.current = false;
        if (pendingRef.current) {
          pendingRef.current = false;
          void persistEdit(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, initialPg?.id, editToken, pgName, pgCategory, buildingName, address, location, commonFacilities, uploadedPhotos, buildingUploading, hasConfirmedCoords, hasPendingLocation, onSaved],
  );

  // Debounced auto-save when editing an existing PG (never saves while a pin is unconfirmed or photo uploading)
  useEffect(() => {
    if (mode !== 'edit' || !dirty || saveState === 'conflict' || hasPendingLocation || buildingUploading) return;
    const t = setTimeout(() => {
      void persistEdit(false);
    }, 1500);
    return () => clearTimeout(t);
  }, [mode, dirty, saveState, hasPendingLocation, buildingUploading, persistEdit]);

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (hasPendingLocation) {
      toast('error', 'Please click "Confirm This Location" first so the building pin is confirmed.');
      return;
    }
    if (!validateLocal()) {
      toast('error', 'Please complete the PG name, building name, and building location.');
      return;
    }
    setSaveState('saving');
    try {
      let draft = createdDraftRef.current;
      if (!draft) {
        const res = await fetch('/api/submissions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pgName: pgName.trim(),
            pgCategory,
            buildingName: buildingName.trim(),
            address: address.trim(),
            location,
            commonFacilities,
          }),
        });
        const data = (await res.json()) as {
          pgId?: string;
          editToken?: string;
          submission?: PublicPgWithUrls;
          error?: string;
          fieldErrors?: Record<string, string>;
        };
        if (!res.ok || !data.pgId || !data.editToken) {
          setSaveState('error');
          if (data.fieldErrors) setErrors(data.fieldErrors);
          toast('error', data.error ?? 'Could not save PG.');
          return;
        }
        draft = {
          pgId: data.pgId,
          editToken: data.editToken,
          version: data.submission?.version ?? 1,
        };
        createdDraftRef.current = draft;
        upsertPgRef(draft.pgId, draft.editToken);
      }

      if (queuedPhotos.length > 0) {
        const uploadedList: RoomMediaItem[] = [];
        let uploadFailed = false;

        for (const item of queuedPhotos) {
          if (item.status === 'done' && item.uploaded) {
            const { url: _u, ...rest } = item.uploaded;
            void _u;
            uploadedList.push(rest);
            continue;
          }

          setQueuedPhotos((prev) =>
            prev.map((q) => (q.localId === item.localId ? { ...q, status: 'uploading', progress: 0, error: undefined } : q)),
          );
          try {
            const mediaItem = await signAndUploadBuildingPhoto({
              pgId: draft.pgId,
              editToken: draft.editToken,
              file: item.file,
              onProgress: (pct) => {
                setQueuedPhotos((prev) =>
                  prev.map((q) => (q.localId === item.localId ? { ...q, progress: pct } : q)),
                );
              },
            });
            uploadedList.push(mediaItem);
            setQueuedPhotos((prev) =>
              prev.map((q) =>
                q.localId === item.localId
                  ? { ...q, status: 'done', progress: 100, uploaded: { ...mediaItem, url: item.previewUrl } }
                  : q,
              ),
            );
          } catch (err) {
            uploadFailed = true;
            const msg = err instanceof Error ? err.message : 'Upload failed.';
            setQueuedPhotos((prev) =>
              prev.map((q) => (q.localId === item.localId ? { ...q, status: 'error', error: msg } : q)),
            );
          }
        }

        if (uploadFailed) {
          setSaveState('error');
          toast('error', 'Some building photos failed to upload. Remove or tap Save PG & Continue to retry.');
          return;
        }

        const patchRes = await fetch(`/api/submissions/${draft.pgId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-edit-token': draft.editToken,
          },
          body: JSON.stringify({
            pgName: pgName.trim(),
            pgCategory,
            buildingName: buildingName.trim(),
            address: address.trim(),
            location,
            commonFacilities,
            buildingPhotos: uploadedList,
            expectedVersion: draft.version,
          }),
        });
        const patchData = (await patchRes.json()) as { submission?: PublicPgWithUrls; error?: string };
        if (!patchRes.ok || !patchData.submission) {
          setSaveState('error');
          toast('error', patchData.error ?? 'Uploaded photos could not be linked to this PG.');
          return;
        }
        draft.version = patchData.submission.version;
      }

      setDirty(false);
      toast('success', 'PG saved. Now add its rooms.');
      router.push(`/pg/${draft.pgId}?token=${encodeURIComponent(draft.editToken)}`);
    } catch {
      setSaveState('error');
      toast('error', 'Connection error. Please try again.');
    }
  }

  const addressField = (
    <Field
      label={hasConfirmedCoords ? 'Address (optional — detected location saved)' : 'Complete Address'}
      htmlFor="address"
      error={errors.address}
      required={!hasConfirmedCoords}
    >
      <Textarea
        id="address"
        rows={3}
        value={address}
        onChange={(e) => {
          setAddress(e.target.value);
          setDirty(true);
          setErrors((prev) => ({ ...prev, address: '' }));
        }}
        placeholder="House/Plot number, street, sector, city, PIN code"
      />
    </Field>
  );

  return (
    <form
      onSubmit={
        mode === 'create'
          ? handleCreateSubmit
          : (e) => {
              e.preventDefault();
              void persistEdit(true);
            }
      }
      className="space-y-6"
      noValidate
    >
      {saveState === 'conflict' && (
        <Alert tone="error" title="Newer changes detected">
          This PG was updated in another tab or device. Reload the page before editing further.
          <div className="mt-2">
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Reload latest
            </Button>
          </div>
        </Alert>
      )}

      <section className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div>
          <h2 className="text-lg font-bold text-neutral-900">Step 1: PG Building Information</h2>
          <p className="text-sm text-neutral-600">
            Enter details for one PG building or branch. If you operate multiple PGs, add each one separately.
          </p>
        </div>

        <Field
          label="PG Name"
          htmlFor="pgName"
          error={errors.pgName}
          hint="Example: Maa Jagdamba PG, Maa Jagdamba Girls PG, Maa Jagdamba Boys PG"
          required
        >
          <Input
            id="pgName"
            value={pgName}
            onChange={(e) => {
              setPgName(e.target.value);
              setDirty(true);
              setErrors((prev) => ({ ...prev, pgName: '' }));
            }}
            placeholder="e.g. Maa Jagdamba Girls PG"
          />
        </Field>

        <div className="space-y-2">
          <p className="text-sm font-medium text-neutral-800">
            Who can stay at this PG? <span className="text-red-600" aria-hidden>*</span>
          </p>
          <div className="grid gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Who can stay at this PG?">
            {PG_CATEGORY_OPTIONS.map((option) => {
              const selected = pgCategory === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setPgCategory(option);
                    setDirty(true);
                    setErrors((prev) => ({ ...prev, pgCategory: '' }));
                  }}
                  className={`min-h-12 rounded-lg border px-3.5 py-2.5 text-center text-sm font-semibold transition-colors ${
                    selected
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
          {errors.pgCategory && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {errors.pgCategory}
            </p>
          )}
        </div>

        <Field
          label="Building / Location Name"
          htmlFor="buildingName"
          error={errors.buildingName}
          hint="Example: Building A, Alpha 1 · Building B, Knowledge Park 3 · Near XYZ College"
          required
        >
          <Input
            id="buildingName"
            value={buildingName}
            onChange={(e) => {
              setBuildingName(e.target.value);
              setDirty(true);
              setErrors((prev) => ({ ...prev, buildingName: '' }));
            }}
            placeholder="e.g. Building A, Alpha 1"
          />
        </Field>

        <LocationPicker
          value={location}
          onChange={(nextLoc) => {
            setLocation(nextLoc);
            setDirty(true);
            setErrors((prev) => ({ ...prev, address: '' }));
          }}
          onAddressDetected={(formatted) => {
            if (!address.trim()) {
              setAddress(formatted);
              setDirty(true);
            }
          }}
          onPendingChange={setHasPendingLocation}
          manualAddressSlot={addressField}
        />
      </section>

      <CommonFacilitiesPicker
        selected={commonFacilities}
        onChange={(next) => {
          setCommonFacilities(next);
          setDirty(true);
        }}
      />

      <BuildingPhotosUploader
        mode={mode}
        pgId={initialPg?.id}
        editToken={editToken}
        uploadedPhotos={uploadedPhotos}
        queuedPhotos={queuedPhotos}
        onUploadedPhotosChange={(next) => {
          setUploadedPhotos(next);
          setDirty(true);
        }}
        onQueuedPhotosChange={(updater) => {
          setQueuedPhotos(updater);
          setDirty(true);
        }}
        onBusyChange={setBuildingUploading}
      />

      {mode === 'create' ? (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={() => router.push('/')}>
            Cancel
          </Button>
          <Button type="submit" loading={saveState === 'saving'}>
            Save PG &amp; Continue to Rooms
          </Button>
        </div>
      ) : (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
          <p className="text-sm text-neutral-600" aria-live="polite">
            {hasPendingLocation ? (
              <span className="font-medium text-amber-800">Confirm the selected map pin before saving</span>
            ) : saveState === 'saving' ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Saving draft…
              </span>
            ) : saveState === 'error' ? (
              <span className="inline-flex items-center gap-1.5 text-red-700">
                <CloudOff className="size-4" aria-hidden />
                Save failed — tap Save Draft
              </span>
            ) : dirty ? (
              'Unsaved changes…'
            ) : (
              <span className="inline-flex items-center gap-1.5 text-green-700">
                <Check className="size-4" aria-hidden />
                Saved{updatedAt ? ` · ${formatDate(updatedAt, true)}` : ''}
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="secondary" loading={saveState === 'saving'}>
              Save Draft
            </Button>
            {status !== 'submitted' && (
              <Button
                type="button"
                loading={saveState === 'saving'}
                onClick={() => void persistEdit(true, 'submitted')}
              >
                <CheckCircle2 className="size-4" aria-hidden />
                Mark PG as Submitted
              </Button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
