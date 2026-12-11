import { z } from 'zod';
import {
  ALLOWED_IMAGE_TYPES,
  ALLOWED_VIDEO_TYPES,
  MAX_BUILDING_PHOTOS,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_MB,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_DURATION_SEC,
  MAX_VIDEO_MB,
  OCCUPANCY_OPTIONS,
  PG_CATEGORY_OPTIONS,
} from '@/lib/constants';
import type { PgCategory, PgSubmission, PublicPgSubmission, RentInfo } from '@/types/collection';

export const uuidSchema = z.string().uuid('Invalid identifier');

const safeShortText = (max: number) => z.string().trim().max(max, `Keep under ${max} characters`);

export const locationSchema = z.object({
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  formattedAddress: safeShortText(500),
  placeId: safeShortText(200),
  googleMapsUrl: z
    .string()
    .trim()
    .max(600)
    .refine((v) => {
      if (!v) return true;
      try {
        const u = new URL(v);
        return u.protocol === 'https:' && (u.hostname.includes('google.') || u.hostname === 'goo.gl' || u.hostname === 'maps.app.goo.gl');
      } catch {
        return false;
      }
    }, 'Enter a valid Google Maps URL'),
  method: z.enum(['gps', 'manual']).nullable().default(null),
  accuracyMeters: z.number().min(0).max(100_000).nullable().default(null),
});

export const mediaItemSchema = z.object({
  id: uuidSchema,
  kind: z.enum(['photo', 'video']),
  storagePath: z.string().trim().min(10).max(400),
  originalFilename: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(3).max(80),
  fileSize: z.number().int().positive(),
  durationSec: z.number().min(0).max(MAX_VIDEO_DURATION_SEC).nullable().optional(),
  uploadedAt: z.string().trim().min(10).max(60),
}).superRefine((item, ctx) => {
  if (item.kind === 'photo') {
    if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(item.mimeType)) {
      ctx.addIssue({ code: 'custom', message: 'Photos must be JPG, PNG or WebP.' });
    }
    if (item.fileSize > MAX_IMAGE_BYTES) {
      ctx.addIssue({ code: 'custom', message: `Photo exceeds ${MAX_IMAGE_MB} MB.` });
    }
  } else {
    if (!(ALLOWED_VIDEO_TYPES as readonly string[]).includes(item.mimeType)) {
      ctx.addIssue({ code: 'custom', message: 'Video must be MP4, MOV or WebM.' });
    }
    if (item.fileSize > MAX_VIDEO_BYTES) {
      ctx.addIssue({ code: 'custom', message: `Video exceeds ${MAX_VIDEO_MB} MB.` });
    }
    if (item.durationSec !== undefined && item.durationSec !== null && item.durationSec > MAX_VIDEO_DURATION_SEC) {
      ctx.addIssue({ code: 'custom', message: `Video cannot exceed ${MAX_VIDEO_DURATION_SEC} seconds.` });
    }
  }
});

export const pgDetailsSchema = z
  .object({
    pgName: z.string().trim().min(1, 'Enter the PG name').max(150),
    pgCategory: z
      .enum(PG_CATEGORY_OPTIONS as [PgCategory, ...PgCategory[]], {
        message: 'Select who can stay at this PG',
      }),
    buildingName: z.string().trim().min(1, 'Enter the building or location name').max(150),
    address: safeShortText(600),
    location: locationSchema,
    commonFacilities: z.array(z.string().trim().min(1).max(80)).max(30),
    buildingPhotos: z
      .array(mediaItemSchema.refine((m) => m.kind === 'photo', 'Invalid building photo entry'))
      .max(MAX_BUILDING_PHOTOS, `Maximum ${MAX_BUILDING_PHOTOS} main building photos allowed`)
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasConfirmedCoords =
      data.location.latitude !== null &&
      data.location.longitude !== null &&
      data.location.method !== null;
    if (!hasConfirmedCoords && !data.address.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['address'],
        message: 'Detect and confirm the building location using GPS, or enter the address manually.',
      });
    }
  });

export type PgDetailsInput = z.infer<typeof pgDetailsSchema>;

export const pgDraftPatchSchema = pgDetailsSchema.extend({
  expectedVersion: z.number().int().positive(),
  status: z.enum(['draft', 'submitted']).optional(),
});

export const rentRangeSchema = z.enum(['6000-7000', '7000-8000', '8000-9000', '9000-10000', '10000-11000', 'manual']);

export const roomFacilitiesSchema = z.object({
  attachedWashroom: z.enum(['Yes', 'No']),
  ac: z.enum(['AC', 'No AC']).default('No AC'),
  tableAndChair: z.enum(['Available', 'Not Available']),
  bed: z.enum(['Available', 'Not Available']),
  almirah: z.enum(['Available', 'Not Available']),
  cooler: z.enum(['Available', 'Not Available']),
  fan: z.enum(['Available', 'Not Available']),
});

export const roomInputSchema = z.object({
  roomNumber: z.string().trim().min(1, 'Enter the room number').max(40),
  occupancy: z.enum(OCCUPANCY_OPTIONS as [string, ...string[]]),
  facilities: roomFacilitiesSchema,
  monthlyRent: z.object({
    range: rentRangeSchema,
    manualAmount: z.number().finite().positive('Enter a valid positive rent amount').max(1_000_000).nullable(),
    currency: z.literal('INR'),
  }).superRefine((rent, ctx) => {
    if (rent.range === 'manual' && (rent.manualAmount === null || rent.manualAmount <= 0)) {
      ctx.addIssue({ code: 'custom', path: ['manualAmount'], message: 'Enter a valid monthly rent in INR.' });
    }
  }),
  photos: z.array(mediaItemSchema.refine((m) => m.kind === 'photo', 'Invalid photo entry')).max(4, 'Maximum 4 photos allowed per room'),
  video: mediaItemSchema.refine((m) => m.kind === 'video', 'Invalid video entry').nullable(),
});

export type RoomInput = z.infer<typeof roomInputSchema>;

export const signUploadSchema = z
  .object({
    pgId: uuidSchema,
    editToken: z.string().trim().min(16).max(200),
    scope: z.enum(['room', 'building']).optional().default('room'),
    roomId: uuidSchema.optional(),
    kind: z.enum(['photo', 'video']),
    filename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(3).max(80),
    fileSize: z.number().int().positive(),
    durationSec: z.number().min(0).max(600).nullable().optional(),
    replacing: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.scope === 'room' && !data.roomId) {
      ctx.addIssue({ code: 'custom', path: ['roomId'], message: 'Room identifier is required.' });
    }
    if (data.scope === 'building' && data.kind !== 'photo') {
      ctx.addIssue({ code: 'custom', path: ['kind'], message: 'Only photographs are allowed for the main building.' });
    }
  });

export function validateImageFile(file: { name: string; type: string; size: number }): string | null {
  const lower = file.name.toLowerCase();
  if (file.type === 'image/heic' || file.type === 'image/heif' || lower.endsWith('.heic') || lower.endsWith('.heif')) {
    return 'HEIC photos are not supported. On iPhone choose JPEG/Most Compatible or select a JPG, PNG, or WebP photo.';
  }
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return `"${file.name}" must be JPG, PNG, or WebP.`;
  }
  if (file.size <= 0) return `"${file.name}" is empty.`;
  if (file.size > MAX_IMAGE_BYTES) {
    return `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB. Max allowed per photo is ${MAX_IMAGE_MB} MB.`;
  }
  return null;
}

export function validateVideoFile(file: { name: string; type: string; size: number }, durationSec?: number | null): string | null {
  if (!(ALLOWED_VIDEO_TYPES as readonly string[]).includes(file.type)) {
    return `"${file.name}" must be an MP4, MOV, or WebM video.`;
  }
  if (file.size <= 0) return `"${file.name}" is empty.`;
  if (file.size > MAX_VIDEO_BYTES) {
    return `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB. Max allowed per video is ${MAX_VIDEO_MB} MB.`;
  }
  if (typeof durationSec === 'number' && durationSec > MAX_VIDEO_DURATION_SEC) {
    return `Video duration is ${Math.ceil(durationSec)}s. Maximum allowed duration is ${MAX_VIDEO_DURATION_SEC} seconds (1 minute).`;
  }
  return null;
}

export function formatRent(rent: RentInfo): string {
  const labels: Record<RentInfo['range'], string> = {
    '6000-7000': '₹6,000 – ₹7,000 / month',
    '7000-8000': '₹7,000 – ₹8,000 / month',
    '8000-9000': '₹8,000 – ₹9,000 / month',
    '9000-10000': '₹9,000 – ₹10,000 / month',
    '10000-11000': '₹10,000 – ₹11,000 / month',
    manual: rent.manualAmount ? `₹${new Intl.NumberFormat('en-IN').format(rent.manualAmount)} / month` : 'Manual amount not set',
  };
  return labels[rent.range];
}

export function computePgProgress(pg: Pick<PgSubmission, 'pgName' | 'pgCategory' | 'buildingName' | 'address' | 'location' | 'commonFacilities' | 'rooms'> | Pick<PublicPgSubmission, 'pgName' | 'pgCategory' | 'buildingName' | 'address' | 'location' | 'commonFacilities' | 'rooms'>): number {
  const hasLocation = Boolean(
    pg.address.trim() || (pg.location.latitude !== null && pg.location.longitude !== null),
  );
  const hasPgInfo = Boolean(pg.pgName.trim() && pg.pgCategory && pg.buildingName.trim() && hasLocation);
  const hasFacilities = pg.commonFacilities.length > 0;
  const hasRooms = pg.rooms.length > 0;
  const hasRoomMedia = pg.rooms.some((r) => r.photos.length > 0);
  const done = [hasPgInfo, hasFacilities, hasRooms, hasRoomMedia].filter(Boolean).length;
  return Math.round((done / 4) * 100);
}
