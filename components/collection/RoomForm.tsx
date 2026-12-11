'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { toast } from '@/components/ui/toaster';
import { RoomMediaUploader } from '@/components/collection/RoomMediaUploader';
import { useBeforeUnload } from '@/components/shared/hooks';
import {
  OCCUPANCY_OPTIONS,
  RENT_RANGE_OPTIONS,
  ROOM_FACILITY_LABELS,
} from '@/lib/constants';
import type {
  OccupancyType,
  PgRoomWithUrls,
  RentRangeKey,
  RoomFacilities,
  RoomMediaWithUrl,
} from '@/types/collection';

const DEFAULT_FACILITIES: RoomFacilities = {
  attachedWashroom: 'No',
  ac: 'No AC',
  tableAndChair: 'Not Available',
  bed: 'Available',
  almirah: 'Available',
  cooler: 'Not Available',
  fan: 'Available',
};

export function RoomForm({
  pgId,
  editToken,
  initialRoom,
  backHref,
}: {
  pgId: string;
  editToken: string;
  initialRoom?: PgRoomWithUrls;
  backHref: string;
}) {
  const router = useRouter();
  const [roomId, setRoomId] = useState<string>(() => initialRoom?.id ?? crypto.randomUUID());
  const [roomNumber, setRoomNumber] = useState(initialRoom?.roomNumber ?? '');
  const [occupancy, setOccupancy] = useState<OccupancyType>(initialRoom?.occupancy ?? 'Double Sharing');
  const [facilities, setFacilities] = useState<RoomFacilities>({
    ...DEFAULT_FACILITIES,
    ...initialRoom?.facilities,
  });
  const [rentRange, setRentRange] = useState<RentRangeKey>(initialRoom?.monthlyRent.range ?? '7000-8000');
  const [manualRent, setManualRent] = useState<string>(
    initialRoom?.monthlyRent.manualAmount ? String(initialRoom.monthlyRent.manualAmount) : '',
  );
  const [photos, setPhotos] = useState<RoomMediaWithUrl[]>(initialRoom?.photos ?? []);
  const [video, setVideo] = useState<RoomMediaWithUrl | null>(initialRoom?.video ?? null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useBeforeUnload(uploading);

  function setFacility<K extends keyof RoomFacilities>(key: K, val: RoomFacilities[K]) {
    setFacilities((prev) => ({ ...prev, [key]: val }));
  }

  async function save(addAnother: boolean) {
    if (uploading) {
      toast('error', 'Please wait for the active photo or video upload to finish.');
      return;
    }

    const nextErr: Record<string, string> = {};
    if (!roomNumber.trim()) nextErr.roomNumber = 'Enter the room number (e.g. 101, 201, A-01).';
    let parsedManual: number | null = null;
    if (rentRange === 'manual') {
      const n = Number(manualRent.trim());
      if (!manualRent.trim() || Number.isNaN(n) || n <= 0) {
        nextErr.manualRent = 'Enter a valid monthly rent in INR (greater than 0).';
      } else {
        parsedManual = Math.round(n);
      }
    }
    setErrors(nextErr);
    if (Object.keys(nextErr).length > 0) {
      toast('error', 'Please fix the highlighted fields.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/submissions/${pgId}/rooms/${roomId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-edit-token': editToken,
        },
        body: JSON.stringify({
          roomNumber: roomNumber.trim(),
          occupancy,
          facilities,
          monthlyRent: {
            range: rentRange,
            manualAmount: rentRange === 'manual' ? parsedManual : null,
            currency: 'INR',
          },
          photos: photos.map(({ url: _u, ...m }) => {
            void _u;
            return m;
          }),
          video: video
            ? (() => {
                const { url: _u, ...m } = video;
                void _u;
                return m;
              })()
            : null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast('error', data.error ?? 'Could not save room.');
        return;
      }

      toast('success', `Room ${roomNumber.trim()} saved.`);
      if (addAnother) {
        setRoomId(crypto.randomUUID());
        setRoomNumber('');
        setPhotos([]);
        setVideo(null);
        setErrors({});
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        router.push(backHref);
        router.refresh();
      }
    } catch {
      toast('error', 'Connection error. Please try saving again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
      className="space-y-6"
      noValidate
    >
      {/* 1. Room Number */}
      <section className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
        <Field
          label="Room Number"
          htmlFor="roomNumber"
          error={errors.roomNumber}
          hint="Example: 101, 102, 201, A-01"
          required
        >
          <Input
            id="roomNumber"
            value={roomNumber}
            onChange={(e) => {
              setRoomNumber(e.target.value);
              setErrors((p) => ({ ...p, roomNumber: '' }));
            }}
            placeholder="e.g. 101"
          />
        </Field>

        {/* 3. Occupancy */}
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-neutral-800">
            Occupancy <span className="text-red-600">*</span>
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {OCCUPANCY_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setOccupancy(opt)}
                className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                  occupancy === opt
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        {/* 5. Rent Range */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Monthly Rent" htmlFor="rentRange" required>
            <Select
              id="rentRange"
              value={rentRange}
              onChange={(e) => setRentRange(e.target.value as RentRangeKey)}
            >
              {RENT_RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </Field>

          {rentRange === 'manual' && (
            <Field label="Enter Monthly Rent (₹ INR)" htmlFor="manualRent" error={errors.manualRent} required>
              <Input
                id="manualRent"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={manualRent}
                onChange={(e) => {
                  setManualRent(e.target.value);
                  setErrors((p) => ({ ...p, manualRent: '' }));
                }}
                placeholder="e.g. 12500"
              />
            </Field>
          )}
        </div>
      </section>

      {/* 4. Room Facilities */}
      <section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
        <div>
          <h2 className="text-base font-bold text-neutral-900">Room Facilities</h2>
          <p className="text-sm text-neutral-600">Select what is inside this specific room.</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {ROOM_FACILITY_LABELS.map(({ key, label, yesLabel, noLabel }) => {
            const current = facilities[key];
            return (
              <div key={key} className="rounded-lg border border-neutral-200 bg-neutral-50/60 p-3">
                <p className="mb-2 text-sm font-semibold text-neutral-800">{label}</p>
                <div className="grid grid-cols-2 gap-2">
                  {[yesLabel, noLabel].map((choice) => {
                    const active = current === choice;
                    return (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => setFacility(key, choice as RoomFacilities[typeof key])}
                        className={`min-h-10 rounded-md border px-2 py-1.5 text-sm font-medium transition-colors ${
                          active
                            ? 'border-brand-600 bg-brand-600 text-white'
                            : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100'
                        }`}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2 & 6. Room Photos (Max 4) + Optional Room Video (Max 1 min) */}
      <RoomMediaUploader
        pgId={pgId}
        editToken={editToken}
        roomId={roomId}
        photos={photos}
        video={video}
        onPhotosChange={setPhotos}
        onVideoChange={setVideo}
        onBusyChange={setUploading}
      />

      {/* 7. Save Room / Save and Add Another / Cancel */}
      <div className="sticky bottom-3 z-10 flex flex-col-reverse gap-2 rounded-xl border border-neutral-200 bg-white/95 p-3 shadow-sm backdrop-blur sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={() => router.push(backHref)} disabled={saving}>
          Cancel
        </Button>
        {!initialRoom && (
          <Button
            type="button"
            variant="secondary"
            loading={saving}
            disabled={uploading}
            onClick={() => void save(true)}
          >
            Save and Add Another Room
          </Button>
        )}
        <Button type="submit" loading={saving} disabled={uploading}>
          Save Room
        </Button>
      </div>
    </form>
  );
}
