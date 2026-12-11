import { afterEach, describe, expect, it } from 'vitest';
import {
  createAdminSessionToken,
  isAdminAuthConfigured,
  verifyAdminPassword,
  verifyAdminSessionToken,
} from '@/lib/admin-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  buildAllZipSpec,
  buildBuildingPhotosZipSpec,
  buildPgZipSpec,
  buildRoomZipSpec,
  csvCell,
  exportAllToJson,
  exportPgToJson,
  exportRoomToJson,
  formatBuildingPhotosCopyText,
  formatFullSummaryText,
  formatPgCopyText,
  pgDetailsCsv,
  roomsDetailsCsv,
} from '@/lib/services/collection-export';
import {
  computePgProgress,
  formatRent,
  pgDetailsSchema,
  roomInputSchema,
  signUploadSchema,
  uuidSchema,
  validateImageFile,
  validateVideoFile,
} from '@/lib/validations/collection';
import type { PublicPgSubmission } from '@/types/collection';

const SAMPLE_PG: PublicPgSubmission = {
  id: '11111111-1111-4111-8111-111111111111',
  pgName: 'Maa Jagdamba Girls PG',
  pgCategory: 'Girls PG',
  buildingName: 'Building A, Alpha 1',
  address: 'Plot 12, Alpha 1, Greater Noida, UP 201310',
  location: {
    latitude: 28.4744,
    longitude: 77.504,
    formattedAddress: 'Alpha 1, Greater Noida, UP',
    placeId: 'ChIJ123',
    googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=28.4744,77.504',
    method: 'gps',
    accuracyMeters: 12,
  },
  commonFacilities: ['Washing Machine', 'Wi-Fi', 'CCTV'],
  buildingPhotos: [
    {
      id: '55555555-5555-4555-8555-555555555555',
      kind: 'photo',
      storagePath: 'media/11111111-1111-4111-8111-111111111111/building/front.png',
      originalFilename: 'exterior-front.png',
      mimeType: 'image/png',
      fileSize: 512_000,
      uploadedAt: '2026-12-11T07:55:00.000Z',
    },
  ],
  rooms: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      roomNumber: '101',
      occupancy: 'Double Sharing',
      facilities: {
        attachedWashroom: 'Yes',
        ac: 'AC',
        tableAndChair: 'Available',
        bed: 'Available',
        almirah: 'Available',
        cooler: 'Not Available',
        fan: 'Available',
      },
      monthlyRent: { range: '8000-9000', manualAmount: null, currency: 'INR' },
      photos: [
        {
          id: '33333333-3333-4333-8333-333333333333',
          kind: 'photo',
          storagePath: 'media/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/a.jpg',
          originalFilename: 'front.jpg',
          mimeType: 'image/jpeg',
          fileSize: 245_000,
          uploadedAt: '2026-12-11T08:00:00.000Z',
        },
      ],
      video: {
        id: '44444444-4444-4444-8444-444444444444',
        kind: 'video',
        storagePath: 'media/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/tour.mp4',
        originalFilename: 'tour.mp4',
        mimeType: 'video/mp4',
        fileSize: 4_200_000,
        durationSec: 42,
        uploadedAt: '2026-12-11T08:01:00.000Z',
      },
      createdAt: '2026-12-11T08:00:00.000Z',
      updatedAt: '2026-12-11T08:01:00.000Z',
    },
  ],
  status: 'submitted',
  version: 2,
  createdAt: '2026-12-11T08:00:00.000Z',
  updatedAt: '2026-12-11T08:01:00.000Z',
  submittedAt: '2026-12-11T08:01:00.000Z',
};

describe('PG & Room validations', () => {
  it('accepts valid PG details, enforces mandatory pgCategory, allows GPS-only location, and rejects invalid inputs', () => {
    expect(
      pgDetailsSchema.safeParse({
        pgName: 'Maa Jagdamba PG',
        pgCategory: 'Boys PG',
        buildingName: 'Building A',
        address: 'Sector 62, Noida',
        location: { latitude: null, longitude: null, formattedAddress: '', placeId: '', googleMapsUrl: '', method: null, accuracyMeters: null },
        commonFacilities: ['Wi-Fi', 'Geyser'],
      }).success,
    ).toBe(true);

    // Missing pgCategory -> rejected
    expect(
      pgDetailsSchema.safeParse({
        pgName: 'Maa Jagdamba PG',
        buildingName: 'Building A',
        address: 'Sector 62, Noida',
        location: { latitude: null, longitude: null, formattedAddress: '', placeId: '', googleMapsUrl: '', method: null, accuracyMeters: null },
        commonFacilities: [],
      }).success,
    ).toBe(false);

    // Invalid pgCategory -> rejected
    expect(
      pgDetailsSchema.safeParse({
        pgName: 'Maa Jagdamba PG',
        pgCategory: 'Co-living',
        buildingName: 'Building A',
        address: 'Sector 62, Noida',
        location: { latitude: null, longitude: null, formattedAddress: '', placeId: '', googleMapsUrl: '', method: null, accuracyMeters: null },
        commonFacilities: [],
      }).success,
    ).toBe(false);

    // GPS confirmed without manually typing address
    expect(
      pgDetailsSchema.safeParse({
        pgName: 'Maa Jagdamba GPS PG',
        pgCategory: 'Both (Boys & Girls)',
        buildingName: 'Building B',
        address: '',
        location: {
          latitude: 28.4744,
          longitude: 77.504,
          formattedAddress: '',
          placeId: '',
          googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=28.4744,77.504',
          method: 'gps',
          accuracyMeters: 14,
        },
        commonFacilities: [],
      }).success,
    ).toBe(true);

    // Neither address nor confirmed GPS coordinates -> rejected
    expect(
      pgDetailsSchema.safeParse({
        pgName: 'Maa Jagdamba PG',
        pgCategory: 'Girls PG',
        buildingName: 'B',
        address: '',
        location: { latitude: null, longitude: null, formattedAddress: '', placeId: '', googleMapsUrl: '', method: null, accuracyMeters: null },
        commonFacilities: [],
      }).success,
    ).toBe(false);

    expect(
      pgDetailsSchema.safeParse({
        pgName: '',
        pgCategory: 'Boys PG',
        buildingName: 'B',
        address: 'Addr',
        location: { latitude: null, longitude: null, formattedAddress: '', placeId: '', googleMapsUrl: '', method: null, accuracyMeters: null },
        commonFacilities: [],
      }).success,
    ).toBe(false);

    expect(
      pgDetailsSchema.safeParse({
        pgName: 'PG',
        pgCategory: 'Girls PG',
        buildingName: 'B',
        address: 'Addr',
        location: { latitude: null, longitude: null, formattedAddress: '', placeId: '', googleMapsUrl: 'https://evil.example/maps', method: 'manual', accuracyMeters: null },
        commonFacilities: [],
      }).success,
    ).toBe(false);
  });

  it('validates room input including manual rent, max 4 photos, and video duration', () => {
    const baseRoom = {
      roomNumber: '101',
      occupancy: 'Double Sharing',
      facilities: {
        attachedWashroom: 'Yes',
        ac: 'No AC',
        tableAndChair: 'Available',
        bed: 'Available',
        almirah: 'Available',
        cooler: 'Not Available',
        fan: 'Available',
      },
      monthlyRent: { range: '7000-8000', manualAmount: null, currency: 'INR' as const },
      photos: [],
      video: null,
    };
    expect(roomInputSchema.safeParse(baseRoom).success).toBe(true);

    // Manual rent required & positive
    expect(
      roomInputSchema.safeParse({
        ...baseRoom,
        monthlyRent: { range: 'manual', manualAmount: null, currency: 'INR' },
      }).success,
    ).toBe(false);
    expect(
      roomInputSchema.safeParse({
        ...baseRoom,
        monthlyRent: { range: 'manual', manualAmount: -500, currency: 'INR' },
      }).success,
    ).toBe(false);
    expect(
      roomInputSchema.safeParse({
        ...baseRoom,
        monthlyRent: { range: 'manual', manualAmount: 12500, currency: 'INR' },
      }).success,
    ).toBe(true);

    expect(roomInputSchema.safeParse({ ...baseRoom, facilities: { ...baseRoom.facilities, ac: 'AC' } }).success).toBe(true);
    expect(roomInputSchema.safeParse({ ...baseRoom, facilities: { ...baseRoom.facilities, ac: 'InvalidAC' } }).success).toBe(false);

    // Max 4 photos
    const photo = SAMPLE_PG.rooms[0].photos[0];
    expect(roomInputSchema.safeParse({ ...baseRoom, photos: [photo, photo, photo, photo, photo] }).success).toBe(false);

    // Max 4 main building photos & building upload schema validation
    const buildingPhoto = SAMPLE_PG.buildingPhotos[0];
    expect(
      pgDetailsSchema.safeParse({
        pgName: 'Maa Jagdamba PG',
        pgCategory: 'Boys PG',
        buildingName: 'Building A',
        address: 'Sector 62, Noida',
        location: { latitude: null, longitude: null, formattedAddress: '', placeId: '', googleMapsUrl: '', method: null, accuracyMeters: null },
        commonFacilities: [],
        buildingPhotos: [buildingPhoto, buildingPhoto, buildingPhoto, buildingPhoto, buildingPhoto],
      }).success,
    ).toBe(false);

    expect(
      signUploadSchema.safeParse({
        pgId: SAMPLE_PG.id,
        editToken: 'abcdef1234567890abcd',
        scope: 'building',
        kind: 'photo',
        filename: 'exterior.jpg',
        mimeType: 'image/jpeg',
        fileSize: 1024,
      }).success,
    ).toBe(true);

    expect(
      signUploadSchema.safeParse({
        pgId: SAMPLE_PG.id,
        editToken: 'abcdef1234567890abcd',
        scope: 'building',
        kind: 'video',
        filename: 'exterior.mp4',
        mimeType: 'video/mp4',
        fileSize: 1024,
      }).success,
    ).toBe(false);
  });

  it('validates image and video file rules accurately', () => {
    expect(validateImageFile({ name: 'a.jpg', type: 'image/jpeg', size: 1024 })).toBeNull();
    expect(validateImageFile({ name: 'a.heic', type: 'image/heic', size: 1024 })).toContain('HEIC');
    expect(validateImageFile({ name: 'big.png', type: 'image/png', size: 16 * 1024 * 1024 })).toContain('Max allowed');

    expect(validateVideoFile({ name: 'tour.mp4', type: 'video/mp4', size: 5_000_000 }, 59)).toBeNull();
    expect(validateVideoFile({ name: 'long.mp4', type: 'video/mp4', size: 5_000_000 }, 65)).toContain('60 seconds');
    expect(validateVideoFile({ name: 'huge.mp4', type: 'video/mp4', size: 55 * 1024 * 1024 }, 30)).toContain('Max allowed');
    expect(validateVideoFile({ name: 'bad.avi', type: 'video/x-msvideo', size: 1000 }, 10)).toContain('MP4, MOV, or WebM');
  });

  it('computes progress and formats rent labels', () => {
    expect(computePgProgress(SAMPLE_PG)).toBe(100);
    expect(formatRent({ range: '8000-9000', manualAmount: null, currency: 'INR' })).toContain('₹8,000 – ₹9,000');
    expect(formatRent({ range: 'manual', manualAmount: 13500, currency: 'INR' })).toContain('13,500');
  });
});

describe('Admin export & copy formatting', () => {
  it('neutralises CSV formula cells and exports PG/room CSVs with location metadata', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    const pgCsv = pgDetailsCsv([SAMPLE_PG]);
    expect(pgCsv).toContain('Maa Jagdamba Girls PG');
    expect(pgCsv).toContain('pg_category');
    expect(pgCsv).toContain('Girls PG');
    expect(pgCsv).toContain('location_method');
    expect(pgCsv).toContain('gps');
    expect(pgCsv).toContain('12');
    expect(pgCsv).toContain('main_building_photo_count');
    expect(pgCsv).toContain('exterior-front.png');
    expect(roomsDetailsCsv([SAMPLE_PG])).toContain('Double Sharing');
    expect(roomsDetailsCsv([SAMPLE_PG])).not.toContain('exterior-front.png');
    expect(formatPgCopyText(SAMPLE_PG)).toContain('28.4744, 77.504');
    expect(formatPgCopyText(SAMPLE_PG)).toContain('GPS Accuracy: ±12 m');
    expect(formatPgCopyText(SAMPLE_PG)).toContain('Main Building Photos: 1 uploaded');
    expect(formatBuildingPhotosCopyText(SAMPLE_PG)).toContain('exterior-front.png');
    expect(formatFullSummaryText(SAMPLE_PG)).toContain('Room Number: 101');
    expect(formatFullSummaryText(SAMPLE_PG)).toContain('AC: AC');
    expect(roomsDetailsCsv([SAMPLE_PG])).toContain('AC');
    expect(JSON.parse(exportPgToJson(SAMPLE_PG)).buildingPhotos).toHaveLength(1);
    const allSummary = JSON.parse(exportAllToJson([SAMPLE_PG]));
    expect(allSummary.totalMainBuildingPhotographs).toBe(1);
    expect(allSummary.totalRoomPhotographs).toBe(1);
    expect(allSummary.totalPhotographs).toBe(2);
    expect(JSON.parse(exportRoomToJson(SAMPLE_PG, SAMPLE_PG.rooms[0])).room.roomNumber).toBe('101');
  });

  it('builds structured ZIP manifests for room, single PG, and all PGs', () => {
    const pgZip = buildPgZipSpec(SAMPLE_PG);
    expect(pgZip.textFiles.map((t) => t.path)).toContain('Building-Maa-Jagdamba-Girls-PG/Building-Details.json');
    expect(pgZip.textFiles.map((t) => t.path)).toContain('Building-Maa-Jagdamba-Girls-PG/Building-Details.csv');
    expect(pgZip.textFiles.map((t) => t.path)).toContain('Building-Maa-Jagdamba-Girls-PG/Room-101/Room-Details.json');
    expect(pgZip.mediaItems.map((m) => m.path)).toEqual([
      'Building-Maa-Jagdamba-Girls-PG/Main-Building-Photos/Photo-1.png',
      'Building-Maa-Jagdamba-Girls-PG/Room-101/Photo-1.jpg',
      'Building-Maa-Jagdamba-Girls-PG/Room-101/Room-Video.mp4',
    ]);

    const buildingPhotosZip = buildBuildingPhotosZipSpec(SAMPLE_PG);
    expect(buildingPhotosZip.mediaItems.map((m) => m.path)).toEqual(['Main-Building-Photos/Photo-1.png']);

    const roomZip = buildRoomZipSpec(SAMPLE_PG, SAMPLE_PG.rooms[0]);
    expect(roomZip.mediaItems.map((m) => m.path)).toEqual(['Room-101/Photo-1.jpg', 'Room-101/Room-Video.mp4']);

    const roomPhotosZip = buildRoomZipSpec(SAMPLE_PG, SAMPLE_PG.rooms[0], { photosOnly: true });
    expect(roomPhotosZip.mediaItems.map((m) => m.path)).toEqual(['Room-101/Photo-1.jpg']);

    const allZip = buildAllZipSpec([SAMPLE_PG]);
    expect(allZip.textFiles.some((t) => t.path === 'Maa-Jagdamba-PG-Collection/Complete-Collection-Summary.json')).toBe(true);
    expect(allZip.textFiles.some((t) => t.path === 'Maa-Jagdamba-PG-Collection/Building-01-Maa-Jagdamba-Girls-PG/Building-Details.json')).toBe(true);
    expect(
      allZip.mediaItems.map((m) => m.path),
    ).toContain('Maa-Jagdamba-PG-Collection/Building-01-Maa-Jagdamba-Girls-PG/Main-Building-Photos/Photo-1.png');
  });
});

describe('Admin authentication & rate limiter', () => {
  const prevPass = process.env.ADMIN_ACCESS_PASSWORD;
  const prevSecret = process.env.APP_SESSION_SECRET;

  afterEach(() => {
    if (prevPass === undefined) delete process.env.ADMIN_ACCESS_PASSWORD;
    else process.env.ADMIN_ACCESS_PASSWORD = prevPass;
    if (prevSecret === undefined) delete process.env.APP_SESSION_SECRET;
    else process.env.APP_SESSION_SECRET = prevSecret;
  });

  it('rejects admin auth when secrets are unconfigured or short and verifies valid HMAC sessions', () => {
    delete process.env.ADMIN_ACCESS_PASSWORD;
    delete process.env.APP_SESSION_SECRET;
    expect(isAdminAuthConfigured()).toBe(false);
    expect(verifyAdminPassword('anything')).toEqual({ ok: false, reason: 'unconfigured' });

    // Secret < 32 chars must be rejected
    process.env.ADMIN_ACCESS_PASSWORD = 'super-secret-admin-pass';
    process.env.APP_SESSION_SECRET = 'too-short-secret';
    expect(isAdminAuthConfigured()).toBe(false);

    process.env.APP_SESSION_SECRET = '0123456789abcdef0123456789abcdef';
    expect(isAdminAuthConfigured()).toBe(true);
    expect(verifyAdminPassword('wrong')).toEqual({ ok: false, reason: 'invalid' });
    expect(verifyAdminPassword('super-secret-admin-pass')).toEqual({ ok: true });

    const now = 1_700_000_000;
    const token = createAdminSessionToken(now);
    expect(verifyAdminSessionToken(token, now + 60)).toBe(true);
    expect(verifyAdminSessionToken(token, now + 13 * 3600)).toBe(false);
    expect(verifyAdminSessionToken(`${token}x`, now + 60)).toBe(false);
  });

  it('enforces sliding-window rate limits', () => {
    const key = `unit-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(false);
  });

  it('validates building UUIDs strictly to block invalid or path-traversal identifiers', () => {
    expect(uuidSchema.safeParse('11111111-1111-4111-8111-111111111111').success).toBe(true);
    expect(uuidSchema.safeParse('../submissions').success).toBe(false);
    expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
  });
});
