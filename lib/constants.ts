import type { OccupancyType, PgCategory, RentRangeKey } from '@/types/collection';

export const PG_CATEGORY_OPTIONS: readonly PgCategory[] = [
  'Boys PG',
  'Girls PG',
  'Both (Boys & Girls)',
] as const;

export const COLLECTION_BUCKET = 'pg-collection';

export const MAX_IMAGE_MB = Number(process.env.NEXT_PUBLIC_MAX_IMAGE_MB ?? 15) || 15;
export const MAX_IMAGE_BYTES = MAX_IMAGE_MB * 1024 * 1024;

// Supabase Free plan per-object Storage limit is 50 MiB (52,428,800 bytes).
export const MAX_VIDEO_MB = Math.min(Number(process.env.NEXT_PUBLIC_MAX_VIDEO_MB ?? 50) || 50, 50);
export const MAX_VIDEO_BYTES = MAX_VIDEO_MB * 1024 * 1024;
export const MAX_VIDEO_DURATION_SEC = 60;

export const MAX_BUILDING_PHOTOS = 4;
export const MAX_ROOM_PHOTOS = 4;
export const SIGNED_URL_TTL = 60 * 60; // 1 hour

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;

export const COMMON_FACILITY_DEFAULTS = [
  'Washing Machine',
  'Refrigerator / Fridge',
  'Wi-Fi',
  'RO Water Purifier',
] as const;

export const OCCUPANCY_OPTIONS: readonly OccupancyType[] = [
  'Single Sharing',
  'Double Sharing',
  'Triple Sharing',
] as const;

export const RENT_RANGE_OPTIONS: readonly { value: RentRangeKey; label: string }[] = [
  { value: '6000-7000', label: '₹6,000 – ₹7,000' },
  { value: '7000-8000', label: '₹7,000 – ₹8,000' },
  { value: '8000-9000', label: '₹8,000 – ₹9,000' },
  { value: '9000-10000', label: '₹9,000 – ₹10,000' },
  { value: '10000-11000', label: '₹10,000 – ₹11,000' },
  { value: 'manual', label: 'Enter Manually' },
] as const;

export const ROOM_FACILITY_LABELS = [
  { key: 'attachedWashroom', label: 'Attached Washroom', yesLabel: 'Yes', noLabel: 'No' },
  { key: 'ac', label: 'AC', yesLabel: 'AC', noLabel: 'No AC' },
  { key: 'tableAndChair', label: 'Table and Chair', yesLabel: 'Available', noLabel: 'Not Available' },
  { key: 'bed', label: 'Bed', yesLabel: 'Available', noLabel: 'Not Available' },
  { key: 'almirah', label: 'Almirah', yesLabel: 'Available', noLabel: 'Not Available' },
  { key: 'cooler', label: 'Cooler', yesLabel: 'Available', noLabel: 'Not Available' },
  { key: 'fan', label: 'Fan', yesLabel: 'Available', noLabel: 'Not Available' },
] as const;
