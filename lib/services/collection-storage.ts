import 'server-only';
import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ALLOWED_IMAGE_TYPES,
  ALLOWED_VIDEO_TYPES,
  COLLECTION_BUCKET,
  MAX_BUILDING_PHOTOS,
  MAX_IMAGE_BYTES,
  MAX_ROOM_PHOTOS,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_DURATION_SEC,
  SIGNED_URL_TTL,
} from '@/lib/constants';
import { createAdminClient } from '@/lib/supabase/admin';
import { MIME_EXT } from '@/lib/utils';
import { computePgProgress, type PgDetailsInput, type RoomInput } from '@/lib/validations/collection';
import type {
  PgCardSummary,
  PgRoom,
  PgRoomWithUrls,
  PgSubmission,
  PublicPgSubmission,
  PublicPgWithUrls,
  RoomMediaItem,
  RoomMediaWithUrl,
} from '@/types/collection';

const SUBMISSIONS_PREFIX = 'submissions';
const MEDIA_PREFIX = 'media';

const locks = new Map<string, Promise<unknown>>();
let bucketReadyPromise: Promise<void> | null = null;

async function withPgLock<T>(pgId: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(pgId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  locks.set(pgId, next);
  try {
    return await next;
  } finally {
    if (locks.get(pgId) === next) locks.delete(pgId);
  }
}

export function requireAdminStorage(): SupabaseClient {
  const client = createAdminClient();
  if (!client) {
    throw new Error('Supabase Storage is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  return client;
}

export async function ensureCollectionBucket(): Promise<void> {
  if (!bucketReadyPromise) {
    bucketReadyPromise = (async () => {
      const sb = requireAdminStorage();
      const allowedMimeTypes = ['application/json', ...ALLOWED_IMAGE_TYPES, ...ALLOWED_VIDEO_TYPES];
      const { data } = await sb.storage.getBucket(COLLECTION_BUCKET);
      if (data) {
        if (!data.allowed_mime_types?.includes('application/json')) {
          const { error: updErr } = await sb.storage.updateBucket(COLLECTION_BUCKET, {
            public: false,
            fileSizeLimit: MAX_VIDEO_BYTES,
            allowedMimeTypes,
          });
          if (updErr) throw new Error(`Could not update bucket "${COLLECTION_BUCKET}": ${updErr.message}`);
        }
        return;
      }
      const { error } = await sb.storage.createBucket(COLLECTION_BUCKET, {
        public: false,
        fileSizeLimit: MAX_VIDEO_BYTES,
        allowedMimeTypes,
      });
      if (error && !/already exists/i.test(error.message)) {
        throw new Error(`Could not initialize private bucket "${COLLECTION_BUCKET}": ${error.message}`);
      }
    })().catch((err) => {
      bucketReadyPromise = null;
      throw err;
    });
  }
  return bucketReadyPromise;
}

export function hashEditToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function verifyEditToken(manifest: PgSubmission, candidate: string): boolean {
  if (!candidate || !manifest.editTokenHash) return false;
  const candidateHash = hashEditToken(candidate);
  const a = Buffer.from(candidateHash, 'utf8');
  const b = Buffer.from(manifest.editTokenHash, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function stripSecretFields(pg: PgSubmission): PublicPgSubmission {
  const { editTokenHash: _ignored, ...rest } = pg;
  void _ignored;
  return rest;
}

export function toCardSummary(pg: PgSubmission | PublicPgSubmission): PgCardSummary {
  const buildingPhotoCount = pg.buildingPhotos?.length ?? 0;
  const photoCount = pg.rooms.reduce((sum, r) => sum + r.photos.length, 0);
  const videoCount = pg.rooms.reduce((sum, r) => sum + (r.video ? 1 : 0), 0);
  return {
    id: pg.id,
    pgName: pg.pgName,
    pgCategory: pg.pgCategory ?? null,
    buildingName: pg.buildingName,
    address: pg.address,
    buildingPhotoCount,
    roomCount: pg.rooms.length,
    photoCount,
    videoCount,
    status: pg.status,
    progressPercent: computePgProgress(pg),
    updatedAt: pg.updatedAt,
    submittedAt: pg.submittedAt,
  };
}

function manifestPath(pgId: string): string {
  return `${SUBMISSIONS_PREFIX}/${pgId}.json`;
}

async function writeManifest(sb: SupabaseClient, pg: PgSubmission, upsert: boolean): Promise<void> {
  const body = JSON.stringify(pg, null, 2);
  const { error } = await sb.storage
    .from(COLLECTION_BUCKET)
    .upload(manifestPath(pg.id), Buffer.from(body, 'utf8'), {
      contentType: 'application/json',
      upsert,
      cacheControl: '0',
    });
  if (error) throw new Error(`Failed to persist PG manifest: ${error.message}`);
}

export async function readPgManifest(pgId: string): Promise<PgSubmission | null> {
  await ensureCollectionBucket();
  const sb = requireAdminStorage();
  const { data, error } = await sb.storage.from(COLLECTION_BUCKET).download(manifestPath(pgId));
  if (error || !data) return null;
  const text = await data.text();
  const parsed = JSON.parse(text) as Partial<PgSubmission>;
  return {
    ...parsed,
    commonFacilities: Array.isArray(parsed.commonFacilities) ? parsed.commonFacilities : [],
    buildingPhotos: Array.isArray(parsed.buildingPhotos) ? parsed.buildingPhotos : [],
    rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
  } as PgSubmission;
}

export async function createPgManifest(input: PgDetailsInput): Promise<{
  pgId: string;
  editToken: string;
  submission: PublicPgSubmission;
}> {
  await ensureCollectionBucket();
  const sb = requireAdminStorage();
  const pgId = crypto.randomUUID();
  const editToken = crypto.randomBytes(24).toString('base64url');
  const now = new Date().toISOString();

  const manifest: PgSubmission = {
    id: pgId,
    pgName: input.pgName,
    pgCategory: input.pgCategory,
    buildingName: input.buildingName,
    address: input.address,
    location: input.location,
    commonFacilities: [...new Set(input.commonFacilities.map((f) => f.trim()).filter(Boolean))],
    buildingPhotos: [],
    rooms: [],
    status: 'draft',
    version: 1,
    editTokenHash: hashEditToken(editToken),
    createdAt: now,
    updatedAt: now,
    submittedAt: null,
  };

  await writeManifest(sb, manifest, false);
  return { pgId, editToken, submission: stripSecretFields(manifest) };
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class ForbiddenError extends Error {
  constructor(message = 'Invalid or missing resume link token.') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(message = 'PG building not found.') {
    super(message);
    this.name = 'NotFoundError';
  }
}

export async function updatePgDetails(
  pgId: string,
  editToken: string,
  patch: PgDetailsInput & { expectedVersion: number; status?: 'draft' | 'submitted' },
): Promise<PublicPgSubmission> {
  return withPgLock(pgId, async () => {
    const current = await readPgManifest(pgId);
    if (!current) throw new ForbiddenError('PG submission not found.');
    if (!verifyEditToken(current, editToken)) throw new ForbiddenError();
    if (current.version !== patch.expectedVersion) {
      throw new ConflictError('Newer changes were saved in another tab or window. Reload to see the latest version.');
    }

    const now = new Date().toISOString();
    const nextStatus = patch.status ?? current.status;
    if (nextStatus === 'submitted' && current.rooms.length === 0) {
      throw new ValidationError('Add at least one room before marking the PG as submitted.');
    }

    const sb = requireAdminStorage();
    let nextBuildingPhotos = current.buildingPhotos ?? [];
    if (patch.buildingPhotos !== undefined) {
      const buildingPrefix = `${MEDIA_PREFIX}/${pgId}/building/`;
      for (const photo of patch.buildingPhotos) {
        if (!photo.storagePath.startsWith(buildingPrefix) || photo.storagePath.includes('..')) {
          throw new ValidationError('Building photo path does not belong to this PG building.');
        }
      }
      if (patch.buildingPhotos.length > 0) {
        const { data: stored, error: listErr } = await sb.storage
          .from(COLLECTION_BUCKET)
          .list(`${MEDIA_PREFIX}/${pgId}/building`, { limit: 100 });
        if (listErr) throw new Error(`Could not verify uploaded building photos: ${listErr.message}`);
        const existingNames = new Set((stored ?? []).map((f) => `${buildingPrefix}${f.name}`));
        for (const photo of patch.buildingPhotos) {
          if (!existingNames.has(photo.storagePath)) {
            throw new ValidationError(
              `Uploaded building photo "${photo.originalFilename}" was not found in storage. Please upload it again.`,
            );
          }
        }
      }
      const nextPaths = new Set(patch.buildingPhotos.map((p) => p.storagePath));
      const removedPaths = nextBuildingPhotos.map((p) => p.storagePath).filter((p) => !nextPaths.has(p));
      if (removedPaths.length > 0) {
        await sb.storage.from(COLLECTION_BUCKET).remove(removedPaths).catch(() => undefined);
      }
      nextBuildingPhotos = patch.buildingPhotos;
    }

    const updated: PgSubmission = {
      ...current,
      pgName: patch.pgName,
      pgCategory: patch.pgCategory,
      buildingName: patch.buildingName,
      address: patch.address,
      location: patch.location,
      commonFacilities: [...new Set(patch.commonFacilities.map((f) => f.trim()).filter(Boolean))],
      buildingPhotos: nextBuildingPhotos,
      status: nextStatus,
      submittedAt: nextStatus === 'submitted' ? current.submittedAt ?? now : current.submittedAt,
      version: current.version + 1,
      updatedAt: now,
    };

    await writeManifest(sb, updated, true);
    return stripSecretFields(updated);
  });
}

function validateUploadInputs(params: {
  kind: 'photo' | 'video';
  mimeType: string;
  fileSize: number;
  durationSec?: number | null;
}): string {
  const ext = MIME_EXT[params.mimeType];
  if (!ext) {
    throw new ValidationError(
      params.kind === 'photo' ? 'Photos must be JPG, PNG, or WebP.' : 'Video must be MP4, MOV, or WebM.',
    );
  }
  if (params.kind === 'photo') {
    if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(params.mimeType)) {
      throw new ValidationError('Photos must be JPG, PNG, or WebP.');
    }
    if (params.fileSize > MAX_IMAGE_BYTES) {
      throw new ValidationError(`Photo exceeds maximum allowed size (${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB).`);
    }
  } else {
    if (!(ALLOWED_VIDEO_TYPES as readonly string[]).includes(params.mimeType)) {
      throw new ValidationError('Video must be MP4, MOV, or WebM.');
    }
    if (params.fileSize > MAX_VIDEO_BYTES) {
      throw new ValidationError(`Video exceeds maximum allowed size (${Math.round(MAX_VIDEO_BYTES / 1024 / 1024)} MB).`);
    }
    if (typeof params.durationSec === 'number' && params.durationSec > MAX_VIDEO_DURATION_SEC) {
      throw new ValidationError(`Video duration cannot exceed ${MAX_VIDEO_DURATION_SEC} seconds.`);
    }
  }
  return ext;
}

async function issueSignedUpload(
  sb: SupabaseClient,
  objectPath: string,
  mediaId: string,
): Promise<{ signedUrl: string; token: string; path: string; mediaId: string }> {
  const { data, error } = await sb.storage.from(COLLECTION_BUCKET).createSignedUploadUrl(objectPath);
  if (error || !data) {
    throw new Error(`Could not prepare upload URL: ${error?.message ?? 'unknown error'}`);
  }
  return { signedUrl: data.signedUrl, token: data.token, path: data.path, mediaId };
}

export async function createSignedUploadForBuilding(params: {
  pgId: string;
  editToken: string;
  filename: string;
  mimeType: string;
  fileSize: number;
  replacing?: boolean;
}): Promise<{ signedUrl: string; token: string; path: string; mediaId: string }> {
  await ensureCollectionBucket();
  const manifest = await readPgManifest(params.pgId);
  if (!manifest) throw new ForbiddenError('PG submission not found.');
  if (!verifyEditToken(manifest, params.editToken)) throw new ForbiddenError();

  const ext = validateUploadInputs({
    kind: 'photo',
    mimeType: params.mimeType,
    fileSize: params.fileSize,
  });

  if ((manifest.buildingPhotos?.length ?? 0) >= MAX_BUILDING_PHOTOS && !params.replacing) {
    throw new ValidationError(`Maximum ${MAX_BUILDING_PHOTOS} main building photos allowed.`);
  }

  const mediaId = crypto.randomUUID();
  const objectPath = `${MEDIA_PREFIX}/${params.pgId}/building/${mediaId}.${ext}`;
  return issueSignedUpload(requireAdminStorage(), objectPath, mediaId);
}

export async function createSignedUploadForRoom(params: {
  pgId: string;
  editToken: string;
  roomId: string;
  kind: 'photo' | 'video';
  filename: string;
  mimeType: string;
  fileSize: number;
  durationSec?: number | null;
  replacing?: boolean;
}): Promise<{ signedUrl: string; token: string; path: string; mediaId: string }> {
  await ensureCollectionBucket();
  const manifest = await readPgManifest(params.pgId);
  if (!manifest) throw new ForbiddenError('PG submission not found.');
  if (!verifyEditToken(manifest, params.editToken)) throw new ForbiddenError();

  const ext = validateUploadInputs({
    kind: params.kind,
    mimeType: params.mimeType,
    fileSize: params.fileSize,
    durationSec: params.durationSec,
  });
  if (params.kind === 'photo') {
    const existingRoom = manifest.rooms.find((r) => r.id === params.roomId);
    if (existingRoom && existingRoom.photos.length >= MAX_ROOM_PHOTOS && !params.replacing) {
      throw new ValidationError(`Maximum ${MAX_ROOM_PHOTOS} photos allowed per room.`);
    }
  }

  const mediaId = crypto.randomUUID();
  const objectPath = `${MEDIA_PREFIX}/${params.pgId}/${params.roomId}/${mediaId}.${ext}`;
  return issueSignedUpload(requireAdminStorage(), objectPath, mediaId);
}

export async function upsertRoom(
  pgId: string,
  editToken: string,
  roomId: string,
  input: RoomInput,
): Promise<{ submission: PublicPgSubmission; room: PgRoom }> {
  return withPgLock(pgId, async () => {
    const current = await readPgManifest(pgId);
    if (!current) throw new ForbiddenError('PG submission not found.');
    if (!verifyEditToken(current, editToken)) throw new ForbiddenError();

    const normalizedNum = input.roomNumber.trim().toLowerCase();
    const duplicate = current.rooms.find(
      (r) => r.id !== roomId && r.roomNumber.trim().toLowerCase() === normalizedNum,
    );
    if (duplicate) {
      throw new ValidationError(`Room ${input.roomNumber} already exists in this PG.`);
    }

    const expectedPrefix = `${MEDIA_PREFIX}/${pgId}/${roomId}/`;
    const allMedia: RoomMediaItem[] = [...input.photos, ...(input.video ? [input.video] : [])];
    for (const m of allMedia) {
      if (!m.storagePath.startsWith(expectedPrefix) || m.storagePath.includes('..')) {
        throw new ValidationError('Media path does not belong to this PG and room.');
      }
    }

    const sb = requireAdminStorage();
    if (allMedia.length > 0) {
      const { data: stored, error: listErr } = await sb.storage
        .from(COLLECTION_BUCKET)
        .list(`${MEDIA_PREFIX}/${pgId}/${roomId}`, { limit: 100 });
      if (listErr) throw new Error(`Could not verify uploaded files: ${listErr.message}`);
      const existingNames = new Set((stored ?? []).map((f) => `${expectedPrefix}${f.name}`));
      for (const m of allMedia) {
        if (!existingNames.has(m.storagePath)) {
          throw new ValidationError(`Uploaded file "${m.originalFilename}" was not found in storage. Please upload it again.`);
        }
      }
    }

    const now = new Date().toISOString();
    const existing = current.rooms.find((r) => r.id === roomId);
    const nextRoom: PgRoom = {
      id: roomId,
      roomNumber: input.roomNumber.trim(),
      occupancy: input.occupancy as PgRoom['occupancy'],
      facilities: input.facilities,
      monthlyRent: input.monthlyRent,
      photos: input.photos,
      video: input.video,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    // Remove any media objects that were removed/replaced from this room
    if (existing) {
      const nextPaths = new Set(allMedia.map((m) => m.storagePath));
      const oldPaths = [
        ...existing.photos.map((p) => p.storagePath),
        ...(existing.video ? [existing.video.storagePath] : []),
      ].filter((p) => !nextPaths.has(p));
      if (oldPaths.length > 0) {
        await sb.storage.from(COLLECTION_BUCKET).remove(oldPaths).catch(() => undefined);
      }
    }

    const rooms = existing
      ? current.rooms.map((r) => (r.id === roomId ? nextRoom : r))
      : [...current.rooms, nextRoom];

    const updated: PgSubmission = {
      ...current,
      rooms,
      version: current.version + 1,
      updatedAt: now,
    };

    await writeManifest(sb, updated, true);
    return { submission: stripSecretFields(updated), room: nextRoom };
  });
}

export async function deleteRoom(pgId: string, editToken: string, roomId: string): Promise<PublicPgSubmission> {
  return withPgLock(pgId, async () => {
    const current = await readPgManifest(pgId);
    if (!current) throw new ForbiddenError('PG submission not found.');
    if (!verifyEditToken(current, editToken)) throw new ForbiddenError();

    const target = current.rooms.find((r) => r.id === roomId);
    if (!target) throw new ValidationError('Room not found.');

    const paths = [
      ...target.photos.map((p) => p.storagePath),
      ...(target.video ? [target.video.storagePath] : []),
    ];
    const sb = requireAdminStorage();
    if (paths.length > 0) {
      await sb.storage.from(COLLECTION_BUCKET).remove(paths).catch(() => undefined);
    }

    const updated: PgSubmission = {
      ...current,
      rooms: current.rooms.filter((r) => r.id !== roomId),
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
    };
    await writeManifest(sb, updated, true);
    return stripSecretFields(updated);
  });
}

export async function signSubmissionMedia(pg: PublicPgSubmission): Promise<PublicPgWithUrls> {
  const sb = requireAdminStorage();
  const paths: string[] = [];
  const buildingPhotos = pg.buildingPhotos ?? [];
  buildingPhotos.forEach((p) => paths.push(p.storagePath));
  for (const r of pg.rooms) {
    r.photos.forEach((p) => paths.push(p.storagePath));
    if (r.video) paths.push(r.video.storagePath);
  }

  const urlMap = new Map<string, string>();
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    const { data } = await sb.storage.from(COLLECTION_BUCKET).createSignedUrls(chunk, SIGNED_URL_TTL);
    (data ?? []).forEach((d) => {
      if (d.path && d.signedUrl) urlMap.set(d.path, d.signedUrl);
    });
  }

  const signedBuildingPhotos: RoomMediaWithUrl[] = buildingPhotos.map((p) => ({
    ...p,
    url: urlMap.get(p.storagePath) ?? null,
  }));

  const rooms: PgRoomWithUrls[] = pg.rooms.map((r) => ({
    ...r,
    photos: r.photos.map((p): RoomMediaWithUrl => ({ ...p, url: urlMap.get(p.storagePath) ?? null })),
    video: r.video ? { ...r.video, url: urlMap.get(r.video.storagePath) ?? null } : null,
  }));

  return { ...pg, buildingPhotos: signedBuildingPhotos, rooms };
}

export async function listAllSubmissionsAdmin(): Promise<PublicPgSubmission[]> {
  await ensureCollectionBucket();
  const sb = requireAdminStorage();
  const files: string[] = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const { data, error } = await sb.storage
      .from(COLLECTION_BUCKET)
      .list(SUBMISSIONS_PREFIX, { limit, offset, sortBy: { column: 'updated_at', order: 'desc' } });
    if (error) throw new Error(`Could not list submissions: ${error.message}`);
    const batch = (data ?? []).filter((f) => f.name.endsWith('.json')).map((f) => f.name.replace(/\.json$/, ''));
    files.push(...batch);
    if ((data ?? []).length < limit) break;
    offset += limit;
  }

  const loaded = await Promise.all(files.map((id) => readPgManifest(id)));
  return loaded
    .filter((x): x is PgSubmission => x !== null)
    .map(stripSecretFields)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function createSignedMediaDownloadUrl(storagePath: string, filename: string): Promise<string | null> {
  if (!storagePath.startsWith(`${MEDIA_PREFIX}/`) || storagePath.includes('..')) return null;
  const sb = requireAdminStorage();
  const { data } = await sb.storage.from(COLLECTION_BUCKET).createSignedUrl(storagePath, 120, { download: filename });
  return data?.signedUrl ?? null;
}

export async function createSignedMediaBatchUrls(
  items: { path: string; storagePath: string; size: number }[],
): Promise<{ files: { path: string; url: string; size: number }[]; missing: string[] }> {
  const sb = requireAdminStorage();
  const files: { path: string; url: string; size: number }[] = [];
  const missing: string[] = [];

  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100);
    const { data } = await sb.storage
      .from(COLLECTION_BUCKET)
      .createSignedUrls(
        chunk.map((c) => c.storagePath),
        SIGNED_URL_TTL,
      );
    const urls = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
    for (const item of chunk) {
      const url = urls.get(item.storagePath);
      if (url) files.push({ path: item.path, url, size: item.size });
      else missing.push(item.storagePath);
    }
  }
  return { files, missing };
}

async function listAllObjectsInPrefix(sb: SupabaseClient, prefix: string, depth = 0): Promise<string[]> {
  const paths: string[] = [];
  let offset = 0;
  const limit = 1000;
  while (true) {
    const { data, error } = await sb.storage.from(COLLECTION_BUCKET).list(prefix, { limit, offset });
    if (error) throw new Error(`Could not list storage objects under "${prefix}": ${error.message}`);
    const entries = data ?? [];
    for (const item of entries) {
      if (!item.name || item.name === '.emptyFolderPlaceholder') continue;
      const full = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        if (depth < 5) {
          paths.push(...(await listAllObjectsInPrefix(sb, full, depth + 1)));
        }
      } else {
        paths.push(full);
      }
    }
    if (entries.length < limit) break;
    offset += limit;
  }
  return paths;
}

/**
 * Permanently deletes a PG building: all media objects under `media/<pgId>/` first
 * (verifying none remain), and only then deletes `submissions/<pgId>.json`.
 */
export async function deletePgBuildingAdmin(
  pgId: string,
  confirmName: string,
): Promise<{ deletedMediaCount: number }> {
  return withPgLock(pgId, async () => {
    await ensureCollectionBucket();
    const manifest = await readPgManifest(pgId);
    if (!manifest) throw new NotFoundError('PG building not found.');

    if (confirmName.trim() !== manifest.pgName.trim()) {
      throw new ValidationError('Entered building name does not match the PG name.');
    }

    const sb = requireAdminStorage();
    const buildingMediaPrefix = `${MEDIA_PREFIX}/${pgId}/`;
    const listedPaths = await listAllObjectsInPrefix(sb, `${MEDIA_PREFIX}/${pgId}`);

    const candidatePaths = new Set<string>();
    for (const p of listedPaths) {
      if (p.startsWith(buildingMediaPrefix) && !p.includes('..')) candidatePaths.add(p);
    }
    for (const photo of manifest.buildingPhotos ?? []) {
      if (photo.storagePath.startsWith(buildingMediaPrefix) && !photo.storagePath.includes('..')) {
        candidatePaths.add(photo.storagePath);
      }
    }
    for (const room of manifest.rooms) {
      for (const photo of room.photos) {
        if (photo.storagePath.startsWith(buildingMediaPrefix) && !photo.storagePath.includes('..')) {
          candidatePaths.add(photo.storagePath);
        }
      }
      if (
        room.video &&
        room.video.storagePath.startsWith(buildingMediaPrefix) &&
        !room.video.storagePath.includes('..')
      ) {
        candidatePaths.add(room.video.storagePath);
      }
    }

    const allMediaPaths = [...candidatePaths];
    for (let i = 0; i < allMediaPaths.length; i += 100) {
      const chunk = allMediaPaths.slice(i, i + 100);
      const { error: rmErr } = await sb.storage.from(COLLECTION_BUCKET).remove(chunk);
      if (rmErr) {
        throw new Error(`Failed to delete building media from storage: ${rmErr.message}`);
      }
    }

    // Verify no orphaned media objects remain for this building before removing the manifest
    const remaining = await listAllObjectsInPrefix(sb, `${MEDIA_PREFIX}/${pgId}`);
    if (remaining.length > 0) {
      throw new Error(
        `${remaining.length} media file(s) could not be deleted from storage. Building was not removed; please retry.`,
      );
    }

    const { error: manifestErr } = await sb.storage.from(COLLECTION_BUCKET).remove([manifestPath(pgId)]);
    if (manifestErr) {
      throw new Error(`Media deleted, but failed to delete building record: ${manifestErr.message}`);
    }

    return { deletedMediaCount: allMediaPaths.length };
  });
}
