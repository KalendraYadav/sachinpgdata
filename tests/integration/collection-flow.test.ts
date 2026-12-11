/**
 * REAL-Supabase integration test for the PG Collection Portal.
 * Exercises private bucket `pg-collection`, manifest creation, capability-token isolation,
 * optimistic concurrency, signed photo & video uploads, room saving, admin listing, and ZIP manifest generation.
 *
 * Run:
 *   node --env-file=.env.local ./node_modules/vitest/vitest.mjs run --config vitest.integration.config.mts
 */
import { afterAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { COLLECTION_BUCKET } from '@/lib/constants';
import { buildPgZipSpec } from '@/lib/services/collection-export';
import {
  ConflictError,
  ForbiddenError,
  ValidationError,
  createPgManifest,
  createSignedMediaBatchUrls,
  createSignedUploadForBuilding,
  createSignedUploadForRoom,
  deletePgBuildingAdmin,
  deleteRoom,
  listAllSubmissionsAdmin,
  readPgManifest,
  signSubmissionMedia,
  stripSecretFields,
  updatePgDetails,
  upsertRoom,
} from '@/lib/services/collection-storage';

const URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
const SERVICE = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
const ANON = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim() || (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
const enabled = !!(URL && SERVICE);

// Minimal valid 1x1 PNG
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);
const FAKE_MP4 = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);

describe.skipIf(!enabled)('PG collection public-to-admin storage workflow on real Supabase', () => {
  const createdPgIds: string[] = [];
  const svc = enabled ? createClient(URL, SERVICE, { auth: { persistSession: false } }) : null;

  afterAll(async () => {
    if (!svc) return;
    for (const pgId of createdPgIds) {
      const m = await readPgManifest(pgId).catch(() => null);
      const paths: string[] = [`submissions/${pgId}.json`];
      if (m) {
        m.buildingPhotos?.forEach((p) => paths.push(p.storagePath));
        for (const r of m.rooms) {
          r.photos.forEach((p) => paths.push(p.storagePath));
          if (r.video) paths.push(r.video.storagePath);
        }
      }
      await svc.storage.from(COLLECTION_BUCKET).remove(paths).catch(() => undefined);
    }
  });

  it('creates PG, enforces token & version checks, uploads 4 photos + video, exports ZIP, and blocks anon access', async () => {
    const created = await createPgManifest({
      pgName: 'Maa Jagdamba Integration Test PG',
      pgCategory: 'Girls PG',
      buildingName: 'Building T1',
      address: '100 Test Avenue, Greater Noida',
      location: {
        latitude: 28.4744,
        longitude: 77.504,
        formattedAddress: 'Alpha 1, Greater Noida',
        placeId: 'test-place-id',
        googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=28.4744,77.504',
        method: 'gps',
        accuracyMeters: 15,
      },
      commonFacilities: ['Washing Machine', 'Wi-Fi', 'Power Backup'],
    });
    createdPgIds.push(created.pgId);
    expect(created.submission.version).toBe(1);

    // Private bucket verified
    const { data: bucket } = await svc!.storage.getBucket(COLLECTION_BUCKET);
    expect(bucket?.public).toBe(false);

    // Invalid edit token rejected
    await expect(
      updatePgDetails(created.pgId, 'wrong-token-value', {
        pgName: 'Hijacked',
        pgCategory: 'Boys PG',
        buildingName: 'X',
        address: 'Y',
        location: created.submission.location,
        commonFacilities: [],
        expectedVersion: 1,
      }),
    ).rejects.toThrow(ForbiddenError);

    // Valid update increments version; stale version fails
    const updatedPg = await updatePgDetails(created.pgId, created.editToken, {
      pgName: 'Maa Jagdamba Integration Test PG (Updated)',
      pgCategory: 'Both (Boys & Girls)',
      buildingName: 'Building T1',
      address: '100 Test Avenue, Greater Noida',
      location: created.submission.location,
      commonFacilities: ['Washing Machine', 'Wi-Fi', 'RO Water Purifier', 'Power Backup'],
      expectedVersion: 1,
    });
    expect(updatedPg.version).toBe(2);
    expect(updatedPg.pgCategory).toBe('Both (Boys & Girls)');

    await expect(
      updatePgDetails(created.pgId, created.editToken, {
        pgName: 'Stale',
        pgCategory: 'Boys PG',
        buildingName: 'X',
        address: 'Y',
        location: created.submission.location,
        commonFacilities: [],
        expectedVersion: 1,
      }),
    ).rejects.toThrow(ConflictError);

    // Upload 4 photos + 1 video for Room 101 via signed upload URLs
    const roomId = crypto.randomUUID();
    const uploadedPhotos = [];
    for (let i = 0; i < 4; i++) {
      const signed = await createSignedUploadForRoom({
        pgId: created.pgId,
        editToken: created.editToken,
        roomId,
        kind: 'photo',
        filename: `room-101-${i + 1}.png`,
        mimeType: 'image/png',
        fileSize: PNG.length,
      });
      const up = await svc!.storage
        .from(COLLECTION_BUCKET)
        .uploadToSignedUrl(signed.path, signed.token, new Blob([PNG], { type: 'image/png' }), {
          contentType: 'image/png',
        });
      expect(up.error).toBeNull();
      uploadedPhotos.push({
        id: signed.mediaId,
        kind: 'photo' as const,
        storagePath: signed.path,
        originalFilename: `room-101-${i + 1}.png`,
        mimeType: 'image/png',
        fileSize: PNG.length,
        uploadedAt: new Date().toISOString(),
      });
    }

    // Video > 60s rejected
    await expect(
      createSignedUploadForRoom({
        pgId: created.pgId,
        editToken: created.editToken,
        roomId,
        kind: 'video',
        filename: 'too-long.mp4',
        mimeType: 'video/mp4',
        fileSize: FAKE_MP4.length,
        durationSec: 65,
      }),
    ).rejects.toThrow(ValidationError);

    // Valid video <= 60s accepted
    const signedVid = await createSignedUploadForRoom({
      pgId: created.pgId,
      editToken: created.editToken,
      roomId,
      kind: 'video',
      filename: 'tour.mp4',
      mimeType: 'video/mp4',
      fileSize: FAKE_MP4.length,
      durationSec: 45,
    });
    const vidUp = await svc!.storage
      .from(COLLECTION_BUCKET)
      .uploadToSignedUrl(signedVid.path, signedVid.token, new Blob([FAKE_MP4], { type: 'video/mp4' }), {
        contentType: 'video/mp4',
      });
    expect(vidUp.error).toBeNull();

    // Save Room 101
    const { submission: withRoom } = await upsertRoom(created.pgId, created.editToken, roomId, {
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
      photos: uploadedPhotos,
      video: {
        id: signedVid.mediaId,
        kind: 'video',
        storagePath: signedVid.path,
        originalFilename: 'tour.mp4',
        mimeType: 'video/mp4',
        fileSize: FAKE_MP4.length,
        durationSec: 45,
        uploadedAt: new Date().toISOString(),
      },
    });
    expect(withRoom.rooms).toHaveLength(1);
    expect(withRoom.rooms[0].photos).toHaveLength(4);
    expect(withRoom.rooms[0].video?.durationSec).toBe(45);

    // 5th photo rejected when room already has 4 photos
    await expect(
      createSignedUploadForRoom({
        pgId: created.pgId,
        editToken: created.editToken,
        roomId,
        kind: 'photo',
        filename: 'extra.png',
        mimeType: 'image/png',
        fileSize: PNG.length,
      }),
    ).rejects.toThrow(ValidationError);

    // Reload persistence & signed URLs
    const reloaded = await readPgManifest(created.pgId);
    expect(reloaded).not.toBeNull();
    const withUrls = await signSubmissionMedia(stripSecretFields(reloaded!));
    expect(withUrls.rooms[0].photos.every((p) => Boolean(p.url))).toBe(true);
    expect(withUrls.rooms[0].video?.url).toBeTruthy();

    // Admin listing & ZIP export manifest
    const allAdmin = await listAllSubmissionsAdmin();
    expect(allAdmin.some((p) => p.id === created.pgId)).toBe(true);

    const zipSpec = buildPgZipSpec(stripSecretFields(reloaded!));
    const batch = await createSignedMediaBatchUrls(zipSpec.mediaItems);
    expect(batch.missing).toHaveLength(0);
    expect(batch.files).toHaveLength(5);

    // Anonymous client cannot list or download from private bucket
    if (ANON) {
      const anonClient = createClient(URL, ANON, { auth: { persistSession: false } });
      const anonList = await anonClient.storage.from(COLLECTION_BUCKET).list('submissions');
      expect(anonList.data ?? []).toHaveLength(0);
      const anonDl = await anonClient.storage.from(COLLECTION_BUCKET).download(`submissions/${created.pgId}.json`);
      expect(anonDl.error).not.toBeNull();
    }

    // Delete room cleans up media
    const afterDelete = await deleteRoom(created.pgId, created.editToken, roomId);
    expect(afterDelete.rooms).toHaveLength(0);
  });

  it('permanently deletes a building and all its storage media without affecting other buildings', async () => {
    const emptyLocation = {
      latitude: null,
      longitude: null,
      formattedAddress: '',
      placeId: '',
      googleMapsUrl: '',
      method: null,
      accuracyMeters: null,
    };

    const target = await createPgManifest({
      pgName: 'Maa Jagdamba Delete Test Building',
      pgCategory: 'Boys PG',
      buildingName: 'Block Delete-1',
      address: 'Delete Test Road, Greater Noida',
      location: emptyLocation,
      commonFacilities: ['Wi-Fi'],
    });
    createdPgIds.push(target.pgId);

    const survivor = await createPgManifest({
      pgName: 'Maa Jagdamba Survivor Building',
      pgCategory: 'Both (Boys & Girls)',
      buildingName: 'Block Keep-1',
      address: 'Survivor Road, Greater Noida',
      location: emptyLocation,
      commonFacilities: ['RO Water Purifier'],
    });
    createdPgIds.push(survivor.pgId);

    const roomId = crypto.randomUUID();
    const signedPhoto = await createSignedUploadForRoom({
      pgId: target.pgId,
      editToken: target.editToken,
      roomId,
      kind: 'photo',
      filename: 'del-photo.png',
      mimeType: 'image/png',
      fileSize: PNG.length,
    });
    await svc!.storage.from(COLLECTION_BUCKET).uploadToSignedUrl(
      signedPhoto.path,
      signedPhoto.token,
      new Blob([PNG], { type: 'image/png' }),
      { contentType: 'image/png' },
    );

    const signedVideo = await createSignedUploadForRoom({
      pgId: target.pgId,
      editToken: target.editToken,
      roomId,
      kind: 'video',
      filename: 'del-video.mp4',
      mimeType: 'video/mp4',
      fileSize: FAKE_MP4.length,
    });
    await svc!.storage.from(COLLECTION_BUCKET).uploadToSignedUrl(
      signedVideo.path,
      signedVideo.token,
      new Blob([FAKE_MP4], { type: 'video/mp4' }),
      { contentType: 'video/mp4' },
    );

    await upsertRoom(target.pgId, target.editToken, roomId, {
      roomNumber: 'D-101',
      occupancy: 'Single Sharing',
      facilities: {
        attachedWashroom: 'Yes',
        ac: 'No AC',
        tableAndChair: 'Available',
        bed: 'Available',
        almirah: 'Available',
        cooler: 'Not Available',
        fan: 'Available',
      },
      monthlyRent: { range: '9000-10000', manualAmount: null, currency: 'INR' },
      photos: [
        {
          id: signedPhoto.mediaId,
          kind: 'photo',
          storagePath: signedPhoto.path,
          originalFilename: 'del-photo.png',
          mimeType: 'image/png',
          fileSize: PNG.length,
          uploadedAt: new Date().toISOString(),
        },
      ],
      video: {
        id: signedVideo.mediaId,
        kind: 'video',
        storagePath: signedVideo.path,
        originalFilename: 'del-video.mp4',
        mimeType: 'video/mp4',
        fileSize: FAKE_MP4.length,
        durationSec: 20,
        uploadedAt: new Date().toISOString(),
      },
    });

    // Upload 4 main building photos cleanly and verify 5th is rejected
    const buildingPhotos = [];
    for (let i = 0; i < 4; i++) {
      const signed = await createSignedUploadForBuilding({
        pgId: target.pgId,
        editToken: target.editToken,
        filename: `building-${i + 1}.png`,
        mimeType: 'image/png',
        fileSize: PNG.length,
      });
      await svc!.storage
        .from(COLLECTION_BUCKET)
        .uploadToSignedUrl(signed.path, signed.token, new Blob([PNG], { type: 'image/png' }), {
          contentType: 'image/png',
        });
      buildingPhotos.push({
        id: signed.mediaId,
        kind: 'photo' as const,
        storagePath: signed.path,
        originalFilename: `building-${i + 1}.png`,
        mimeType: 'image/png',
        fileSize: PNG.length,
        uploadedAt: new Date().toISOString(),
      });
    }

    const withBuildingPhotos = await updatePgDetails(target.pgId, target.editToken, {
      pgName: 'Maa Jagdamba Delete Test Building',
      pgCategory: 'Boys PG',
      buildingName: 'Block Delete-1',
      address: 'Delete Test Road, Greater Noida',
      location: emptyLocation,
      commonFacilities: ['Wi-Fi'],
      buildingPhotos,
      expectedVersion: 2,
    });
    expect(withBuildingPhotos.buildingPhotos).toHaveLength(4);
    expect(withBuildingPhotos.rooms).toHaveLength(1);
    const signedFull = await signSubmissionMedia(withBuildingPhotos);
    expect(signedFull.buildingPhotos.every((p) => Boolean(p.url))).toBe(true);
    const zipWithBuilding = buildPgZipSpec(withBuildingPhotos);
    expect(zipWithBuilding.mediaItems.some((m) => m.path === 'Building-Maa-Jagdamba-Delete-Test-Building/Main-Building-Photos/Photo-1.png')).toBe(true);

    // 5th main building photo rejected once 4 are saved
    await expect(
      createSignedUploadForBuilding({
        pgId: target.pgId,
        editToken: target.editToken,
        filename: 'building-5.png',
        mimeType: 'image/png',
        fileSize: PNG.length,
      }),
    ).rejects.toThrow(ValidationError);

    // Also place an unreferenced orphan file under the target building's media folder
    const orphanPath = `media/${target.pgId}/${roomId}/orphan.png`;
    await svc!.storage.from(COLLECTION_BUCKET).upload(orphanPath, PNG, { contentType: 'image/png' });

    // Wrong confirmation name must reject and leave everything intact
    await expect(deletePgBuildingAdmin(target.pgId, 'Wrong Name')).rejects.toThrow(ValidationError);
    expect(await readPgManifest(target.pgId)).not.toBeNull();

    // Exact confirmation name removes manifest + 4 building photos + room photo + video + orphan file
    const result = await deletePgBuildingAdmin(target.pgId, 'Maa Jagdamba Delete Test Building');
    expect(result.deletedMediaCount).toBe(7);

    expect(await readPgManifest(target.pgId)).toBeNull();
    const mediaFolderAfter = await svc!.storage.from(COLLECTION_BUCKET).list(`media/${target.pgId}`);
    expect(mediaFolderAfter.data ?? []).toHaveLength(0);
    const buildingFolderAfter = await svc!.storage.from(COLLECTION_BUCKET).list(`media/${target.pgId}/building`);
    expect(buildingFolderAfter.data ?? []).toHaveLength(0);
    const roomFolderAfter = await svc!.storage.from(COLLECTION_BUCKET).list(`media/${target.pgId}/${roomId}`);
    expect(roomFolderAfter.data ?? []).toHaveLength(0);

    // Survivor building remains completely intact
    const survivorAfter = await readPgManifest(survivor.pgId);
    expect(survivorAfter).not.toBeNull();
    expect(survivorAfter?.pgName).toBe('Maa Jagdamba Survivor Building');
  });
});
